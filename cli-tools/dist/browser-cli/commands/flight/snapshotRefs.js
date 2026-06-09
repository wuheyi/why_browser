import { normalizeComparableText } from './utils.js';
import { parseIsoDateParts } from './jdDate.js';
export function findRefFromSnapshot(snapshotText, predicate) {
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
export function findRefByGenericText(snapshotText, matcher) {
    return findRefFromSnapshot(snapshotText, (line) => {
        const matched = line.match(/- generic "([^"]+)" \[ref=@e\d+\]/);
        if (!matched)
            return false;
        return matcher(matched[1], line);
    });
}
export function parseSnapshotGenericEntries(snapshotText) {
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
export function isLikelyCityName(text) {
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
export function pickJdHomeCityFieldRefs(snapshotText) {
    const cityEntries = [];
    for (const line of snapshotText.split('\n')) {
        if (line.includes('月') ||
            line.includes('返程日期') ||
            line.includes('经济舱') ||
            line.includes('公务/头等舱') ||
            line.includes('飞机票查询')) {
            break;
        }
        const matched = line.match(/- generic "([^"]+)" \[ref=@(e\d+)\]/);
        if (!matched)
            continue;
        const entry = {
            ref: matched[2],
            text: matched[1].trim(),
            line
        };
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
export function pickSnapshotTextboxRef(snapshotText) {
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
export function pickCityResultRef(snapshotText, cityName) {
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
export function pickJdDateRef(date, snapshotText) {
    const parts = parseIsoDateParts(date);
    if (!parts)
        return null;
    const { month, day } = parts;
    const targetMonth = String(month).padStart(2, '0');
    const targetDay = String(day).padStart(2, '0');
    let fallbackRef = null;
    let sameMonthFallbackRef = null;
    let visibleMonth = null;
    const lines = snapshotText.split('\n');
    for (const line of lines) {
        const monthHeading = line.match(/(?:^|\s)(\d{1,2})月(?!\d)/);
        if (monthHeading) {
            visibleMonth = Number.parseInt(monthHeading[1], 10);
        }
        const matched = line.match(/- (?:generic|button|link) "([^"]+)" \[ref=@(e\d+)\]/);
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
        if (dayTokens.includes(day) && visibleMonth === month && !sameMonthFallbackRef) {
            sameMonthFallbackRef = matched[2];
        }
        if (dayTokens.includes(day) && !fallbackRef) {
            fallbackRef = matched[2];
        }
    }
    return sameMonthFallbackRef || fallbackRef;
}
//# sourceMappingURL=snapshotRefs.js.map