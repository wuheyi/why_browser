import type { BrowserBackend, BrowserBackendName, BrowserDaemonOptions } from './types.js';
export declare function normalizeBackendName(value: unknown): BrowserBackendName;
export declare function defaultDaemonOptions(): BrowserDaemonOptions;
export declare function createBackend(options: BrowserDaemonOptions): BrowserBackend;
export { AGENT_BROWSER_PORT } from './agentBrowser.js';
export { resolveAgentBrowserLaunchTarget } from './agentBrowser.js';
export { EXTENSION_PORT } from './extension.js';
export type { BrowserBackend, BrowserBackendName, BrowserDaemonOptions } from './types.js';
//# sourceMappingURL=index.d.ts.map