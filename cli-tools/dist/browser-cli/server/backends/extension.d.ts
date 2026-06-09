import type { BrowserBackend, BrowserBackendStatus } from './types.js';
export declare const EXTENSION_PORT = 19222;
export declare class ExtensionBackend implements BrowserBackend {
    readonly name: "extension";
    private extensionWss;
    private extensionClient;
    private pendingRequests;
    start(): Promise<void>;
    execute(action: string, params: Record<string, unknown>, timeout: number): Promise<unknown>;
    getStatus(): BrowserBackendStatus;
    stop(): void;
    private failPendingRequests;
}
//# sourceMappingURL=extension.d.ts.map