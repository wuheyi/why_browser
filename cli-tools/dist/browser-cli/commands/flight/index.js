import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { outputError, outputSuccess } from '../../utils/output.js';
import { decodeScreenshotDataUrl, getHtml, getPageMeta, getText, isVisible, scrollIntoView, takeScreenshotData, waitMs } from './browserActions.js';
import { buildRouteContext, cityCodeData, formatCityRecord, lookupByCity, lookupByIata } from './city.js';
import { dismissFliggyNotifyPopup } from './domFlows.js';
import { fetchPlatform, filterFlights, prepareResultPageForShot, toPlatformStatus } from './fetchers.js';
import { buildPlatformUrl } from './platformUrls.js';
import { findPlatformRowSelectorsByFlight, locateFlightFromSnapshot } from './rowLocators.js';
import { PLATFORM_LABEL } from './types.js';
import { dedupeFlights, isPastDate, isPlatformKey, isValidDate, isValidFlightNo, isValidIata, isValidTime, normalizeFlightToken, safePathToken, selectPlatforms, todayIsoDate, toMinutes } from './utils.js';
export function registerFlightCommands(program) {
    const flight = program
        .command('flight')
        .description('Flight helpers: city code lookup, URL generation, targeted screenshots, and multi-platform query');
    flight
        .command('code')
        .description('Lookup city code by city name/alias or reverse lookup by IATA')
        .option('--city <name>', 'City name or alias (Chinese/English)')
        .option('--iata <code>', 'IATA code')
        .action(async (options) => {
        try {
            const hasCity = typeof options.city === 'string' && options.city.trim().length > 0;
            const hasIata = typeof options.iata === 'string' && options.iata.trim().length > 0;
            if ((hasCity && hasIata) || (!hasCity && !hasIata)) {
                outputError('Use either --city or --iata (exactly one).');
                return;
            }
            if (hasCity && options.city) {
                const matches = lookupByCity(options.city);
                if (!matches.length) {
                    outputError(`No city code match found for city: ${options.city}`);
                    return;
                }
                outputSuccess({
                    query: { city: options.city },
                    primary: formatCityRecord(matches[0]),
                    matched: matches.slice(0, 10).map(formatCityRecord),
                    total_matches: matches.length,
                    dataset_version: cityCodeData.version || null
                });
                return;
            }
            const iata = options.iata.trim().toUpperCase();
            if (!isValidIata(iata)) {
                outputError(`Invalid IATA code: ${options.iata}`);
                return;
            }
            const found = lookupByIata(iata);
            if (!found) {
                outputError(`No city info found for IATA: ${iata}`);
                return;
            }
            outputSuccess({
                query: { iata },
                result: formatCityRecord(found),
                dataset_version: cityCodeData.version || null
            });
        }
        catch (error) {
            outputError(error instanceof Error ? error.message : String(error));
        }
    });
    flight
        .command('url')
        .description('Build result-page URL for a flight platform')
        .requiredOption('--platform <platform>', 'qunar | jd | ctrip | tongcheng | fliggy')
        .requiredOption('--from <iata>', 'Departure IATA code')
        .requiredOption('--to <iata>', 'Arrival IATA code')
        .requiredOption('--date <YYYY-MM-DD>', 'Departure date')
        .action(async (options) => {
        try {
            const platformInput = options.platform.trim().toLowerCase();
            if (!isPlatformKey(platformInput)) {
                outputError(`Invalid platform: ${options.platform}`);
                return;
            }
            const from = options.from.trim().toUpperCase();
            const to = options.to.trim().toUpperCase();
            const date = options.date.trim();
            if (!isValidIata(from)) {
                outputError(`Invalid --from IATA: ${options.from}`);
                return;
            }
            if (!isValidIata(to)) {
                outputError(`Invalid --to IATA: ${options.to}`);
                return;
            }
            if (!isValidDate(date)) {
                outputError(`Invalid --date value: ${options.date}`);
                return;
            }
            const context = buildRouteContext(from, to, date);
            const built = buildPlatformUrl(platformInput, context);
            outputSuccess({
                platform: platformInput,
                platform_name: PLATFORM_LABEL[platformInput],
                from_iata: from,
                to_iata: to,
                date,
                from_city_zh: context.fromCityZh || null,
                to_city_zh: context.toCityZh || null,
                url: built.url,
                warnings: built.warnings
            });
        }
        catch (error) {
            outputError(error instanceof Error ? error.message : String(error));
        }
    });
    flight
        .command('shot')
        .description('Locate one flight row via snapshot, scroll to it, then capture screenshot')
        .requiredOption('--platform <platform>', 'qunar | jd | ctrip | tongcheng | fliggy')
        .requiredOption('--flight-no <code>', 'Flight number, e.g. 3U6354')
        .option('--from <iata>', 'Departure IATA code (optional with --to --date to auto-open result page)')
        .option('--to <iata>', 'Arrival IATA code (optional with --from --date to auto-open result page)')
        .option('--date <YYYY-MM-DD>', 'Departure date (optional with --from --to to auto-open result page)')
        .option('--output <path>', 'Output PNG path')
        .option('--full-page', 'Capture full-page screenshot')
        .option('--scale <n>', 'Capture scale multiplier (default: 2 for clearer images)', '2')
        .option('--wait-ms <ms>', 'Wait time after scrolling before screenshot', '900')
        .option('--max-scrolls <n>', 'Viewport scan rounds when full snapshots cannot locate target', '20')
        .option('--scroll-step <px>', 'Scroll pixels per viewport scan round', '900')
        .action(async (options) => {
        try {
            const platformInput = options.platform.trim().toLowerCase();
            if (!isPlatformKey(platformInput)) {
                outputError(`Invalid platform: ${options.platform}`);
                return;
            }
            if (!isValidFlightNo(options.flightNo)) {
                outputError(`Invalid --flight-no value: ${options.flightNo}`);
                return;
            }
            const flightNo = normalizeFlightToken(options.flightNo);
            const waitAfterMs = Number.parseInt(options.waitMs, 10);
            const screenshotScale = Number.parseFloat(options.scale);
            const maxScrolls = Number.parseInt(options.maxScrolls, 10);
            const scrollStep = Number.parseInt(options.scrollStep, 10);
            if (!Number.isFinite(waitAfterMs) || waitAfterMs < 0) {
                outputError('Invalid --wait-ms value. It must be >= 0.');
                return;
            }
            if (!Number.isFinite(screenshotScale) || screenshotScale <= 0) {
                outputError('Invalid --scale value. It must be > 0.');
                return;
            }
            if (!Number.isFinite(maxScrolls) || maxScrolls <= 0) {
                outputError('Invalid --max-scrolls value. It must be a positive integer.');
                return;
            }
            if (!Number.isFinite(scrollStep) || scrollStep <= 0) {
                outputError('Invalid --scroll-step value. It must be a positive integer.');
                return;
            }
            const hasFrom = typeof options.from === 'string' && options.from.trim().length > 0;
            const hasTo = typeof options.to === 'string' && options.to.trim().length > 0;
            const hasDate = typeof options.date === 'string' && options.date.trim().length > 0;
            const routeFlagCount = Number(hasFrom) + Number(hasTo) + Number(hasDate);
            if (routeFlagCount > 0 && routeFlagCount < 3) {
                outputError('When auto-opening result page, provide all of: --from --to --date.');
                return;
            }
            let from = null;
            let to = null;
            let date = null;
            const warnings = [];
            if (routeFlagCount === 3) {
                from = options.from.trim().toUpperCase();
                to = options.to.trim().toUpperCase();
                date = options.date.trim();
                if (!isValidIata(from)) {
                    outputError(`Invalid --from IATA: ${options.from}`);
                    return;
                }
                if (!isValidIata(to)) {
                    outputError(`Invalid --to IATA: ${options.to}`);
                    return;
                }
                if (!isValidDate(date)) {
                    outputError(`Invalid --date value: ${options.date}`);
                    return;
                }
                const context = buildRouteContext(from, to, date);
                if (!context.fromCityZh) {
                    warnings.push(`No Chinese city alias found for ${from}; platform URL fallback may be less accurate.`);
                }
                if (!context.toCityZh) {
                    warnings.push(`No Chinese city alias found for ${to}; platform URL fallback may be less accurate.`);
                }
                warnings.push(...(await prepareResultPageForShot(platformInput, context)));
            }
            if (platformInput === 'fliggy') {
                const popupClosed = await dismissFliggyNotifyPopup();
                if (!popupClosed) {
                    warnings.push('[fliggy] notify popup may still be visible before locating target.');
                }
            }
            const located = await locateFlightFromSnapshot(platformInput, flightNo, maxScrolls, scrollStep);
            let targetRef = located.ref;
            let targetSelector = located.selector;
            let locateStrategy = located.strategy;
            if (targetRef && located.matched_line) {
                const matchedToken = normalizeFlightToken(located.matched_line);
                if (!matchedToken.includes(flightNo)) {
                    warnings.push(`[${platformInput}] snapshot ref ${targetRef} matched non-flight line; fallback to HTML row selector.`);
                    targetRef = undefined;
                }
            }
            if (targetRef) {
                const scrolled = await scrollIntoView(targetRef)
                    .then(() => true)
                    .catch(() => false);
                if (!scrolled) {
                    warnings.push(`[${platformInput}] snapshot ref ${targetRef} became stale, fallback to HTML row selector.`);
                    targetRef = undefined;
                }
            }
            if (!targetRef && !targetSelector) {
                const bodyHtml = await getHtml('body', true).catch(() => '');
                const rowSelectors = findPlatformRowSelectorsByFlight(platformInput, bodyHtml, flightNo);
                for (const selector of rowSelectors) {
                    const scrolled = await scrollIntoView(selector)
                        .then(() => true)
                        .catch(() => false);
                    if (!scrolled)
                        continue;
                    targetSelector = selector;
                    locateStrategy = `${locateStrategy} + html-row-selector`;
                    break;
                }
            }
            if (!targetRef && !targetSelector) {
                const bodyText = await getText('body').catch(() => '');
                const appearsOnPage = normalizeFlightToken(bodyText).includes(flightNo);
                outputError(appearsOnPage
                    ? `Flight ${flightNo} appears on page text but no snapshot ref was found. Try larger --max-scrolls.`
                    : `Flight ${flightNo} not found on current page snapshot.`);
                return;
            }
            await waitMs(waitAfterMs);
            if (platformInput === 'fliggy') {
                const popupClosed = await dismissFliggyNotifyPopup();
                if (!popupClosed) {
                    warnings.push('[fliggy] notify popup may still be visible before screenshot.');
                }
            }
            await waitMs(220);
            const screenshotData = await takeScreenshotData(options.fullPage === true, screenshotScale);
            const outputPath = path.resolve(typeof options.output === 'string' && options.output.trim().length > 0
                ? options.output.trim()
                : path.join('artifacts', 'reports', 'evidence', `${platformInput}-${safePathToken(flightNo)}-${Date.now()}.png`));
            await mkdir(path.dirname(outputPath), { recursive: true });
            await writeFile(outputPath, decodeScreenshotDataUrl(screenshotData.dataUrl));
            const meta = await getPageMeta();
            const visibleAfterScroll = targetRef
                ? await isVisible(targetRef).catch(() => false)
                : targetSelector
                    ? await isVisible(targetSelector).catch(() => false)
                    : false;
            outputSuccess({
                query: {
                    platform: platformInput,
                    platform_name: PLATFORM_LABEL[platformInput],
                    flight_no: flightNo,
                    from_iata: from,
                    to_iata: to,
                    date,
                    full_page: options.fullPage === true
                },
                locate: {
                    strategy: locateStrategy,
                    attempts: located.attempts,
                    ref: targetRef || null,
                    selector: targetSelector || null,
                    snapshot_selector: located.snapshot_selector || null,
                    anchor_line: located.anchor_line || null,
                    matched_line: located.matched_line || null,
                    visible_after_scroll: visibleAfterScroll
                },
                screenshot: {
                    path: outputPath,
                    scale: screenshotData.scale || screenshotScale,
                    method: screenshotData.method || null
                },
                page: {
                    url: meta.url,
                    title: meta.title
                },
                warnings
            });
        }
        catch (error) {
            outputError(error instanceof Error ? error.message : String(error));
        }
    });
    flight
        .command('query')
        .description('Query flights across one or all platforms and return JSON ranking')
        .requiredOption('--from <iata>', 'Departure IATA code')
        .requiredOption('--to <iata>', 'Arrival IATA code')
        .requiredOption('--date <YYYY-MM-DD>', 'Departure date')
        .option('--platform <platform>', 'qunar | jd | ctrip | tongcheng | fliggy | all', 'all')
        .option('--start <HH:mm>', 'Departure time window start', '00:00')
        .option('--end <HH:mm>', 'Departure time window end', '23:59')
        .option('--direct-only', 'Only keep direct flights')
        .option('--top <n>', 'Top N flights after sort/filter', '10')
        .option('--sort <mode>', 'Sort mode (only total_price_asc is supported)', 'total_price_asc')
        .option('--output <format>', 'Output format (only json is supported)', 'json')
        .option('--allow-past-date', 'Allow querying past departure dates')
        .option('--evidence-dir <dir>', 'Capture platform screenshots to this directory')
        .option('--continue-on-error', 'Continue when one platform fails')
        .action(async (options) => {
        try {
            const from = options.from.trim().toUpperCase();
            const to = options.to.trim().toUpperCase();
            const date = options.date.trim();
            const start = options.start.trim();
            const end = options.end.trim();
            const top = Number.parseInt(options.top, 10);
            const directOnly = options.directOnly === true;
            const allowPastDate = options.allowPastDate === true;
            const continueOnError = options.continueOnError === true;
            const evidenceDir = typeof options.evidenceDir === 'string' ? options.evidenceDir.trim() : '';
            const captureEvidence = evidenceDir.length > 0;
            const evidenceRoot = captureEvidence ? path.resolve(evidenceDir) : '';
            if (!isValidIata(from)) {
                outputError(`Invalid --from IATA: ${options.from}`);
                return;
            }
            if (!isValidIata(to)) {
                outputError(`Invalid --to IATA: ${options.to}`);
                return;
            }
            if (!isValidDate(date)) {
                outputError(`Invalid --date value: ${options.date}`);
                return;
            }
            if (!allowPastDate && isPastDate(date)) {
                outputError(`--date ${date} is in the past (today: ${todayIsoDate()}). Use --allow-past-date to override.`);
                return;
            }
            if (!isValidTime(start) || !isValidTime(end)) {
                outputError('Invalid time window, expected HH:mm for --start/--end.');
                return;
            }
            if (toMinutes(start) > toMinutes(end)) {
                outputError('--start must be earlier than or equal to --end.');
                return;
            }
            if (!Number.isFinite(top) || top <= 0) {
                outputError('Invalid --top value. It must be a positive integer.');
                return;
            }
            if (options.sort !== 'total_price_asc') {
                outputError('Only --sort total_price_asc is supported.');
                return;
            }
            if (options.output !== 'json') {
                outputError('Only --output json is supported.');
                return;
            }
            const selectedPlatforms = selectPlatforms(options.platform);
            const context = buildRouteContext(from, to, date);
            if (captureEvidence) {
                await mkdir(evidenceRoot, { recursive: true });
            }
            const warnings = [];
            if (!context.fromCityZh) {
                warnings.push(`No Chinese city alias found for ${from}; fallbacks may reduce platform accuracy.`);
            }
            if (!context.toCityZh) {
                warnings.push(`No Chinese city alias found for ${to}; fallbacks may reduce platform accuracy.`);
            }
            const mergedFlights = [];
            const platformStatus = {};
            const platformResultUrls = {};
            const evidence = {};
            for (const platform of selectedPlatforms) {
                const urlHints = buildPlatformUrl(platform, context);
                platformResultUrls[platform] = urlHints.url;
                warnings.push(...urlHints.warnings.map((item) => `[${platform}] ${item}`));
                const outcome = await fetchPlatform(platform, context);
                const qualifiedFlights = filterFlights(outcome.flights, start, end, directOnly, outcome.flights.length || 1_000_000).length;
                platformStatus[platform] = toPlatformStatus(platform, outcome, qualifiedFlights);
                if (captureEvidence) {
                    const proof = {
                        platform,
                        platform_name: PLATFORM_LABEL[platform],
                        result_url: urlHints.url,
                        final_url: outcome.last_url,
                        final_title: outcome.last_title
                    };
                    try {
                        if (platform === 'fliggy') {
                            const popupClosed = await dismissFliggyNotifyPopup();
                            if (!popupClosed) {
                                warnings.push('[fliggy] notify popup may still be visible before screenshot.');
                            }
                        }
                        const screenshotData = await takeScreenshotData(true);
                        const filename = [
                            safePathToken(from),
                            safePathToken(to),
                            safePathToken(date),
                            platform,
                            'result'
                        ].join('-') + '.png';
                        const screenshotPath = path.join(evidenceRoot, filename);
                        await writeFile(screenshotPath, decodeScreenshotDataUrl(screenshotData.dataUrl));
                        proof.screenshot_path = screenshotPath;
                    }
                    catch (error) {
                        const message = error instanceof Error ? error.message : String(error);
                        proof.screenshot_error = message;
                        warnings.push(`[${platform}] screenshot capture failed: ${message}`);
                    }
                    evidence[platform] = proof;
                }
                if (outcome.ok) {
                    mergedFlights.push(...outcome.flights);
                }
                else {
                    warnings.push(`[${platform}] ${outcome.error || 'platform extraction failed'}`);
                    if (!continueOnError) {
                        outputError(`[${platform}] ${outcome.error || 'platform extraction failed'} (use --continue-on-error to continue)`);
                        return;
                    }
                }
            }
            const finalResults = filterFlights(dedupeFlights(mergedFlights), start, end, directOnly, top);
            outputSuccess({
                query: {
                    platform: options.platform,
                    from_iata: from,
                    to_iata: to,
                    date,
                    start,
                    end,
                    direct_only: directOnly,
                    allow_past_date: allowPastDate,
                    top,
                    sort: 'total_price_asc',
                    output: 'json',
                    evidence_dir: captureEvidence ? evidenceRoot : null,
                    continue_on_error: continueOnError
                },
                results: finalResults,
                platform_result_urls: platformResultUrls,
                platform_status: platformStatus,
                evidence: captureEvidence ? evidence : undefined,
                warnings
            });
        }
        catch (error) {
            outputError(error instanceof Error ? error.message : String(error));
        }
    });
}
//# sourceMappingURL=index.js.map