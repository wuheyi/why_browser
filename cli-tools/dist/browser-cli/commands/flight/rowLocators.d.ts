import type { FlightLocateResult, PlatformKey } from './types.js';
export declare function findFliggyRowSelectorByFlight(html: string, flightNo: string): string | null;
export declare function findNthRowIndexByFlight(html: string, flightNo: string, segmentToken: string): number | null;
export declare function uniqueSelectors(selectors: string[]): string[];
export declare function findCtripRowSelectorsByFlight(html: string, flightNo: string): string[];
export declare function findPlatformRowSelectorsByFlight(platform: PlatformKey, html: string, flightNo: string): string[];
export declare function locateFlightFromSnapshot(platform: PlatformKey, flightNo: string, maxScrolls: number, scrollStep: number): Promise<FlightLocateResult>;
//# sourceMappingURL=rowLocators.d.ts.map