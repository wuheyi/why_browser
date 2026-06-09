import type { AttemptResult, FetchOutcome, FlightResult, PlatformKey, PlatformStatus, RouteContext } from './types.js';
export declare function filterFlights(rows: FlightResult[], start: string, end: string, directOnly: boolean, top: number): FlightResult[];
export declare function attemptWithRetries(attempts: Array<() => Promise<AttemptResult>>): Promise<FetchOutcome>;
export declare function fetchCtrip(context: RouteContext): Promise<FetchOutcome>;
export declare function fetchTongcheng(context: RouteContext): Promise<FetchOutcome>;
export declare function fetchFliggy(context: RouteContext): Promise<FetchOutcome>;
export declare function fetchQunar(context: RouteContext): Promise<FetchOutcome>;
export declare function fetchJd(context: RouteContext): Promise<FetchOutcome>;
export declare function fetchPlatform(platform: PlatformKey, context: RouteContext): Promise<FetchOutcome>;
export declare function toPlatformStatus(platform: PlatformKey, outcome: FetchOutcome, qualifiedFlights: number): PlatformStatus;
export declare function prepareResultPageForShot(platform: PlatformKey, context: RouteContext): Promise<string[]>;
//# sourceMappingURL=fetchers.d.ts.map