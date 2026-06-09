export type PlatformKey = 'qunar' | 'jd' | 'ctrip' | 'tongcheng' | 'fliggy';
export declare const PLATFORM_LABEL: Record<PlatformKey, string>;
export declare const ALL_PLATFORMS: PlatformKey[];
export declare const METRO_PREFERRED_CODES: Set<string>;
export declare const FLIGHT_SNAPSHOT_SELECTORS: Record<PlatformKey, string[]>;
export interface CityCodeRecord {
    iata?: string;
    city_zh?: string;
    city_en?: string;
    airport_en?: string;
    aliases?: string[];
}
export interface CityCodeDataset {
    version?: string;
    source?: string;
    scope?: string;
    total_records?: number;
    records?: CityCodeRecord[];
}
export interface NormalizedCityCodeRecord {
    iata: string;
    cityZh: string;
    cityEn: string;
    airportEn: string;
    aliases: string[];
}
export interface FlightResult {
    platform: PlatformKey;
    platform_name: string;
    airline: string;
    flight_no: string;
    departure_time: string;
    arrival_time: string;
    price_tax_included: number;
    currency: 'CNY';
    direct: boolean;
}
export interface AttemptLog {
    attempt: number;
    ok: boolean;
    method?: string;
    url?: string;
    title?: string;
    flights?: number;
    error?: string;
}
export interface AttemptResult {
    method: string;
    url: string;
    title: string;
    flights: FlightResult[];
}
export interface FetchOutcome {
    ok: boolean;
    flights: FlightResult[];
    logs: AttemptLog[];
    error?: string;
    last_url?: string;
    last_title?: string;
}
export interface RouteContext {
    fromIata: string;
    toIata: string;
    date: string;
    fromCityZh: string;
    toCityZh: string;
    fromCityName: string;
    toCityName: string;
}
export interface PlatformStatus {
    platform: PlatformKey;
    platform_name: string;
    success: boolean;
    attempts: number;
    parsed_flights: number;
    qualified_flights: number;
    last_url?: string;
    last_title?: string;
    error?: string;
    attempt_logs: AttemptLog[];
}
export interface PlatformEvidence {
    platform: PlatformKey;
    platform_name: string;
    result_url: string;
    final_url?: string;
    final_title?: string;
    screenshot_path?: string;
    screenshot_error?: string;
}
export interface SnapshotOptions {
    interactive?: boolean;
    compact?: boolean;
    depth?: number;
    selector?: string;
    maxRefs?: number;
    maxChars?: number;
    cursor?: boolean;
    fullPage?: boolean;
}
export interface ScreenshotCaptureData {
    dataUrl: string;
    method?: string;
    warning?: string;
    scale?: number;
    requestedScale?: number;
    devicePixelRatio?: number;
}
export interface FlightRefMatch {
    ref: string;
    line: string;
    line_index: number;
    anchor_line_index: number;
    distance: number;
}
export interface FlightLocateResult {
    ref?: string;
    selector?: string;
    strategy: string;
    attempts: number;
    snapshot_selector?: string;
    anchor_line?: string;
    matched_line?: string;
}
//# sourceMappingURL=types.d.ts.map