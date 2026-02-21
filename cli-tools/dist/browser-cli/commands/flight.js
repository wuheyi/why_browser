/**
 * Flight helper commands
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { executeCommand } from '../websocket/client.js';
import { outputSuccess, outputError } from '../utils/output.js';
import cityCodesJson from '../data/city-codes.cn.json' with { type: 'json' };
const PLATFORM_LABEL = {
    qunar: '去哪儿',
    jd: '京东',
    ctrip: '携程',
    tongcheng: '同程',
    fliggy: '飞猪'
};
const ALL_PLATFORMS = ['qunar', 'jd', 'ctrip', 'tongcheng', 'fliggy'];
const METRO_PREFERRED_CODES = new Set(['BJS', 'SHA', 'WUH']);
const FLIGHT_SNAPSHOT_SELECTORS = {
    qunar: ['.m-airfly-lst', '.b-airfly'],
    jd: ['body'],
    ctrip: ['.flight-list', '.flight-item'],
    tongcheng: ['.dataListContainer', '.flight-item'],
    fliggy: ['#J_FlightListBox', '.flight-list-box', '.flight-list-item']
};
const cityCodeData = cityCodesJson;
const rawCityRecords = Array.isArray(cityCodeData.records) ? cityCodeData.records : [];
const cityRecords = rawCityRecords
    .map(normalizeCityRecord)
    .filter((record) => record.iata.length === 3)
    .sort((a, b) => a.iata.localeCompare(b.iata));
const cityByIata = new Map();
const cityByAlias = new Map();
for (const record of cityRecords) {
    if (!cityByIata.has(record.iata)) {
        cityByIata.set(record.iata, record);
    }
    else {
        const existing = cityByIata.get(record.iata);
        if (existing && !existing.cityZh && record.cityZh) {
            cityByIata.set(record.iata, record);
        }
    }
    const aliases = new Set();
    aliases.add(record.iata);
    if (record.cityZh)
        aliases.add(record.cityZh);
    if (record.cityEn)
        aliases.add(record.cityEn);
    for (const alias of record.aliases)
        aliases.add(alias);
    for (const alias of aliases) {
        const key = normalizeAlias(alias);
        if (!key)
            continue;
        const list = cityByAlias.get(key) || [];
        if (!list.some((item) => item.iata === record.iata)) {
            list.push(record);
            cityByAlias.set(key, list);
        }
    }
}
function normalizeCityRecord(input) {
    const iata = safeString(input.iata).toUpperCase();
    const cityZh = safeString(input.city_zh);
    const cityEn = safeString(input.city_en);
    const airportEn = safeString(input.airport_en);
    const aliasesRaw = Array.isArray(input.aliases) ? input.aliases : [];
    const aliases = [...new Set(aliasesRaw.map((value) => safeString(value)).filter(Boolean))];
    return { iata, cityZh, cityEn, airportEn, aliases };
}
function safeString(value) {
    return typeof value === 'string' ? value.trim() : '';
}
function normalizeAlias(input) {
    return input.trim().toLowerCase().replace(/\s+/g, '');
}
function normalizeComparableText(input) {
    return input.replace(/\s+/g, '').toLowerCase();
}
function normalizeFlightToken(input) {
    return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
function isValidFlightNo(value) {
    const token = normalizeFlightToken(value);
    return /^[A-Z0-9]{3,8}$/.test(token);
}
function extractRefFromSnapshotLine(line) {
    const matched = line.match(/\[ref=@(e\d+)\]/i);
    return matched ? matched[1].toLowerCase() : null;
}
function findFlightRefInSnapshot(snapshotText, flightNo) {
    const token = normalizeFlightToken(flightNo);
    if (!token)
        return null;
    const lines = snapshotText.split('\n');
    const anchorIndexes = [];
    for (let i = 0; i < lines.length; i += 1) {
        if (normalizeFlightToken(lines[i]).includes(token)) {
            anchorIndexes.push(i);
        }
    }
    for (const anchor of anchorIndexes) {
        const directRef = extractRefFromSnapshotLine(lines[anchor]);
        if (directRef) {
            return {
                ref: directRef,
                line: lines[anchor],
                line_index: anchor,
                anchor_line_index: anchor,
                distance: 0
            };
        }
        for (let radius = 1; radius <= 20; radius += 1) {
            const indexes = [anchor - radius, anchor + radius];
            for (const idx of indexes) {
                if (idx < 0 || idx >= lines.length)
                    continue;
                const ref = extractRefFromSnapshotLine(lines[idx]);
                if (!ref)
                    continue;
                return {
                    ref,
                    line: lines[idx],
                    line_index: idx,
                    anchor_line_index: anchor,
                    distance: Math.abs(idx - anchor)
                };
            }
        }
    }
    return null;
}
function hasOrderedTokens(source, left, right) {
    const s = normalizeComparableText(source);
    const l = normalizeComparableText(left);
    const r = normalizeComparableText(right);
    if (!l || !r)
        return false;
    const leftIdx = s.indexOf(l);
    if (leftIdx < 0)
        return false;
    const rightIdx = s.indexOf(r, leftIdx + l.length);
    return rightIdx >= 0;
}
function assertJdRoute(meta, context) {
    const fromName = context.fromCityZh || context.fromCityName || context.fromIata;
    const toName = context.toCityZh || context.toCityName || context.toIata;
    if (hasOrderedTokens(meta.title, fromName, toName))
        return;
    throw new Error(`JD route mismatch: expected ${fromName}->${toName}, got title: ${meta.title}`);
}
function isPlatformKey(input) {
    return ALL_PLATFORMS.includes(input);
}
function isValidIata(value) {
    return /^[A-Za-z0-9]{3}$/.test(value);
}
function isValidDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
        return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime());
}
function toDateKey(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
        return null;
    const [yearRaw, monthRaw, dayRaw] = value.split('-');
    const year = Number.parseInt(yearRaw, 10);
    const month = Number.parseInt(monthRaw, 10);
    const day = Number.parseInt(dayRaw, 10);
    if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day))
        return null;
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year ||
        date.getUTCMonth() + 1 !== month ||
        date.getUTCDate() !== day) {
        return null;
    }
    return year * 10_000 + month * 100 + day;
}
function todayDateKey() {
    const now = new Date();
    return now.getFullYear() * 10_000 + (now.getMonth() + 1) * 100 + now.getDate();
}
function isPastDate(value) {
    const dateKey = toDateKey(value);
    if (dateKey === null)
        return false;
    return dateKey < todayDateKey();
}
function todayIsoDate() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}
function isValidTime(value) {
    if (!/^\d{2}:\d{2}$/.test(value))
        return false;
    const [hours, minutes] = value.split(':').map((part) => Number.parseInt(part, 10));
    return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
}
function parsePassengerCount(value, flagName) {
    const trimmed = value.trim();
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 0) {
        throw new Error(`Invalid ${flagName} value: ${value}. Use non-negative integers and pass counts separately, e.g. --adults 1 --children 1 --infants 0.`);
    }
    return parsed;
}
function parsePassengerMix(options) {
    const adults = parsePassengerCount(options.adults, '--adults');
    const children = parsePassengerCount(options.children, '--children');
    const infants = parsePassengerCount(options.infants, '--infants');
    const total = adults + children + infants;
    if (total <= 0) {
        throw new Error('At least one passenger is required. Set --adults/--children/--infants so total > 0.');
    }
    if (infants > adults) {
        throw new Error('--infants cannot be greater than --adults.');
    }
    return { adults, children, infants, total };
}
function estimateTotalPriceTaxIncluded(basePrice, passengerMix) {
    return Math.round(basePrice * passengerMix.total);
}
function toResultWithPricing(row, passengerMix) {
    const estimatedTotal = estimateTotalPriceTaxIncluded(row.price_tax_included, passengerMix);
    return {
        ...row,
        estimated_total_price_tax_included: estimatedTotal,
        passenger_pricing: {
            adults: passengerMix.adults,
            children: passengerMix.children,
            infants: passengerMix.infants,
            total_passengers: passengerMix.total,
            unit_price_tax_included: row.price_tax_included,
            estimated_total_price_tax_included: estimatedTotal,
            currency: row.currency,
            estimation_model: 'base_fare_x_passenger_count'
        }
    };
}
function toMinutes(value) {
    if (!isValidTime(value))
        return -1;
    const [hours, minutes] = value.split(':').map((part) => Number.parseInt(part, 10));
    return hours * 60 + minutes;
}
function inWindow(time, start, end) {
    const value = toMinutes(time);
    const startValue = toMinutes(start);
    const endValue = toMinutes(end);
    if (value < 0 || startValue < 0 || endValue < 0)
        return false;
    return value >= startValue && value <= endValue;
}
function stripTags(html) {
    return html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ')
        .trim();
}
function sliceByToken(input, token) {
    const positions = [];
    let index = input.indexOf(token);
    while (index !== -1) {
        positions.push(index);
        index = input.indexOf(token, index + token.length);
    }
    return positions.map((start, idx) => {
        const end = idx + 1 < positions.length ? positions[idx + 1] : input.length;
        return input.slice(start, end);
    });
}
function dedupeFlights(rows) {
    const map = new Map();
    for (const row of rows) {
        // Keep all fare products for the same flight/time; only remove exact duplicates.
        const key = [
            row.platform,
            row.flight_no,
            row.departure_time,
            row.arrival_time,
            String(row.price_tax_included),
            row.currency,
            row.direct ? '1' : '0',
            row.airline.trim()
        ].join('|');
        if (!map.has(key)) {
            map.set(key, row);
        }
    }
    return [...map.values()];
}
function lookupByIata(iata) {
    return cityByIata.get(iata.toUpperCase());
}
function lookupByCity(input) {
    const queryRaw = input.trim();
    const queryNorm = normalizeAlias(queryRaw);
    const candidates = cityByAlias.get(queryNorm) || [];
    const scored = candidates.map((record) => {
        let score = 0;
        if (normalizeAlias(record.cityZh) === queryNorm && queryNorm)
            score += 40;
        if (normalizeAlias(record.cityEn) === queryNorm && queryNorm)
            score += 30;
        if (record.aliases.some((alias) => normalizeAlias(alias) === queryNorm))
            score += 20;
        if (normalizeAlias(record.iata) === queryNorm)
            score += 15;
        if (METRO_PREFERRED_CODES.has(record.iata))
            score += 5;
        if (record.cityZh === queryRaw)
            score += 5;
        return { record, score };
    });
    scored.sort((a, b) => {
        if (b.score !== a.score)
            return b.score - a.score;
        return a.record.iata.localeCompare(b.record.iata);
    });
    return scored.map((item) => item.record);
}
function selectPlatforms(value) {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'all')
        return [...ALL_PLATFORMS];
    if (isPlatformKey(normalized))
        return [normalized];
    throw new Error(`Invalid --platform value: ${value}`);
}
function buildRouteContext(fromIata, toIata, date) {
    const fromInfo = lookupByIata(fromIata);
    const toInfo = lookupByIata(toIata);
    return {
        fromIata,
        toIata,
        date,
        fromCityZh: fromInfo?.cityZh || '',
        toCityZh: toInfo?.cityZh || '',
        fromCityName: fromInfo?.cityEn || fromIata,
        toCityName: toInfo?.cityEn || toIata
    };
}
function buildPlatformUrl(platform, context) {
    const warnings = [];
    if (platform === 'ctrip') {
        return {
            url: `https://flights.ctrip.com/online/list/oneway-${context.fromIata.toLowerCase()}-${context.toIata.toLowerCase()}?depdate=${context.date}`,
            warnings
        };
    }
    if (platform === 'qunar') {
        const from = encodeURIComponent(context.fromCityZh || context.fromCityName || context.fromIata);
        const to = encodeURIComponent(context.toCityZh || context.toCityName || context.toIata);
        return {
            url: `https://flight.qunar.com/site/oneway_list.htm?searchDepartureAirport=${from}&searchArrivalAirport=${to}&searchDepartureTime=${context.date}&startSearch=true`,
            warnings
        };
    }
    if (platform === 'tongcheng') {
        return {
            url: `https://www.ly.com/flights/itinerary/oneway/${context.fromIata}-${context.toIata}?date=${context.date}`,
            warnings
        };
    }
    if (platform === 'fliggy') {
        const fromCode = context.fromIata === 'XIY' ? 'SIA' : context.fromIata;
        const toCode = context.toIata;
        const fromName = encodeURIComponent(context.fromCityZh || context.fromCityName || context.fromIata);
        const toName = encodeURIComponent(context.toCityZh || context.toCityName || context.toIata);
        if (context.fromIata === 'XIY') {
            warnings.push('Fliggy depCity for XIY switched to SIA due route compatibility.');
        }
        return {
            url: `https://sjipiao.fliggy.com/flight_search_result.htm?tripType=0&depCity=${fromCode}&arrCity=${toCode}&depDate=${context.date}&depCityName=${fromName}&arrCityName=${toName}`,
            warnings
        };
    }
    return {
        url: 'https://jipiao.m.jd.com/flightList',
        warnings: ['JD result page is stateful. URL alone may not reflect route/date without popup selections.']
    };
}
async function runBrowserAction(action, params = {}) {
    const response = await executeCommand(action, params);
    if (!response.success) {
        throw new Error(response.error || `${action} failed`);
    }
    if (!response.data || typeof response.data !== 'object') {
        return {};
    }
    return response.data;
}
function normalizeRef(ref) {
    const trimmed = ref.trim();
    if (/^@e\d+$/i.test(trimmed))
        return trimmed.slice(1).toLowerCase();
    if (/^ref=e\d+$/i.test(trimmed))
        return trimmed.slice(4).toLowerCase();
    return trimmed.toLowerCase();
}
function refOrSelector(target) {
    const trimmed = target.trim();
    if (/^(@e\d+|e\d+|ref=e\d+)$/i.test(trimmed)) {
        return { ref: normalizeRef(trimmed) };
    }
    return { selector: target };
}
async function navigate(url) {
    await runBrowserAction('navigate', { url });
}
async function navigateFresh(url) {
    await navigate('about:blank');
    await waitMs(160);
    await navigate(url);
}
async function waitMs(ms) {
    await runBrowserAction('wait', { ms });
}
async function scrollDown(amount) {
    await runBrowserAction('scroll', { direction: 'down', amount });
}
async function scrollIntoView(target) {
    await runBrowserAction('scrollIntoView', refOrSelector(target));
}
async function pressKey(key) {
    await runBrowserAction('press', { key });
}
async function getUrl() {
    const data = await runBrowserAction('getPageInfo', { type: 'url' });
    return typeof data.url === 'string' ? data.url : '';
}
async function getTitle() {
    const data = await runBrowserAction('getPageInfo', { type: 'title' });
    return typeof data.title === 'string' ? data.title : '';
}
async function getCount(selector) {
    const data = await runBrowserAction('getCount', { selector });
    const count = data.count;
    return typeof count === 'number' ? count : 0;
}
async function isVisible(target) {
    const data = await runBrowserAction('isVisible', refOrSelector(target));
    return data.visible === true;
}
async function getHtml(selector, outer = true) {
    const data = await runBrowserAction('getHtml', { selector, outer });
    return typeof data.html === 'string' ? data.html : '';
}
async function getText(selector) {
    const data = await runBrowserAction('getText', { selector });
    return typeof data.text === 'string' ? data.text : '';
}
async function click(target) {
    await runBrowserAction('click', refOrSelector(target));
}
async function fill(target, text) {
    await runBrowserAction('fill', { ...refOrSelector(target), text });
}
async function snapshot(options = {}) {
    const payload = {
        interactive: options.interactive ?? true,
        compact: options.compact ?? true,
        depth: options.depth ?? 6,
        selector: options.selector || '',
        maxRefs: options.maxRefs ?? 80,
        maxChars: options.maxChars ?? 12000,
        cursor: options.cursor ?? false,
        inView: options.fullPage === true ? false : undefined
    };
    const data = await runBrowserAction('snapshot', payload);
    return typeof data.snapshot === 'string' ? data.snapshot : '';
}
async function takeScreenshotData(fullPage = false, scale) {
    const payload = { fullPage };
    if (typeof scale === 'number' && Number.isFinite(scale) && scale > 0) {
        payload.scale = scale;
    }
    const data = await runBrowserAction('screenshot', payload);
    const value = data.dataUrl;
    if (typeof value !== 'string' || !value.startsWith('data:image/')) {
        throw new Error('Screenshot dataUrl missing in response');
    }
    return {
        dataUrl: value,
        method: typeof data.method === 'string' ? data.method : undefined,
        warning: typeof data.warning === 'string' ? data.warning : undefined,
        scale: typeof data.scale === 'number' ? data.scale : undefined,
        requestedScale: typeof data.requestedScale === 'number' ? data.requestedScale : undefined,
        devicePixelRatio: typeof data.devicePixelRatio === 'number' ? data.devicePixelRatio : undefined
    };
}
function decodeScreenshotDataUrl(dataUrl) {
    const matched = dataUrl.match(/^data:image\/[a-zA-Z0-9.+-]+;base64,([A-Za-z0-9+/=]+)$/);
    if (!matched) {
        throw new Error('Unsupported screenshot dataUrl format');
    }
    return Buffer.from(matched[1], 'base64');
}
function safePathToken(value) {
    return value.replace(/[^a-zA-Z0-9._-]+/g, '_');
}
async function getPageMeta() {
    const [url, title] = await Promise.all([
        getUrl().catch(() => ''),
        getTitle().catch(() => '')
    ]);
    return { url, title };
}
function hostMatches(hostname, expectedRoot) {
    return hostname === expectedRoot || hostname.endsWith(`.${expectedRoot}`);
}
function assertRouteAndDateFromMeta(platform, meta, context) {
    let parsed;
    try {
        parsed = new URL(meta.url);
    }
    catch {
        throw new Error(`invalid url: ${meta.url || '<empty>'}`);
    }
    const host = parsed.hostname.toLowerCase();
    const pathLower = parsed.pathname.toLowerCase();
    if (platform === 'ctrip') {
        if (!hostMatches(host, 'ctrip.com')) {
            throw new Error(`unexpected host: ${parsed.hostname}`);
        }
        const routeToken = `oneway-${context.fromIata.toLowerCase()}-${context.toIata.toLowerCase()}`;
        if (!pathLower.includes(routeToken)) {
            throw new Error(`route mismatch in url path: ${parsed.pathname}`);
        }
        const depDate = parsed.searchParams.get('depdate');
        if (depDate !== context.date) {
            throw new Error(`depdate mismatch: expected ${context.date}, got ${depDate || '<empty>'}`);
        }
        return;
    }
    if (platform === 'tongcheng') {
        if (!hostMatches(host, 'ly.com')) {
            throw new Error(`unexpected host: ${parsed.hostname}`);
        }
        const routeToken = `/oneway/${context.fromIata.toLowerCase()}-${context.toIata.toLowerCase()}`;
        if (!pathLower.includes(routeToken)) {
            throw new Error(`route mismatch in url path: ${parsed.pathname}`);
        }
        const depDate = parsed.searchParams.get('date');
        if (depDate !== context.date) {
            throw new Error(`date mismatch: expected ${context.date}, got ${depDate || '<empty>'}`);
        }
        return;
    }
    if (platform === 'fliggy') {
        if (!hostMatches(host, 'fliggy.com')) {
            throw new Error(`unexpected host: ${parsed.hostname}`);
        }
        const expectedDep = context.fromIata === 'XIY' ? 'SIA' : context.fromIata;
        const dep = (parsed.searchParams.get('depCity') || '').toUpperCase();
        const arr = (parsed.searchParams.get('arrCity') || '').toUpperCase();
        const depDate = parsed.searchParams.get('depDate');
        if (dep !== expectedDep) {
            throw new Error(`depCity mismatch: expected ${expectedDep}, got ${dep || '<empty>'}`);
        }
        if (arr !== context.toIata) {
            throw new Error(`arrCity mismatch: expected ${context.toIata}, got ${arr || '<empty>'}`);
        }
        if (depDate !== context.date) {
            throw new Error(`depDate mismatch: expected ${context.date}, got ${depDate || '<empty>'}`);
        }
        return;
    }
    if (!hostMatches(host, 'qunar.com')) {
        throw new Error(`unexpected host: ${parsed.hostname}`);
    }
    const depDate = parsed.searchParams.get('searchDepartureTime');
    if (depDate !== context.date) {
        throw new Error(`searchDepartureTime mismatch: expected ${context.date}, got ${depDate || '<empty>'}`);
    }
    const fromCode = (parsed.searchParams.get('fromCode') || '').toUpperCase();
    const toCode = (parsed.searchParams.get('toCode') || '').toUpperCase();
    if (fromCode && fromCode !== context.fromIata) {
        throw new Error(`fromCode mismatch: expected ${context.fromIata}, got ${fromCode}`);
    }
    if (toCode && toCode !== context.toIata) {
        throw new Error(`toCode mismatch: expected ${context.toIata}, got ${toCode}`);
    }
}
function parseCtrip(html) {
    const rows = [];
    const cleanedHtml = html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ');
    const segments = sliceByToken(cleanedHtml, 'class="flight-item');
    for (const segment of segments) {
        const flightNo = (segment.match(/\b([A-Z0-9]{2}\d{3,4})\b/) || [])[1] || '';
        const times = [...segment.matchAll(/class="time[^"]*">(\d{2}:\d{2})/g)].map((match) => match[1]);
        const priceCandidates = [
            ...[...segment.matchAll(/<dfn>¥<\/dfn>\s*(\d{2,5})/g)].map((match) => Number(match[1])),
            ...[...segment.matchAll(/¥\s*(\d{2,5})/g)].map((match) => Number(match[1]))
        ].filter((value) => Number.isFinite(value) && value > 0);
        const price = pickLikelyTicketPrice(priceCandidates);
        const airline = (segment.match(/airlineName[^>]*>([^<]+)/) || [])[1] ||
            (segment.match(/alt="([^"]+)"/) || [])[1] ||
            '';
        const direct = !/(arrow-transfer|transfer-duration|transfer-city|经停|中转|通程)/i.test(`${segment} ${stripTags(segment)}`);
        if (flightNo && times.length >= 2 && Number.isFinite(price)) {
            rows.push({
                platform: 'ctrip',
                platform_name: PLATFORM_LABEL.ctrip,
                airline: airline.trim(),
                flight_no: flightNo,
                departure_time: times[0],
                arrival_time: times[1],
                price_tax_included: price,
                currency: 'CNY',
                direct
            });
        }
    }
    return dedupeFlights(rows);
}
function pickLikelyTicketPrice(candidates) {
    const values = candidates.filter((value) => Number.isFinite(value) && value > 0);
    if (!values.length)
        return Number.NaN;
    const last = values[values.length - 1];
    const max = Math.max(...values);
    // Ctrip rows may include tax/service fragments like "¥50"; prefer the full fare when mixed with normal fares.
    if (last < 100 && max >= 300) {
        return max;
    }
    return last;
}
function parseTongcheng(html) {
    const rows = [];
    const segments = sliceByToken(html, 'class="flight-item"');
    for (const segment of segments) {
        if (!segment.includes('flight-item-name'))
            continue;
        const title = (segment.match(/class="flight-item-name"[^>]*>([^<]+)/) || [])[1] || '';
        const flightNo = (title.match(/\b([A-Z0-9]{2}\d{3,4})\b/) || [])[1] || '';
        const times = [...segment.matchAll(/<strong[^>]*>(\d{2}:\d{2})<\/strong>/g)].map((match) => match[1]);
        const price = Number((segment.match(/¥\s*(\d+)/) || [])[1]);
        const direct = !/(经停|中转|转机)/.test(stripTags(segment));
        if (flightNo && times.length >= 2 && Number.isFinite(price)) {
            rows.push({
                platform: 'tongcheng',
                platform_name: PLATFORM_LABEL.tongcheng,
                airline: title.replace(flightNo, '').trim(),
                flight_no: flightNo,
                departure_time: times[0],
                arrival_time: times[1],
                price_tax_included: price,
                currency: 'CNY',
                direct
            });
        }
    }
    return dedupeFlights(rows);
}
function parseFliggy(html) {
    const rows = [];
    const segments = sliceByToken(html, 'J_FlightItem');
    for (const segment of segments) {
        const flightNo = (segment.match(/\b([A-Z0-9]{2}\d{3,4})\b/) || [])[1] || '';
        const times = [...segment.matchAll(/\b(\d{2}:\d{2})\b/g)].map((match) => match[1]);
        const price = Number((segment.match(/class="J_FlightListPrice">(\d+)</) || [])[1]) ||
            Number((segment.match(/¥\s*(\d+)/) || [])[1]);
        const airline = (segment.match(/class="J_line J_TestFlight">([^<]+)</) || [])[1] || '';
        const direct = !/(transferItem|经停|中转|转机|中转组合)/.test(`${segment} ${stripTags(segment)}`);
        if (flightNo && times.length >= 2 && Number.isFinite(price)) {
            rows.push({
                platform: 'fliggy',
                platform_name: PLATFORM_LABEL.fliggy,
                airline: airline.replace(flightNo, '').trim(),
                flight_no: flightNo,
                departure_time: times[0],
                arrival_time: times[1],
                price_tax_included: price,
                currency: 'CNY',
                direct
            });
        }
    }
    return dedupeFlights(rows);
}
function parseQunar(html) {
    const rows = [];
    const segments = sliceByToken(html, '<div class="b-airfly"');
    for (const segment of segments) {
        const standardFlightNo = (segment.match(/<span class="n"[^>]*>([A-Z0-9]{2}\d{3,4})<\/span>/) || [])[1] ||
            (segment.match(/\b([A-Z0-9]{2}\d{3,4})\b/) || [])[1];
        const fallbackFlightNo = [...segment.matchAll(/\b([A-Z0-9]{5,8})\b/g)]
            .map((match) => match[1])
            .find((code) => /[A-Z]/.test(code) && /\d/.test(code)) || '';
        const flightNo = standardFlightNo || fallbackFlightNo;
        const times = [...segment.matchAll(/<h2[^>]*>(\d{2}:\d{2})<\/h2>/g)].map((match) => match[1]);
        const price = Number((segment.match(/aria-label="报价：(\d+)元/) || [])[1]) ||
            Number((segment.match(/class="fix_price" title="(\d+)"/) || [])[1]);
        const airline = (segment.match(/class="air-logo"[^>]*title="([^"]+)"/) || [])[1] || '';
        const direct = !/(经停|中转|转机|停留\d+小时|转机时间)/.test(stripTags(segment));
        if (flightNo && times.length >= 2 && Number.isFinite(price)) {
            rows.push({
                platform: 'qunar',
                platform_name: PLATFORM_LABEL.qunar,
                airline: airline.trim(),
                flight_no: flightNo,
                departure_time: times[0],
                arrival_time: times[1],
                price_tax_included: price,
                currency: 'CNY',
                direct
            });
        }
    }
    return dedupeFlights(rows);
}
function parseJdFromSnapshot(snapshotText) {
    const rows = [];
    const lines = snapshotText.split('\n');
    for (const line of lines) {
        const matched = line.match(/- generic "([^"]+)"/);
        if (!matched)
            continue;
        const text = matched[1];
        const flightNo = (text.match(/\b([A-Z0-9]{2}\d{3,4})\b/) || [])[1] || '';
        if (!flightNo)
            continue;
        const times = [...text.matchAll(/\b(\d{2}:\d{2})\b/g)].map((item) => item[1]);
        if (times.length < 2)
            continue;
        const prices = [...text.matchAll(/¥\s*(\d+)/g)].map((item) => Number(item[1]));
        if (!prices.length)
            continue;
        const airlineMatch = text.match(/已省\s*\d+\s*([^\s]+?)([A-Z0-9]{2}\d{3,4})/);
        const direct = !/(经停|中转|转机)/.test(text);
        rows.push({
            platform: 'jd',
            platform_name: PLATFORM_LABEL.jd,
            airline: airlineMatch ? airlineMatch[1].trim() : '',
            flight_no: flightNo,
            departure_time: times[0],
            arrival_time: times[1],
            price_tax_included: prices[prices.length - 1],
            currency: 'CNY',
            direct
        });
    }
    return dedupeFlights(rows);
}
function parseJdFromHtml(html) {
    const rows = [];
    if (!html.trim())
        return rows;
    const segments = html.match(/<table[\s\S]*?<\/table>/g) || [];
    for (const segment of segments) {
        if (!/(J_line|J_FlightListPrice|flight-item-tr|订票)/.test(segment))
            continue;
        const text = stripTags(segment).replace(/\s+/g, ' ').trim();
        if (!text)
            continue;
        const flightNo = (text.match(/\b([A-Z0-9]{2}\d{3,4})\b/) || [])[1] || '';
        if (!flightNo)
            continue;
        const times = [...text.matchAll(/\b(\d{2}:\d{2})\b/g)].map((item) => item[1]);
        if (times.length < 2)
            continue;
        const price = Number((segment.match(/class="J_FlightListPrice">(\d+)</) || [])[1]) ||
            Number((text.match(/¥\s*([0-9]{2,5}(?:\.\d+)?)/) || [])[1]);
        if (!Number.isFinite(price))
            continue;
        const airlineRaw = (segment.match(/class="J_line[^"]*"[^>]*>([^<]+)</) || [])[1] ||
            (text.match(/([\u4e00-\u9fffA-Za-z·\s]{1,20}?)([A-Z0-9]{2}\d{3,4})/) || [])[1] ||
            '';
        const airline = airlineRaw.replace(/\s+/g, ' ').replace(flightNo, '').trim();
        const direct = !/(经停|中转|转机|停留\d+小时|转机时间)/.test(text);
        rows.push({
            platform: 'jd',
            platform_name: PLATFORM_LABEL.jd,
            airline,
            flight_no: flightNo,
            departure_time: times[0],
            arrival_time: times[1],
            price_tax_included: Math.round(price),
            currency: 'CNY',
            direct
        });
    }
    return dedupeFlights(rows);
}
function collectJdFlights(snapshotText, html) {
    return dedupeFlights([
        ...parseJdFromSnapshot(snapshotText),
        ...parseSnapshotFlightRows(snapshotText, 'jd'),
        ...parseJdFromHtml(html)
    ]);
}
function parseSnapshotFlightRows(snapshotText, platform) {
    const rows = [];
    const lines = snapshotText.split('\n');
    for (const line of lines) {
        const matched = line.match(/- (?:generic|link|button) "([^"]+)"/);
        if (!matched)
            continue;
        const text = matched[1].replace(/\s+/g, ' ').trim();
        if (!text)
            continue;
        const flightNo = (text.match(/\b([A-Z0-9]{2}\d{3,4})\b/) || [])[1] || '';
        if (!flightNo)
            continue;
        const times = [...text.matchAll(/\b([01]\d|2[0-3]):([0-5]\d)\b/g)].map((item) => `${item[1]}:${item[2]}`);
        if (times.length < 2)
            continue;
        const priceMatches = [...text.matchAll(/¥\s*([0-9]{2,5}(?:\.\d+)?)/g)];
        if (!priceMatches.length)
            continue;
        const numericPrice = Number.parseFloat(priceMatches[priceMatches.length - 1][1]);
        if (!Number.isFinite(numericPrice))
            continue;
        const airlineMatch = text.match(/([\u4e00-\u9fffA-Za-z·｜\s]{1,20}?)([A-Z0-9]{2}\d{3,4})/) ||
            text.match(/([^\s]{1,20}?)([A-Z0-9]{2}\d{3,4})/);
        const airline = airlineMatch ? airlineMatch[1].replace(/已省\s*\d+|￥|¥/g, '').trim() : '';
        const direct = !/(经停|中转|转机)/.test(text);
        rows.push({
            platform,
            platform_name: PLATFORM_LABEL[platform],
            airline,
            flight_no: flightNo,
            departure_time: times[0],
            arrival_time: times[1],
            price_tax_included: Math.round(numericPrice),
            currency: 'CNY',
            direct
        });
    }
    return dedupeFlights(rows);
}
function isCtripSkeletonOnly(resultWrapperHtml) {
    if (!resultWrapperHtml.trim())
        return false;
    const fakeCount = (resultWrapperHtml.match(/fake-flight-summary/g) || []).length;
    if (fakeCount < 2)
        return false;
    return !/class="[^"]*flight-item/i.test(resultWrapperHtml);
}
function isLikelyJdEmptyList(snapshotText) {
    const hasBottomMarker = snapshotText.includes('已经到底了哦');
    const hasFlightNo = /\b[A-Z0-9]{2}\d{3,4}\b/.test(snapshotText);
    return hasBottomMarker && !hasFlightNo;
}
function findRefFromSnapshot(snapshotText, predicate) {
    const lines = snapshotText.split('\n');
    for (const line of lines) {
        if (!line.includes('[ref=@'))
            continue;
        if (!predicate(line))
            continue;
        const ref = (line.match(/\[ref=@(e\d+)\]/) || [])[1];
        if (ref)
            return ref;
    }
    return null;
}
function findRefByGenericText(snapshotText, matcher) {
    return findRefFromSnapshot(snapshotText, (line) => {
        const matched = line.match(/- generic "([^"]+)" \[ref=@e\d+\]/);
        if (!matched)
            return false;
        return matcher(matched[1], line);
    });
}
function parseSnapshotGenericEntries(snapshotText) {
    const entries = [];
    const lines = snapshotText.split('\n');
    for (const line of lines) {
        const matched = line.match(/- generic "([^"]+)" \[ref=@(e\d+)\]/);
        if (!matched)
            continue;
        entries.push({
            ref: matched[2],
            text: matched[1].trim(),
            line
        });
    }
    return entries;
}
function isLikelyCityName(text) {
    const value = text.trim();
    if (!value)
        return false;
    if (value.length > 6)
        return false;
    if (!/[\u4e00-\u9fff]/.test(value))
        return false;
    if (/[0-9月周]/.test(value))
        return false;
    if (/(单程|往返|返程|经济舱|公务|头等|儿童|成人|婴儿|飞机票查询|清除|国内|国际|历史|热门|定位中|在线值机|低价|行程|我的订单)/.test(value)) {
        return false;
    }
    return true;
}
function pickJdHomeCityFieldRefs(snapshotText) {
    const entries = parseSnapshotGenericEntries(snapshotText);
    const cityEntries = [];
    for (const entry of entries) {
        if (entry.line.includes('[nth='))
            continue;
        if (!isLikelyCityName(entry.text))
            continue;
        cityEntries.push(entry);
        if (cityEntries.length >= 2)
            break;
    }
    return {
        departureRef: cityEntries[0]?.ref || null,
        arrivalRef: cityEntries[1]?.ref || null
    };
}
function pickSnapshotTextboxRef(snapshotText) {
    const textboxLine = snapshotText
        .split('\n')
        .find((line) => line.includes('textbox "城市/机场/中英文或拼音"'));
    if (textboxLine) {
        const matched = textboxLine.match(/\[ref=@(e\d+)\]/);
        if (matched)
            return matched[1];
    }
    return findRefFromSnapshot(snapshotText, (line) => line.includes('textbox'));
}
function pickCityResultRef(snapshotText, cityName) {
    const target = normalizeComparableText(cityName);
    const entries = parseSnapshotGenericEntries(snapshotText);
    const exact = entries.find((entry) => !entry.line.includes('[nth=') && normalizeComparableText(entry.text) === target);
    if (exact)
        return exact.ref;
    const exactWithNth = entries.find((entry) => normalizeComparableText(entry.text) === target);
    if (exactWithNth)
        return exactWithNth.ref;
    const includes = entries.find((entry) => !entry.line.includes('[nth=') && normalizeComparableText(entry.text).includes(target));
    if (includes)
        return includes.ref;
    const includesWithNth = entries.find((entry) => normalizeComparableText(entry.text).includes(target));
    if (includesWithNth)
        return includesWithNth.ref;
    return null;
}
function pickJdDateRef(date, snapshotText) {
    const month = Number.parseInt(date.slice(5, 7), 10);
    const day = Number.parseInt(date.slice(8, 10), 10);
    if (!Number.isFinite(month) || !Number.isFinite(day))
        return null;
    const targetMonth = String(month).padStart(2, '0');
    const targetDay = String(day).padStart(2, '0');
    let fallbackRef = null;
    const lines = snapshotText.split('\n');
    for (const line of lines) {
        const matched = line.match(/- generic "([^"]+)" \[ref=@(e\d+)\]/);
        if (!matched)
            continue;
        const text = matched[1].trim();
        const compact = text.replace(/\s+/g, '');
        const normalizedMonthDay = compact.replace(/[./]/g, '-');
        if (line.includes('[nth='))
            continue;
        // Prefer exact month-day when present in text (e.g., "03-26", "3月26日").
        if (normalizedMonthDay.includes(`${targetMonth}-${targetDay}`) || compact.includes(`${month}月${day}`)) {
            return matched[2];
        }
        // If line contains an explicit month-day, and it's not the target month/day, skip day fallback.
        if (/\b\d{1,2}[-/.]\d{1,2}\b/.test(normalizedMonthDay) || /\d{1,2}月\d{1,2}日?/.test(compact)) {
            continue;
        }
        // Calendar/day-strip entries may contain lunar labels and prices, e.g. "初十 26 ¥1091".
        // Extract standalone 1-2 digit day tokens (ignore time-like HH:mm).
        const dayTokens = [...text.matchAll(/(?:^|[^\d:])([1-9]|[12]\d|3[01])(?=$|[^\d:])/g)].map((item) => Number.parseInt(item[1], 10));
        if (dayTokens.includes(day) && !fallbackRef) {
            fallbackRef = matched[2];
        }
    }
    return fallbackRef;
}
async function snapshotJdCityPanel(maxAttempts = 8) {
    let lastSnapshot = '';
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        const snap = await snapshot({ fullPage: true, maxChars: 120000, maxRefs: 500 });
        lastSnapshot = snap;
        if (pickSnapshotTextboxRef(snap) || snap.includes('城市/机场/中英文或拼音')) {
            return snap;
        }
        await waitMs(500);
    }
    return lastSnapshot;
}
async function selectJdCity(cityName) {
    let panelSnapshot = await snapshotJdCityPanel();
    const inputRef = pickSnapshotTextboxRef(panelSnapshot);
    if (!inputRef) {
        throw new Error(`JD city search input not found for ${cityName}`);
    }
    await click(inputRef);
    await waitMs(180);
    await fill(inputRef, cityName);
    await waitMs(900);
    panelSnapshot = await snapshotJdCityPanel(6);
    let cityRef = pickCityResultRef(panelSnapshot, cityName);
    if (!cityRef) {
        await pressKey('Enter');
        await waitMs(900);
        panelSnapshot = await snapshotJdCityPanel(4);
        cityRef = pickCityResultRef(panelSnapshot, cityName);
    }
    if (cityRef) {
        await click(cityRef);
        await waitMs(2200);
    }
    else {
        await pressKey('Enter');
        await waitMs(2200);
    }
    const currentUrl = await getUrl().catch(() => '');
    if (currentUrl.includes('/city')) {
        panelSnapshot = await snapshotJdCityPanel(4);
        const retryRef = pickCityResultRef(panelSnapshot, cityName);
        if (retryRef) {
            await click(retryRef);
            await waitMs(2200);
        }
    }
}
async function dismissFliggyNotifyPopup() {
    const selectors = [
        '#J_Flight_Notify_Close_Btn',
        '.flight-notify-panel-container #J_Flight_Notify_Close_Btn',
        '.flight-notify-panel-container .notify-button'
    ];
    const visibleSelectors = [
        '.flight-notify-panel-container .notify-panel-dialog',
        '#J_Flight_Notify_Close_Btn',
        '.flight-notify-panel-container .notify-button'
    ];
    const isPopupVisible = async () => {
        for (const selector of visibleSelectors) {
            const visible = await isVisible(selector).catch(() => false);
            if (visible)
                return true;
        }
        return false;
    };
    // Fliggy popup may appear asynchronously after list render; poll & close for a short window.
    for (let round = 0; round < 10; round += 1) {
        const popupVisible = await isPopupVisible();
        if (!popupVisible) {
            await waitMs(round < 3 ? 260 : 120);
            continue;
        }
        for (const selector of selectors) {
            const clickable = await isVisible(selector).catch(() => false);
            if (!clickable)
                continue;
            try {
                await click(selector);
                await waitMs(320);
            }
            catch {
                // Ignore and continue with fallback selectors.
            }
        }
        try {
            const snap = await snapshot({ fullPage: true, maxChars: 32000 });
            const closeRef = findRefFromSnapshot(snap, (line) => line.includes('button "我知道了"') ||
                line.includes('generic "我知道了"') ||
                line.includes('"我知道了"')) ||
                findRefByGenericText(snap, (text) => text.includes('我知道了') || text.trim() === '知道了');
            if (closeRef) {
                await click(closeRef);
                await waitMs(320);
            }
        }
        catch {
            // Ignore and continue with keyboard fallback.
        }
        try {
            await runBrowserAction('press', { key: 'Escape' });
            await waitMs(180);
        }
        catch {
            // Ignore final fallback failures.
        }
    }
    return !(await isPopupVisible());
}
function findFliggyRowSelectorByFlight(html, flightNo) {
    const token = normalizeFlightToken(flightNo);
    if (!token)
        return null;
    const segments = sliceByToken(html, 'class="flight-list-item');
    for (const segment of segments) {
        if (!normalizeFlightToken(segment).includes(token))
            continue;
        const originNo = (segment.match(/data-origin-no="(\d+)"/) || [])[1];
        if (originNo) {
            return `.flight-list-item[data-origin-no="${originNo}"]`;
        }
    }
    return null;
}
function findNthRowIndexByFlight(html, flightNo, segmentToken) {
    const token = normalizeFlightToken(flightNo);
    if (!token)
        return null;
    const segments = sliceByToken(html, segmentToken);
    for (let idx = 0; idx < segments.length; idx += 1) {
        if (!normalizeFlightToken(segments[idx]).includes(token))
            continue;
        return idx + 1;
    }
    return null;
}
function uniqueSelectors(selectors) {
    return [...new Set(selectors.map((item) => item.trim()).filter(Boolean))];
}
function findCtripRowSelectorsByFlight(html, flightNo) {
    const token = normalizeFlightToken(flightNo);
    if (!token)
        return [];
    const selectors = [];
    const segments = sliceByToken(html, 'class="flight-item domestic"');
    for (const segment of segments) {
        if (!normalizeFlightToken(segment).includes(token))
            continue;
        const airlineId = (segment.match(/id="(airlineName[^"]+)"/) || [])[1];
        const flightInfoId = (segment.match(/id="(flightInfo-[^"]+)"/) || [])[1];
        if (airlineId)
            selectors.push(`#${airlineId}`);
        if (flightInfoId)
            selectors.push(`#${flightInfoId}`);
        break;
    }
    const index = findNthRowIndexByFlight(html, flightNo, 'class="flight-item domestic"');
    if (index) {
        selectors.push(`.flight-list .flight-item.domestic:nth-of-type(${index})`);
        selectors.push(`.flight-item.domestic:nth-of-type(${index})`);
    }
    return uniqueSelectors(selectors);
}
function findPlatformRowSelectorsByFlight(platform, html, flightNo) {
    if (!html.trim())
        return [];
    if (platform === 'fliggy') {
        const fliggySelector = findFliggyRowSelectorByFlight(html, flightNo);
        return fliggySelector ? [fliggySelector] : [];
    }
    if (platform === 'ctrip') {
        return findCtripRowSelectorsByFlight(html, flightNo);
    }
    if (platform === 'tongcheng') {
        const index = findNthRowIndexByFlight(html, flightNo, 'class="flight-item"');
        if (!index)
            return [];
        return [
            `.dataListContainer .flight-item:nth-of-type(${index})`,
            `.flight-item:nth-of-type(${index})`
        ];
    }
    if (platform === 'qunar') {
        const index = findNthRowIndexByFlight(html, flightNo, '<div class="b-airfly"');
        if (!index)
            return [];
        return [
            `.m-airfly-lst .b-airfly:nth-of-type(${index})`,
            `.b-airfly:nth-of-type(${index})`
        ];
    }
    return [];
}
async function locateFlightFromSnapshot(platform, flightNo, maxScrolls, scrollStep) {
    const selectors = FLIGHT_SNAPSHOT_SELECTORS[platform] || [];
    let attempts = 0;
    const scanSnapshot = async (strategy, selector, options = {}) => {
        attempts += 1;
        try {
            const snap = await snapshot({
                fullPage: options.fullPage ?? true,
                interactive: options.interactive ?? true,
                compact: options.compact ?? true,
                depth: options.depth ?? 8,
                maxRefs: options.maxRefs ?? 500,
                maxChars: options.maxChars ?? 180000,
                selector: selector || options.selector || ''
            });
            const matched = findFlightRefInSnapshot(snap, flightNo);
            if (!matched)
                return null;
            return {
                ref: matched.ref,
                strategy,
                attempts,
                snapshot_selector: selector || undefined,
                anchor_line: snap.split('\n')[matched.anchor_line_index] || undefined,
                matched_line: matched.line
            };
        }
        catch {
            return null;
        }
    };
    for (const selector of selectors) {
        const found = await scanSnapshot(`selector-snapshot(${selector})`, selector, {
            fullPage: true,
            interactive: true,
            compact: true,
            maxRefs: 500,
            maxChars: 180000
        });
        if (found)
            return found;
    }
    const fullPageHit = await scanSnapshot('full-page snapshot', undefined, {
        fullPage: true,
        interactive: true,
        compact: true,
        maxRefs: 500,
        maxChars: 220000
    });
    if (fullPageHit)
        return fullPageHit;
    const broadHit = await scanSnapshot('broad snapshot (non-interactive)', undefined, {
        fullPage: true,
        interactive: false,
        compact: false,
        maxRefs: 600,
        maxChars: 220000
    });
    if (broadHit)
        return broadHit;
    try {
        await pressKey('Home');
        await waitMs(300);
    }
    catch {
        // Ignore and continue with viewport scanning.
    }
    for (let round = 0; round < maxScrolls; round += 1) {
        if (platform === 'fliggy' && round % 3 === 0) {
            await dismissFliggyNotifyPopup().catch(() => false);
        }
        const found = await scanSnapshot(`viewport-scan#${round + 1}`, undefined, {
            fullPage: false,
            interactive: true,
            compact: true,
            maxRefs: 220,
            maxChars: 70000
        });
        if (found)
            return found;
        if (round < maxScrolls - 1) {
            await scrollDown(scrollStep).catch(() => undefined);
            await waitMs(280).catch(() => undefined);
        }
    }
    return {
        strategy: 'not-found',
        attempts
    };
}
function filterFlights(rows, start, end, directOnly, top, passengerMix) {
    const filtered = rows.filter((row) => {
        if (directOnly && !row.direct)
            return false;
        if (!inWindow(row.departure_time, start, end))
            return false;
        return Number.isFinite(row.price_tax_included);
    });
    filtered.sort((a, b) => {
        const totalDiff = estimateTotalPriceTaxIncluded(a.price_tax_included, passengerMix) -
            estimateTotalPriceTaxIncluded(b.price_tax_included, passengerMix);
        if (totalDiff !== 0)
            return totalDiff;
        return a.price_tax_included - b.price_tax_included;
    });
    return filtered.slice(0, top);
}
async function attemptWithRetries(attempts) {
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
async function fetchCtrip(context) {
    const { url } = buildPlatformUrl('ctrip', context);
    return attemptWithRetries([
        async () => {
            await navigateFresh(url);
            await waitMs(6500);
            for (let retry = 0; retry < 4; retry += 1) {
                const count = await getCount('.flight-item').catch(() => 0);
                if (count > 0)
                    break;
                await waitMs(1500);
            }
            const mergedRows = [];
            const collectRows = async () => {
                const listHtml = await getHtml('.flight-list', true).catch(() => '');
                const bodyHtml = await getHtml('body', true).catch(() => '');
                if (listHtml) {
                    mergedRows.push(...parseCtrip(listHtml));
                }
                else if (bodyHtml) {
                    mergedRows.push(...parseCtrip(bodyHtml));
                }
            };
            await collectRows();
            let previousCount = await getCount('.flight-item').catch(() => 0);
            let stableRounds = 0;
            for (let index = 0; index < 6; index += 1) {
                await scrollDown(3200);
                await waitMs(1800);
                await collectRows();
                const currentCount = await getCount('.flight-item').catch(() => previousCount);
                if (currentCount <= previousCount) {
                    stableRounds += 1;
                }
                else {
                    stableRounds = 0;
                }
                previousCount = Math.max(previousCount, currentCount);
                if (stableRounds >= 2)
                    break;
            }
            let flights = dedupeFlights(mergedRows);
            if (!flights.length) {
                const bodyHtml = await getHtml('body', true).catch(() => '');
                if (bodyHtml) {
                    flights = parseCtrip(bodyHtml);
                }
            }
            if (!flights.length) {
                const snapshotText = await snapshot({
                    fullPage: true,
                    maxChars: 220000,
                    maxRefs: 1200,
                    interactive: false,
                    compact: false,
                    depth: 12
                }).catch(() => '');
                if (snapshotText) {
                    flights = parseSnapshotFlightRows(snapshotText, 'ctrip');
                }
            }
            if (!flights.length) {
                const resultWrapperHtml = await getHtml('.result-wrapper', true).catch(() => '');
                if (isCtripSkeletonOnly(resultWrapperHtml)) {
                    throw new Error('Ctrip result page stayed in skeleton loading state (likely anti-bot throttling)');
                }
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
            await waitMs(3000);
            await snapshot({ fullPage: true, maxChars: 120000, maxRefs: 400, interactive: false, compact: false });
            const html = await getHtml('body', true);
            let flights = parseCtrip(html);
            if (!flights.length) {
                const snap = await snapshot({
                    fullPage: true,
                    maxChars: 220000,
                    maxRefs: 1200,
                    interactive: false,
                    compact: false,
                    depth: 12
                }).catch(() => '');
                if (snap) {
                    flights = parseSnapshotFlightRows(snap, 'ctrip');
                }
            }
            if (!flights.length) {
                const resultWrapperHtml = await getHtml('.result-wrapper', true).catch(() => '');
                if (isCtripSkeletonOnly(resultWrapperHtml)) {
                    throw new Error('Ctrip result page stayed in skeleton loading state (likely anti-bot throttling)');
                }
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
            await waitMs(5000);
            const html = await getHtml('body', true);
            let flights = parseCtrip(html);
            if (!flights.length) {
                const snap = await snapshot({
                    fullPage: true,
                    maxChars: 220000,
                    maxRefs: 1200,
                    interactive: false,
                    compact: false,
                    depth: 12
                }).catch(() => '');
                if (snap) {
                    flights = parseSnapshotFlightRows(snap, 'ctrip');
                }
            }
            if (!flights.length) {
                const resultWrapperHtml = await getHtml('.result-wrapper', true).catch(() => '');
                if (isCtripSkeletonOnly(resultWrapperHtml)) {
                    throw new Error('Ctrip result page stayed in skeleton loading state (likely anti-bot throttling)');
                }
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
            await navigateFresh('https://flights.ctrip.com/');
            await waitMs(4500);
            await navigate(url);
            await waitMs(7000);
            const html = await getHtml('body', true);
            let flights = parseCtrip(html);
            if (!flights.length) {
                const snap = await snapshot({
                    fullPage: true,
                    maxChars: 220000,
                    maxRefs: 1200,
                    interactive: false,
                    compact: false,
                    depth: 12
                }).catch(() => '');
                if (snap) {
                    flights = parseSnapshotFlightRows(snap, 'ctrip');
                }
            }
            if (!flights.length) {
                const resultWrapperHtml = await getHtml('.result-wrapper', true).catch(() => '');
                if (isCtripSkeletonOnly(resultWrapperHtml)) {
                    throw new Error('Ctrip result page stayed in skeleton loading state (likely anti-bot throttling)');
                }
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
async function fetchTongcheng(context) {
    const { url } = buildPlatformUrl('tongcheng', context);
    return attemptWithRetries([
        async () => {
            await navigateFresh(url);
            await waitMs(6500);
            const html = await getHtml('.dataListContainer', true).catch(async () => getHtml('body', true));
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
            await waitMs(3000);
            await snapshot({ fullPage: true, maxChars: 120000, maxRefs: 400, interactive: false, compact: false });
            const html = await getHtml('body', true);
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
            await waitMs(5000);
            const html = await getHtml('body', true);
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
async function fetchFliggy(context) {
    const { url } = buildPlatformUrl('fliggy', context);
    return attemptWithRetries([
        async () => {
            await navigateFresh(url);
            await waitMs(7000);
            const html = await getHtml('body', true);
            const meta = await getPageMeta();
            assertRouteAndDateFromMeta('fliggy', meta, context);
            return {
                method: 'result-url + body parse',
                url: meta.url,
                title: meta.title,
                flights: parseFliggy(html)
            };
        },
        async () => {
            await navigateFresh(url);
            await waitMs(3000);
            await snapshot({ fullPage: true, maxChars: 120000, maxRefs: 400, interactive: false, compact: false });
            const html = await getHtml('body', true);
            const meta = await getPageMeta();
            assertRouteAndDateFromMeta('fliggy', meta, context);
            return {
                method: 'retry1 body-wide',
                url: meta.url,
                title: meta.title,
                flights: parseFliggy(html)
            };
        },
        async () => {
            await navigateFresh('https://www.fliggy.com/?tab=flight&_er_static=true');
            await waitMs(5000);
            await navigate(url);
            await waitMs(7000);
            const html = await getHtml('body', true);
            const meta = await getPageMeta();
            assertRouteAndDateFromMeta('fliggy', meta, context);
            return {
                method: 'retry2 home->result-url',
                url: meta.url,
                title: meta.title,
                flights: parseFliggy(html)
            };
        }
    ]);
}
async function fetchQunar(context) {
    const { url } = buildPlatformUrl('qunar', context);
    return attemptWithRetries([
        async () => {
            await navigateFresh(url);
            await waitMs(7000);
            for (let retry = 0; retry < 4; retry += 1) {
                const rowCount = await getCount('div.b-airfly').catch(() => 0);
                if (rowCount > 0)
                    break;
                await waitMs(1500);
            }
            let html = await getHtml('.m-airfly-lst', true).catch(async () => getHtml('body', true));
            let flights = parseQunar(html);
            let pagerHtml = '';
            for (let retry = 0; retry < 4; retry += 1) {
                pagerHtml = await getHtml('.m-page', true).catch(() => '');
                if (pagerHtml.includes('data-pager-pageno='))
                    break;
                await waitMs(1200);
            }
            const pageNumbers = [...pagerHtml.matchAll(/data-pager-pageno="(\d+)"/g)]
                .map((match) => Number.parseInt(match[1], 10))
                .filter((pageNo) => Number.isFinite(pageNo) && pageNo >= 2)
                .sort((a, b) => a - b);
            for (const pageNo of pageNumbers) {
                await click(`a[data-pager-pageno="${pageNo}"]`);
                await waitMs(2500);
                for (let retry = 0; retry < 3; retry += 1) {
                    const rowCount = await getCount('div.b-airfly').catch(() => 0);
                    if (rowCount > 0)
                        break;
                    await waitMs(1200);
                }
                html = await getHtml('.m-airfly-lst', true).catch(async () => getHtml('body', true));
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
            await waitMs(3000);
            await snapshot({ fullPage: true, maxChars: 120000, maxRefs: 400, interactive: false, compact: false });
            const html = await getHtml('body', true);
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
            await waitMs(5000);
            const html = await getHtml('body', true);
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
async function fetchJd(context) {
    const depInput = context.fromCityZh || context.fromCityName || context.fromIata;
    const arrInput = context.toCityZh || context.toCityName || context.toIata;
    return attemptWithRetries([
        async () => {
            await navigateFresh('https://jipiao.m.jd.com/');
            await waitMs(6000);
            let usedHomeSelectionFlow = true;
            try {
                let snap = await snapshot({ fullPage: true, maxChars: 30000, maxRefs: 250 });
                const homeRefs = pickJdHomeCityFieldRefs(snap);
                const depTriggerRef = homeRefs.departureRef || 'e2';
                try {
                    await click(depTriggerRef);
                }
                catch {
                    const fallbackDepRef = findRefByGenericText(snap, (text) => normalizeComparableText(text) === normalizeComparableText(depInput));
                    if (!fallbackDepRef)
                        throw new Error('JD departure field not found');
                    await click(fallbackDepRef);
                }
                await waitMs(1400);
                await selectJdCity(depInput);
                snap = await snapshot({ fullPage: true, maxChars: 30000, maxRefs: 250 });
                const arrivalRefs = pickJdHomeCityFieldRefs(snap);
                const arrTriggerRef = arrivalRefs.arrivalRef || 'e4';
                try {
                    await click(arrTriggerRef);
                }
                catch {
                    const fallbackArrRef = findRefByGenericText(snap, (text) => normalizeComparableText(text) === normalizeComparableText(arrInput));
                    if (!fallbackArrRef)
                        throw new Error('JD arrival field not found');
                    await click(fallbackArrRef);
                }
                await waitMs(1400);
                await selectJdCity(arrInput);
                snap = await snapshot({ fullPage: true, maxChars: 30000 });
                const searchRef = findRefFromSnapshot(snap, (line) => line.includes('button "飞机票查询"')) || 'e10';
                await click(searchRef);
                await waitMs(8500);
                snap = await snapshot({ fullPage: true, maxChars: 36000 });
                const moreDateRef = findRefByGenericText(snap, (text) => text.includes('更多 日期') || text.includes('更多日期'));
                if (!moreDateRef) {
                    throw new Error(`JD date picker trigger not found for ${context.date}`);
                }
                await click(moreDateRef);
                await waitMs(2300);
                const calendar = await snapshot({ fullPage: true, maxChars: 180000, maxRefs: 900 });
                const dateRef = pickJdDateRef(context.date, calendar);
                if (!dateRef) {
                    throw new Error(`JD date option not found for ${context.date}`);
                }
                await click(dateRef);
                await waitMs(8500);
                const verifyDateSnapshot = await snapshot({ fullPage: true, maxChars: 60000, maxRefs: 300 });
                if (!pickJdDateRef(context.date, verifyDateSnapshot)) {
                    throw new Error(`JD date mismatch after selection: expected ${context.date}`);
                }
            }
            catch (error) {
                if (error instanceof Error && error.message.startsWith('JD date')) {
                    throw error;
                }
                usedHomeSelectionFlow = false;
                await navigateFresh('https://jipiao.m.jd.com/flightList');
                await waitMs(8000);
            }
            const finalSnapshot = await snapshot({ fullPage: true, maxChars: 38000 });
            const finalHtml = await getHtml('body', true).catch(() => '');
            const meta = await getPageMeta();
            assertJdRoute(meta, context);
            let flights = collectJdFlights(finalSnapshot, finalHtml);
            if (!flights.length) {
                const deepSnapshot = await snapshot({
                    fullPage: true,
                    maxChars: 220000,
                    maxRefs: 1200,
                    interactive: false,
                    compact: false,
                    depth: 12
                }).catch(() => '');
                const deepHtml = await getHtml('body', true).catch(() => '');
                if (deepSnapshot) {
                    flights = collectJdFlights(deepSnapshot, deepHtml);
                    if (!flights.length && isLikelyJdEmptyList(deepSnapshot)) {
                        throw new Error('JD page reached end-of-list without flight rows (route state/filter likely mismatched)');
                    }
                }
            }
            return {
                method: usedHomeSelectionFlow ? 'home city popup + flightList more-date' : 'home flow fallback -> direct flightList',
                url: meta.url,
                title: meta.title,
                flights
            };
        },
        async () => {
            await waitMs(2500);
            const broadSnapshot = await snapshot({
                fullPage: true,
                maxChars: 120000,
                maxRefs: 400,
                interactive: false,
                compact: false
            });
            const broadHtml = await getHtml('body', true).catch(() => '');
            const meta = await getPageMeta();
            const flights = collectJdFlights(broadSnapshot, broadHtml);
            if (flights.length > 0) {
                assertJdRoute(meta, context);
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
        },
        async () => {
            await navigateFresh('https://jipiao.m.jd.com/flightList');
            await waitMs(7000);
            const listSnapshot = await snapshot({
                fullPage: true,
                maxChars: 220000,
                maxRefs: 1200,
                interactive: false,
                compact: false,
                depth: 12
            });
            const listHtml = await getHtml('body', true).catch(() => '');
            const meta = await getPageMeta();
            const flights = collectJdFlights(listSnapshot, listHtml);
            if (flights.length > 0) {
                assertJdRoute(meta, context);
            }
            else if (isLikelyJdEmptyList(listSnapshot)) {
                throw new Error('JD page reached end-of-list without flight rows (route state/filter likely mismatched)');
            }
            return {
                method: 'retry2 direct flightList parse',
                url: meta.url,
                title: meta.title,
                flights
            };
        }
    ]);
}
async function fetchPlatform(platform, context) {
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
function toPlatformStatus(platform, outcome, qualifiedFlights) {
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
function formatCityRecord(record) {
    return {
        iata: record.iata,
        city_zh: record.cityZh || null,
        city_en: record.cityEn || null,
        airport_en: record.airportEn || null,
        aliases: record.aliases
    };
}
async function prepareResultPageForShot(platform, context) {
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
    const waitTime = platform === 'fliggy' ? 7000 :
        platform === 'ctrip' ? 6500 :
            platform === 'tongcheng' ? 6500 :
                6500;
    await waitMs(waitTime);
    return warnings;
}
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
        .option('--adults <n>', 'Adult passengers (default: 1)', '1')
        .option('--children <n>', 'Child passengers (default: 0)', '0')
        .option('--infants <n>', 'Infant passengers (default: 0)', '0')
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
            const passengerMix = parsePassengerMix({
                adults: options.adults,
                children: options.children,
                infants: options.infants
            });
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
            if (passengerMix.children > 0 || passengerMix.infants > 0) {
                warnings.push('Child/infant fares are estimated with the same displayed base fare as adults. Final payable may vary by platform fare rules.');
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
                const qualifiedFlights = filterFlights(outcome.flights, start, end, directOnly, outcome.flights.length || 1_000_000, passengerMix).length;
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
            const finalResults = filterFlights(dedupeFlights(mergedFlights), start, end, directOnly, top, passengerMix);
            const resultsWithPricing = finalResults.map((row) => toResultWithPricing(row, passengerMix));
            outputSuccess({
                query: {
                    platform: options.platform,
                    from_iata: from,
                    to_iata: to,
                    date,
                    start,
                    end,
                    adults: passengerMix.adults,
                    children: passengerMix.children,
                    infants: passengerMix.infants,
                    total_passengers: passengerMix.total,
                    direct_only: directOnly,
                    allow_past_date: allowPastDate,
                    top,
                    sort: 'total_price_asc',
                    output: 'json',
                    estimation_model: 'base_fare_x_passenger_count',
                    evidence_dir: captureEvidence ? evidenceRoot : null,
                    continue_on_error: continueOnError
                },
                results: resultsWithPricing,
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
//# sourceMappingURL=flight.js.map