import type { ScreenshotCaptureData, SnapshotOptions } from './types.js';
export declare function runBrowserAction(action: string, params?: Record<string, unknown>): Promise<Record<string, unknown>>;
export declare function normalizeRef(ref: string): string;
export declare function refOrSelector(target: string): Record<string, string>;
export declare function navigate(url: string): Promise<void>;
export declare function navigateFresh(url: string): Promise<void>;
export declare function waitMs(ms: number): Promise<void>;
export declare function scrollDown(amount: number): Promise<void>;
export declare function scrollIntoView(target: string): Promise<void>;
export declare function pressKey(key: string): Promise<void>;
export declare function getUrl(): Promise<string>;
export declare function getTitle(): Promise<string>;
export declare function getCount(selector: string): Promise<number>;
export declare function isVisible(target: string): Promise<boolean>;
export declare function getHtml(selector: string, outer?: boolean): Promise<string>;
export declare function getText(selector: string): Promise<string>;
export declare function click(target: string, options?: {
    inputMode?: 'mouse' | 'touch';
    trusted?: boolean;
}): Promise<void>;
export declare function touchClick(target: string): Promise<void>;
export declare function syntheticClick(target: string, inputMode?: 'mouse' | 'touch'): Promise<void>;
export declare function fill(target: string, text: string): Promise<void>;
export declare function snapshot(options?: SnapshotOptions): Promise<string>;
export declare function takeScreenshotData(fullPage?: boolean, scale?: number): Promise<ScreenshotCaptureData>;
export declare function decodeScreenshotDataUrl(dataUrl: string): Buffer;
export declare function safePathToken(value: string): string;
export declare function getPageMeta(): Promise<{
    url: string;
    title: string;
}>;
//# sourceMappingURL=browserActions.d.ts.map