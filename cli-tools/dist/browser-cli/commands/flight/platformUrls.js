import { hasOrderedTokens } from './utils.js';
export function assertJdRoute(meta, context) {
    const fromName = context.fromCityZh || context.fromCityName || context.fromIata;
    const toName = context.toCityZh || context.toCityName || context.toIata;
    if (hasOrderedTokens(meta.title, fromName, toName))
        return;
    throw new Error(`JD route mismatch: expected ${fromName}->${toName}, got title: ${meta.title}`);
}
export function buildPlatformUrl(platform, context) {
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
export function hostMatches(hostname, expectedRoot) {
    return hostname === expectedRoot || hostname.endsWith(`.${expectedRoot}`);
}
export function assertRouteAndDateFromMeta(platform, meta, context) {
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
//# sourceMappingURL=platformUrls.js.map