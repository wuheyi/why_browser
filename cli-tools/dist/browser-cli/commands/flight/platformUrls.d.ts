import type { PlatformKey, RouteContext } from './types.js';
export declare function assertJdRoute(meta: {
    title: string;
}, context: RouteContext): void;
export declare function buildPlatformUrl(platform: PlatformKey, context: RouteContext): {
    url: string;
    warnings: string[];
};
export declare function hostMatches(hostname: string, expectedRoot: string): boolean;
export declare function assertRouteAndDateFromMeta(platform: Exclude<PlatformKey, 'jd'>, meta: {
    url: string;
    title: string;
}, context: RouteContext): void;
//# sourceMappingURL=platformUrls.d.ts.map