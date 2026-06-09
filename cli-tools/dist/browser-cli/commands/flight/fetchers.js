import { PLATFORM_LABEL } from './types.js';
import { click, getCount, getHtml, getPageMeta, navigate, navigateFresh, scrollDown, snapshot, touchClick, waitMs } from './browserActions.js';
import { dismissFliggyNotifyPopup, openJdCityPanel, selectJdCity, selectJdDateFromResultPage } from './domFlows.js';
import { collectJdFlights, isCtripSkeletonOnly, isLikelyJdEmptyList, parseCtrip, parseFliggy, parseQunar, parseSnapshotFlightRows, parseTongcheng } from './parsers.js';
import { assertJdSelectedDate } from './jdDate.js';
import { assertJdRoute, assertRouteAndDateFromMeta, buildPlatformUrl } from './platformUrls.js';
import { findRefByGenericText, findRefFromSnapshot, pickJdHomeCityFieldRefs } from './snapshotRefs.js';
import { BODY_SELECTOR, PLATFORM_DOM, RETRIES, SCROLL_AMOUNT, SNAPSHOT_PRESET, WAIT_MS } from './siteConfig.js';
import { dedupeFlights, inWindow, normalizeComparableText } from './utils.js';
export function filterFlights(rows, start, end, directOnly, top) {
    const filtered = rows.filter((row) => {
        if (directOnly && !row.direct)
            return false;
        if (!inWindow(row.departure_time, start, end))
            return false;
        return Number.isFinite(row.price_tax_included);
    });
    filtered.sort((a, b) => a.price_tax_included - b.price_tax_included);
    return filtered.slice(0, top);
}
export async function attemptWithRetries(attempts) {
    const logs = [];
    let lastError = '';
    let lastUrl = '';
    let lastTitle = '';
    for (let index = 0; index < attempts.length; index += 1) {
        const attemptNo = index + 1;
        try {
            const result = await attempts[index]();
            const flights = dedupeFlights(result.flights);
            lastUrl = result.url || lastUrl;
            lastTitle = result.title || lastTitle;
            logs.push({
                attempt: attemptNo,
                ok: flights.length > 0,
                method: result.method,
                url: result.url,
                title: result.title,
                flights: flights.length,
                error: flights.length > 0 ? undefined : 'No flights parsed'
            });
            if (flights.length > 0) {
                return {
                    ok: true,
                    flights,
                    logs,
                    last_url: result.url,
                    last_title: result.title
                };
            }
            if (!lastError) {
                lastError = 'No flights parsed';
            }
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            lastError = message;
            logs.push({
                attempt: attemptNo,
                ok: false,
                error: message
            });
        }
    }
    return {
        ok: false,
        flights: [],
        logs,
        error: lastError || 'Platform extraction failed',
        last_url: lastUrl,
        last_title: lastTitle
    };
}
async function getBodyHtml() {
    return getHtml(BODY_SELECTOR, true);
}
async function getDeepSnapshotRows(platform) {
    const snapshotText = await snapshot(SNAPSHOT_PRESET.deepFlightList).catch(() => '');
    return snapshotText ? parseSnapshotFlightRows(snapshotText, platform) : [];
}
async function parseBodyWithSnapshotFallback(platform, parser) {
    const html = await getBodyHtml();
    const flights = parser(html);
    return flights.length ? flights : getDeepSnapshotRows(platform);
}
async function assertCtripDidNotStaySkeleton() {
    const resultWrapperHtml = await getHtml(PLATFORM_DOM.ctrip.resultWrapperSelector, true).catch(() => '');
    if (isCtripSkeletonOnly(resultWrapperHtml)) {
        throw new Error('Ctrip result page stayed in skeleton loading state (likely anti-bot throttling)');
    }
}
export async function fetchCtrip(context) {
    const { url } = buildPlatformUrl('ctrip', context);
    return attemptWithRetries([
        async () => {
            await navigateFresh(url);
            await waitMs(WAIT_MS.ctripInitialLoad);
            for (let retry = 0; retry < RETRIES.ctripRowPoll; retry += 1) {
                const count = await getCount(PLATFORM_DOM.ctrip.rowSelector).catch(() => 0);
                if (count > 0)
                    break;
                await waitMs(WAIT_MS.ctripRowPoll);
            }
            const mergedRows = [];
            const collectRows = async () => {
                const listHtml = await getHtml(PLATFORM_DOM.ctrip.listSelector, true).catch(() => '');
                const bodyHtml = await getBodyHtml().catch(() => '');
                if (listHtml) {
                    mergedRows.push(...parseCtrip(listHtml));
                }
                else if (bodyHtml) {
                    mergedRows.push(...parseCtrip(bodyHtml));
                }
            };
            await collectRows();
            let previousCount = await getCount(PLATFORM_DOM.ctrip.rowSelector).catch(() => 0);
            let stableRounds = 0;
            for (let index = 0; index < RETRIES.ctripScroll; index += 1) {
                await scrollDown(SCROLL_AMOUNT.ctripLazyLoad);
                await waitMs(WAIT_MS.ctripScrollSettle);
                await collectRows();
                const currentCount = await getCount(PLATFORM_DOM.ctrip.rowSelector).catch(() => previousCount);
                if (currentCount <= previousCount) {
                    stableRounds += 1;
                }
                else {
                    stableRounds = 0;
                }
                previousCount = Math.max(previousCount, currentCount);
                if (stableRounds >= RETRIES.ctripStableScrollRounds)
                    break;
            }
            let flights = dedupeFlights(mergedRows);
            if (!flights.length) {
                const bodyHtml = await getBodyHtml().catch(() => '');
                if (bodyHtml) {
                    flights = parseCtrip(bodyHtml);
                }
            }
            if (!flights.length) {
                flights = await getDeepSnapshotRows('ctrip');
            }
            if (!flights.length) {
                await assertCtripDidNotStaySkeleton();
            }
            const meta = await getPageMeta();
            assertRouteAndDateFromMeta('ctrip', meta, context);
            return {
                method: 'result-url + lazy-load scroll + merged captures',
                url: meta.url,
                title: meta.title,
                flights
            };
        },
        async () => {
            await navigateFresh(url);
            await waitMs(WAIT_MS.ctripRetryLoadFast);
            await snapshot(SNAPSHOT_PRESET.broad);
            let flights = await parseBodyWithSnapshotFallback('ctrip', parseCtrip);
            if (!flights.length) {
                await assertCtripDidNotStaySkeleton();
            }
            const meta = await getPageMeta();
            assertRouteAndDateFromMeta('ctrip', meta, context);
            return {
                method: 'retry1 body-wide',
                url: meta.url,
                title: meta.title,
                flights
            };
        },
        async () => {
            await navigateFresh(url);
            await waitMs(WAIT_MS.ctripRetryLoadSlow);
            let flights = await parseBodyWithSnapshotFallback('ctrip', parseCtrip);
            if (!flights.length) {
                await assertCtripDidNotStaySkeleton();
            }
            const meta = await getPageMeta();
            assertRouteAndDateFromMeta('ctrip', meta, context);
            return {
                method: 'retry2 reload+body',
                url: meta.url,
                title: meta.title,
                flights
            };
        },
        async () => {
            await navigateFresh(PLATFORM_DOM.ctrip.homeUrl);
            await waitMs(WAIT_MS.ctripHomeLoad);
            await navigate(url);
            await waitMs(WAIT_MS.ctripHomeToResultLoad);
            let flights = await parseBodyWithSnapshotFallback('ctrip', parseCtrip);
            if (!flights.length) {
                await assertCtripDidNotStaySkeleton();
            }
            const meta = await getPageMeta();
            assertRouteAndDateFromMeta('ctrip', meta, context);
            return {
                method: 'retry3 home->result-url',
                url: meta.url,
                title: meta.title,
                flights
            };
        }
    ]);
}
export async function fetchTongcheng(context) {
    const { url } = buildPlatformUrl('tongcheng', context);
    return attemptWithRetries([
        async () => {
            await navigateFresh(url);
            await waitMs(WAIT_MS.tongchengInitialLoad);
            const html = await getHtml(PLATFORM_DOM.tongcheng.listSelector, true).catch(async () => getBodyHtml());
            const meta = await getPageMeta();
            assertRouteAndDateFromMeta('tongcheng', meta, context);
            return {
                method: 'result-url + .dataListContainer',
                url: meta.url,
                title: meta.title,
                flights: parseTongcheng(html)
            };
        },
        async () => {
            await navigateFresh(url);
            await waitMs(WAIT_MS.tongchengRetryLoadFast);
            await snapshot(SNAPSHOT_PRESET.broad);
            const html = await getBodyHtml();
            const meta = await getPageMeta();
            assertRouteAndDateFromMeta('tongcheng', meta, context);
            return {
                method: 'retry1 body-wide',
                url: meta.url,
                title: meta.title,
                flights: parseTongcheng(html)
            };
        },
        async () => {
            await navigateFresh(url);
            await waitMs(WAIT_MS.tongchengRetryLoadSlow);
            const html = await getBodyHtml();
            const meta = await getPageMeta();
            assertRouteAndDateFromMeta('tongcheng', meta, context);
            return {
                method: 'retry2 reload+body',
                url: meta.url,
                title: meta.title,
                flights: parseTongcheng(html)
            };
        }
    ]);
}
export async function fetchFliggy(context) {
    const { url } = buildPlatformUrl('fliggy', context);
    return attemptWithRetries([
        async () => {
            await navigateFresh(url);
            await waitMs(WAIT_MS.fliggyInitialLoad);
            await dismissFliggyNotifyPopup().catch(() => false);
            const html = await getBodyHtml();
            const meta = await getPageMeta();
            assertRouteAndDateFromMeta('fliggy', meta, context);
            return {
                method: 'result-url + popup-dismiss + body parse',
                url: meta.url,
                title: meta.title,
                flights: parseFliggy(html)
            };
        },
        async () => {
            await navigateFresh(url);
            await waitMs(WAIT_MS.fliggyRetryLoad);
            await dismissFliggyNotifyPopup().catch(() => false);
            await snapshot(SNAPSHOT_PRESET.broad);
            const html = await getBodyHtml();
            const meta = await getPageMeta();
            assertRouteAndDateFromMeta('fliggy', meta, context);
            return {
                method: 'retry1 popup-dismiss + body-wide',
                url: meta.url,
                title: meta.title,
                flights: parseFliggy(html)
            };
        },
        async () => {
            await navigateFresh(PLATFORM_DOM.fliggy.homeUrl);
            await waitMs(WAIT_MS.fliggyHomeLoad);
            await navigate(url);
            await waitMs(WAIT_MS.fliggyInitialLoad);
            await dismissFliggyNotifyPopup().catch(() => false);
            const html = await getBodyHtml();
            const meta = await getPageMeta();
            assertRouteAndDateFromMeta('fliggy', meta, context);
            return {
                method: 'retry2 home->result-url + popup-dismiss',
                url: meta.url,
                title: meta.title,
                flights: parseFliggy(html)
            };
        }
    ]);
}
export async function fetchQunar(context) {
    const { url } = buildPlatformUrl('qunar', context);
    return attemptWithRetries([
        async () => {
            await navigateFresh(url);
            await waitMs(WAIT_MS.qunarInitialLoad);
            for (let retry = 0; retry < RETRIES.qunarRowPoll; retry += 1) {
                const rowCount = await getCount(PLATFORM_DOM.qunar.rowSelector).catch(() => 0);
                if (rowCount > 0)
                    break;
                await waitMs(WAIT_MS.qunarRowPoll);
            }
            let html = await getHtml(PLATFORM_DOM.qunar.listSelector, true).catch(async () => getBodyHtml());
            let flights = parseQunar(html);
            let pagerHtml = '';
            for (let retry = 0; retry < RETRIES.qunarPagerPoll; retry += 1) {
                pagerHtml = await getHtml(PLATFORM_DOM.qunar.pagerSelector, true).catch(() => '');
                if (pagerHtml.includes(`${PLATFORM_DOM.qunar.pagerNoAttribute}=`))
                    break;
                await waitMs(WAIT_MS.qunarPagerPoll);
            }
            const pageNoPattern = new RegExp(`${PLATFORM_DOM.qunar.pagerNoAttribute}="(\\d+)"`, 'g');
            const pageNumbers = [...pagerHtml.matchAll(pageNoPattern)]
                .map((match) => Number.parseInt(match[1], 10))
                .filter((pageNo) => Number.isFinite(pageNo) && pageNo >= 2)
                .sort((a, b) => a - b);
            for (const pageNo of pageNumbers) {
                await click(`a[${PLATFORM_DOM.qunar.pagerNoAttribute}="${pageNo}"]`);
                await waitMs(WAIT_MS.afterQunarPagerClick);
                for (let retry = 0; retry < RETRIES.qunarRowPollAfterPager; retry += 1) {
                    const rowCount = await getCount(PLATFORM_DOM.qunar.rowSelector).catch(() => 0);
                    if (rowCount > 0)
                        break;
                    await waitMs(WAIT_MS.qunarPagerPoll);
                }
                html = await getHtml(PLATFORM_DOM.qunar.listSelector, true).catch(async () => getBodyHtml());
                flights = flights.concat(parseQunar(html));
            }
            const meta = await getPageMeta();
            assertRouteAndDateFromMeta('qunar', meta, context);
            return {
                method: 'result-url + m-airfly-lst (+all-pagers)',
                url: meta.url,
                title: meta.title,
                flights
            };
        },
        async () => {
            await navigateFresh(url);
            await waitMs(WAIT_MS.qunarRetryLoadFast);
            await snapshot(SNAPSHOT_PRESET.broad);
            const html = await getBodyHtml();
            const meta = await getPageMeta();
            assertRouteAndDateFromMeta('qunar', meta, context);
            return {
                method: 'retry1 body-wide',
                url: meta.url,
                title: meta.title,
                flights: parseQunar(html)
            };
        },
        async () => {
            await navigateFresh(url);
            await waitMs(WAIT_MS.qunarRetryLoadSlow);
            const html = await getBodyHtml();
            const meta = await getPageMeta();
            assertRouteAndDateFromMeta('qunar', meta, context);
            return {
                method: 'retry2 reload+body',
                url: meta.url,
                title: meta.title,
                flights: parseQunar(html)
            };
        }
    ]);
}
export async function fetchJd(context) {
    const depInput = context.fromCityZh || context.fromCityName || context.fromIata;
    const arrInput = context.toCityZh || context.toCityName || context.toIata;
    const captureValidatedJdResult = async (maxAttempts = RETRIES.jdRouteDateValidation) => {
        let lastSnapshot = '';
        let lastHtml = '';
        let lastMeta = { url: '', title: '' };
        let lastError = null;
        for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
            lastSnapshot = await snapshot(SNAPSHOT_PRESET.jdRouteValidation);
            lastHtml = await getBodyHtml().catch(() => '');
            lastMeta = await getPageMeta();
            try {
                assertJdRoute(lastMeta, context);
                assertJdSelectedDate(context.date, lastSnapshot, lastHtml);
                return { snapshotText: lastSnapshot, html: lastHtml, meta: lastMeta };
            }
            catch (error) {
                lastError = error;
                await waitMs(attempt < RETRIES.jdValidationFastPollRounds
                    ? WAIT_MS.jdValidationPollFast
                    : WAIT_MS.jdValidationPollSlow);
            }
        }
        if (lastError instanceof Error)
            throw lastError;
        throw new Error('JD result validation failed');
    };
    return attemptWithRetries([
        async () => {
            await navigateFresh(PLATFORM_DOM.jd.homeUrl);
            await waitMs(WAIT_MS.jdHomeLoad);
            let snap = await snapshot(SNAPSHOT_PRESET.jdHome);
            const homeRefs = pickJdHomeCityFieldRefs(snap);
            const depTriggerRef = homeRefs.departureRef || PLATFORM_DOM.jd.defaultDepartureRef;
            try {
                await openJdCityPanel(depTriggerRef, 'departure');
            }
            catch {
                const fallbackDepRef = findRefByGenericText(snap, (text) => normalizeComparableText(text) === normalizeComparableText(depInput));
                if (!fallbackDepRef)
                    throw new Error('JD departure field not found');
                await openJdCityPanel(fallbackDepRef, 'departure');
            }
            await selectJdCity(depInput);
            snap = await snapshot(SNAPSHOT_PRESET.jdHome);
            const arrivalRefs = pickJdHomeCityFieldRefs(snap);
            const arrTriggerRef = arrivalRefs.arrivalRef || PLATFORM_DOM.jd.defaultArrivalRef;
            try {
                await openJdCityPanel(arrTriggerRef, 'arrival');
            }
            catch {
                const fallbackArrRef = findRefByGenericText(snap, (text) => normalizeComparableText(text) === normalizeComparableText(arrInput));
                if (!fallbackArrRef)
                    throw new Error('JD arrival field not found');
                await openJdCityPanel(fallbackArrRef, 'arrival');
            }
            await selectJdCity(arrInput);
            snap = await snapshot(SNAPSHOT_PRESET.jdHomeWide);
            const searchRef = findRefFromSnapshot(snap, (line) => line.includes(`button "${PLATFORM_DOM.jd.searchButtonText}"`)) ||
                PLATFORM_DOM.jd.defaultSearchRef;
            await touchClick(searchRef);
            await waitMs(WAIT_MS.afterJdSearch);
            await selectJdDateFromResultPage(context.date);
            const { snapshotText: finalSnapshot, html: finalHtml, meta } = await captureValidatedJdResult();
            let flights = collectJdFlights(finalSnapshot, finalHtml);
            if (!flights.length) {
                const deepSnapshot = await snapshot(SNAPSHOT_PRESET.deepFlightList).catch(() => '');
                const deepHtml = await getBodyHtml().catch(() => '');
                if (deepSnapshot) {
                    assertJdSelectedDate(context.date, deepSnapshot, deepHtml);
                    flights = collectJdFlights(deepSnapshot, deepHtml);
                    if (!flights.length && isLikelyJdEmptyList(deepSnapshot)) {
                        throw new Error('JD page reached end-of-list without flight rows (route state/filter likely mismatched)');
                    }
                }
            }
            return {
                method: 'home city popup + flightList more-date',
                url: meta.url,
                title: meta.title,
                flights
            };
        },
        async () => {
            await waitMs(WAIT_MS.jdRetryBroadSnapshot);
            const broadSnapshot = await snapshot(SNAPSHOT_PRESET.broad);
            const broadHtml = await getBodyHtml().catch(() => '');
            const meta = await getPageMeta();
            const flights = collectJdFlights(broadSnapshot, broadHtml);
            if (flights.length > 0) {
                assertJdRoute(meta, context);
                assertJdSelectedDate(context.date, broadSnapshot, broadHtml);
            }
            else if (isLikelyJdEmptyList(broadSnapshot)) {
                throw new Error('JD page reached end-of-list without flight rows (route state/filter likely mismatched)');
            }
            return {
                method: 'retry1 broad snapshot',
                url: meta.url,
                title: meta.title,
                flights
            };
        }
    ]);
}
export async function fetchPlatform(platform, context) {
    if (platform === 'qunar')
        return fetchQunar(context);
    if (platform === 'jd')
        return fetchJd(context);
    if (platform === 'ctrip')
        return fetchCtrip(context);
    if (platform === 'tongcheng')
        return fetchTongcheng(context);
    return fetchFliggy(context);
}
export function toPlatformStatus(platform, outcome, qualifiedFlights) {
    return {
        platform,
        platform_name: PLATFORM_LABEL[platform],
        success: outcome.ok,
        attempts: outcome.logs.length,
        parsed_flights: outcome.flights.length,
        qualified_flights: qualifiedFlights,
        last_url: outcome.last_url,
        last_title: outcome.last_title,
        error: outcome.ok ? undefined : outcome.error,
        attempt_logs: outcome.logs
    };
}
export async function prepareResultPageForShot(platform, context) {
    const built = buildPlatformUrl(platform, context);
    const warnings = [...built.warnings];
    if (platform === 'jd') {
        const outcome = await fetchJd(context);
        if (!outcome.ok) {
            warnings.push(`[jd] route setup warning: ${outcome.error || 'failed to prepare JD result page'}`);
        }
        return warnings;
    }
    await navigateFresh(built.url);
    const waitTime = platform === 'fliggy' ? WAIT_MS.fliggyInitialLoad :
        platform === 'ctrip' ? WAIT_MS.ctripInitialLoad :
            platform === 'tongcheng' ? WAIT_MS.tongchengInitialLoad :
                WAIT_MS.qunarInitialLoad;
    await waitMs(waitTime);
    return warnings;
}
//# sourceMappingURL=fetchers.js.map