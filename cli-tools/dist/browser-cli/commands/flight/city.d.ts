import type { CityCodeDataset, CityCodeRecord, NormalizedCityCodeRecord, RouteContext } from './types.js';
export declare const cityCodeData: CityCodeDataset;
export declare function normalizeCityRecord(input: CityCodeRecord): NormalizedCityCodeRecord;
export declare function lookupByIata(iata: string): NormalizedCityCodeRecord | undefined;
export declare function lookupByCity(input: string): NormalizedCityCodeRecord[];
export declare function buildRouteContext(fromIata: string, toIata: string, date: string): RouteContext;
export declare function formatCityRecord(record: NormalizedCityCodeRecord): Record<string, unknown>;
//# sourceMappingURL=city.d.ts.map