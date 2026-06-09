import { PLATFORM_LABEL } from './types.js';
import { dedupeFlights, sliceByToken, stripTags } from './utils.js';
export function parseCtrip(html) {
    const rows = [];
    const cleanedHtml = html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ');
    const segments = sliceByToken(cleanedHtml, 'class="flight-item');
    for (const segment of segments) {
        const flightNo = (segment.match(/\b([A-Z0-9]{2}\d{3,4})\b/) || [])[1] || '';
        const times = [...segment.matchAll(/class="time[^"]*">(\d{2}:\d{2})/g)].map((match) => match[1]);
        const price = extractCtripTicketPrice(segment);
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
export function extractCtripTicketPrice(segment) {
    const mainPrice = pickLastCtripPrice(collectCtripPrices(segment, /<span\b(?=[^>]*\bclass="[^"]*\bprice\b)(?=[^>]*\bid="travelPackage_price[^"]*")[^>]*>\s*<dfn>¥<\/dfn>\s*(\d{2,5})/gi));
    if (Number.isFinite(mainPrice))
        return mainPrice;
    const classPrice = pickLastCtripPrice(collectCtripPrices(segment, /<span\b(?=[^>]*\bclass="[^"]*\bprice\b)[^>]*>\s*<dfn>¥<\/dfn>\s*(\d{2,5})/gi));
    if (Number.isFinite(classPrice))
        return classPrice;
    const priceCandidates = [
        ...collectCtripPrices(segment, /<dfn>¥<\/dfn>\s*(\d{2,5})/g),
        ...collectCtripPrices(segment, /¥\s*(\d{2,5})/g)
    ].filter((candidate) => !isCtripDiscountPrice(candidate, segment));
    return pickLikelyTicketPrice(priceCandidates.map((candidate) => candidate.value));
}
function collectCtripPrices(segment, pattern) {
    return [...segment.matchAll(pattern)]
        .map((match) => ({
        index: match.index ?? 0,
        value: Number(match[1])
    }))
        .filter((candidate) => Number.isFinite(candidate.value) && candidate.value > 0);
}
function pickLastCtripPrice(candidates) {
    if (!candidates.length)
        return Number.NaN;
    return candidates[candidates.length - 1].value;
}
function isCtripDiscountPrice(candidate, segment) {
    const before = stripTags(segment.slice(Math.max(0, candidate.index - 40), candidate.index));
    return /(?:已减|立减|订立减|优惠|券|省|返现|红包|津贴|抵扣)\s*$/.test(before);
}
export function pickLikelyTicketPrice(candidates) {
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
export function parseTongcheng(html) {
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
export function parseFliggy(html) {
    const rows = [];
    const segments = sliceByToken(html, 'J_FlightItem');
    for (const segment of segments) {
        const flightNo = (segment.match(/\b([A-Z0-9]{2}\d{3,4})\b/) || [])[1] || '';
        const times = extractFliggyTimes(segment);
        const price = extractFliggyPrice(segment);
        const airline = extractFliggyAirline(segment, flightNo);
        const direct = !/(transferItem|预订中转航班|经停|中转|转机|中转组合)/.test(`${segment} ${stripTags(segment)}`);
        if (flightNo && times.length >= 2 && Number.isFinite(price)) {
            rows.push({
                platform: 'fliggy',
                platform_name: PLATFORM_LABEL.fliggy,
                airline: airline.replace(flightNo, '').trim(),
                flight_no: flightNo,
                departure_time: times[0],
                arrival_time: times[times.length - 1],
                price_tax_included: price,
                currency: 'CNY',
                direct
            });
        }
    }
    return dedupeFlights(rows);
}
function extractFliggyTimes(segment) {
    const ariaTimes = [...segment.matchAll(/aria-label="(?:起飞|到达)时间\s*(\d{2}:\d{2})"/g)]
        .map((match) => match[1]);
    if (ariaTimes.length >= 2)
        return dedupeConsecutiveTimes(ariaTimes);
    const visibleTimes = [...segment.matchAll(/\b([01]\d|2[0-3]):([0-5]\d)\b/g)]
        .map((match) => `${match[1]}:${match[2]}`);
    return dedupeConsecutiveTimes(visibleTimes);
}
function dedupeConsecutiveTimes(times) {
    return times.filter((time, index) => index === 0 || time !== times[index - 1]);
}
function extractFliggyPrice(segment) {
    const classPrice = Number((segment.match(/class="[^"]*\bJ_FlightListPrice\b[^"]*"[^>]*>\s*([0-9]{2,5}(?:\.\d+)?)/) ||
        segment.match(/aria-label="票价\s*([0-9]{2,5}(?:\.\d+)?)元/))?.[1]);
    if (Number.isFinite(classPrice) && classPrice > 0)
        return Math.round(classPrice);
    const text = stripTags(segment);
    const textPrice = Number((text.match(/¥\s*([0-9]{2,5}(?:\.\d+)?)/) || [])[1]);
    return Number.isFinite(textPrice) && textPrice > 0 ? Math.round(textPrice) : Number.NaN;
}
function extractFliggyAirline(segment, flightNo) {
    const visibleLine = (segment.match(/class="[^"]*\bJ_line\b[^"]*\bJ_TestFlight\b[^"]*"[^>]*>\s*([^<]+)/) || [])[1] ||
        (segment.match(/aria-label="航班号\s*([^"]+)"/) || [])[1] ||
        '';
    if (visibleLine)
        return visibleLine.replace(flightNo, '').trim();
    const text = stripTags(segment);
    const fallback = (text.match(/([\u4e00-\u9fffA-Za-z·\s]{1,20}?)([A-Z0-9]{2}\d{3,4})/) || [])[1] || '';
    return fallback.trim();
}
export function parseQunar(html) {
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
export function parseJdFromSnapshot(snapshotText) {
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
export function parseJdFromHtml(html) {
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
        const price = pickJdTicketPrice(segment, text);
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
function pickJdTicketPrice(segment, text) {
    const classPrice = Number((segment.match(/class="J_FlightListPrice">(\d+)</) || [])[1]);
    if (Number.isFinite(classPrice) && classPrice > 0)
        return classPrice;
    const prices = [...text.matchAll(/¥\s*([0-9]{2,5}(?:\.\d+)?)/g)]
        .map((item) => Number.parseFloat(item[1]))
        .filter((value) => Number.isFinite(value) && value > 0);
    if (!prices.length)
        return Number.NaN;
    // JD rows often show a crossed/display fare before the payable discounted fare.
    return prices[prices.length - 1];
}
export function collectJdFlights(snapshotText, html) {
    return dedupeFlights([
        ...parseJdFromSnapshot(snapshotText),
        ...parseSnapshotFlightRows(snapshotText, 'jd'),
        ...parseJdFromHtml(html)
    ]);
}
export function parseSnapshotFlightRows(snapshotText, platform) {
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
export function isCtripSkeletonOnly(resultWrapperHtml) {
    if (!resultWrapperHtml.trim())
        return false;
    const fakeCount = (resultWrapperHtml.match(/fake-flight-summary/g) || []).length;
    if (fakeCount < 2)
        return false;
    return !/class="[^"]*flight-item/i.test(resultWrapperHtml);
}
export function isLikelyJdEmptyList(snapshotText) {
    const hasBottomMarker = snapshotText.includes('已经到底了哦');
    const hasNoFlightMessage = snapshotText.includes('未获取到航班信息');
    const hasFlightNo = /\b[A-Z0-9]{2}\d{3,4}\b/.test(snapshotText);
    return (hasBottomMarker || hasNoFlightMessage) && !hasFlightNo;
}
//# sourceMappingURL=parsers.js.map