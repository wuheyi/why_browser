import type { FlightRefMatch, FlightResult, PlatformKey, RouteContext } from './types.js';
export declare function safeString(value: unknown): string;
export declare function normalizeAlias(input: string): string;
export declare function normalizeComparableText(input: string): string;
export declare function normalizeFlightToken(input: string): string;
export declare function isValidFlightNo(value: string): boolean;
export declare function extractRefFromSnapshotLine(line: string): string | null;
export declare function findFlightRefInSnapshot(snapshotText: string, flightNo: string): FlightRefMatch | null;
export declare function hasOrderedTokens(source: string, left: string, right: string): boolean;
export declare function assertJdRoute(meta: {
    title: string;
}, context: RouteContext): void;
export declare function isPlatformKey(input: string): input is PlatformKey;
export declare function isValidIata(value: string): boolean;
export declare function isValidDate(value: string): boolean;
export declare function toDateKey(value: string): number | null;
export declare function todayDateKey(): number;
export declare function isPastDate(value: string): boolean;
export declare function todayIsoDate(): string;
export declare function isValidTime(value: string): boolean;
export declare function toMinutes(value: string): number;
export declare function inWindow(time: string, start: string, end: string): boolean;
export declare function stripTags(html: string): string;
export declare function sliceByToken(input: string, token: string): string[];
export declare function dedupeFlights(rows: FlightResult[]): FlightResult[];
export declare function selectPlatforms(value: string): PlatformKey[];
export declare function safePathToken(value: string): string;
//# sourceMappingURL=utils.d.ts.map