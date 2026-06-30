import type { AgentBrowserBackendOptions, BrowserBackend, BrowserBackendStatus } from './types.js';
export declare const AGENT_BROWSER_PORT = 19224;
interface AgentResponse {
    success: boolean;
    data?: unknown;
    error?: string;
    statusCode?: number;
}
interface ResolveAgentBrowserLaunchTargetOptions {
    agentBrowserDir?: string;
    agentBrowserApp?: string;
    installedAppPaths?: string[];
    devDir?: string;
    platform?: NodeJS.Platform;
}
interface ResolveAgentControlTokenOptions {
    explicitToken?: string;
    profile?: string;
    controlPort?: number;
    ephemeral?: boolean;
    rootDir?: string;
}
export type AgentBrowserLaunchTarget = {
    kind: 'installed-app';
    appPath: string;
    executable: string;
} | {
    kind: 'dev-dir';
    appDir: string;
};
export declare function isCleanAgentBrowserExit(code: number | null, signal: NodeJS.Signals | null): boolean;
export declare function resolveAgentControlToken(options?: ResolveAgentControlTokenOptions): string;
export declare function isControlPortBlockedResponse(response: AgentResponse): boolean;
export declare function resolveAgentBrowserLaunchTarget(options?: ResolveAgentBrowserLaunchTargetOptions): AgentBrowserLaunchTarget;
export declare class AgentBrowserBackend implements BrowserBackend {
    readonly name: "agent-browser";
    private readonly options;
    private readonly controlToken;
    private child;
    private heartbeat;
    private stopping;
    private launching;
    private lastHeartbeatAt;
    private lastCrashReason;
    private userClosed;
    private restartCount;
    private logFd;
    constructor(options: AgentBrowserBackendOptions);
    start(): Promise<void>;
    private request;
    private openLogFd;
    private controlPortBlockedMessage;
    private blockIfControlPortIsOccupied;
    private waitForControlPortToClose;
    private shutdownControlledBrowser;
    private launchBrowser;
    private markUserClosed;
    private waitForCleanUserExit;
    private checkHeartbeat;
    private startHeartbeat;
    private killChild;
    execute(action: string, params: Record<string, unknown>, timeout: number): Promise<unknown>;
    getStatus(): Promise<BrowserBackendStatus>;
    stop(): Promise<void>;
}
export {};
//# sourceMappingURL=agentBrowser.d.ts.map