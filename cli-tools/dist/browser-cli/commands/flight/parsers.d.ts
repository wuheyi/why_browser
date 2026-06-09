import type { FlightResult, PlatformKey } from './types.js';
export declare function parseCtrip(html: string): FlightResult[];
export declare function extractCtripTicketPrice(segment: string): number;
export declare function pickLikelyTicketPrice(candidates: number[]): number;
export declare function parseTongcheng(html: string): FlightResult[];
export declare function parseFliggy(html: string): FlightResult[];
export declare function parseQunar(html: string): FlightResult[];
export declare function parseJdFromSnapshot(snapshotText: string): FlightResult[];
export declare function parseJdFromHtml(html: string): FlightResult[];
export declare function collectJdFlights(snapshotText: string, html: string): FlightResult[];
export declare function parseSnapshotFlightRows(snapshotText: string, platform: PlatformKey): FlightResult[];
export declare function isCtripSkeletonOnly(resultWrapperHtml: string): boolean;
export declare function isLikelyJdEmptyList(snapshotText: string): boolean;
//# sourceMappingURL=parsers.d.ts.map