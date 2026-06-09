export type BrowserBackendName = 'agent-browser' | 'extension';
export interface BrowserBackendStatus {
    backend: BrowserBackendName;
    runtimeConnected: boolean;
    extensionConnected?: boolean;
    profile?: string;
    profilePath?: string;
    ephemeral?: boolean;
    locked?: boolean;
    paused?: boolean;
    currentAction?: string | null;
    attention?: unknown;
    userControl?: unknown;
    activeWebContentsId?: number | null;
    browserPid?: number | null;
    controlPort?: number;
    lastHeartbeatAt?: string | null;
    restartCount?: number;
    activeTab?: unknown;
    queue?: unknown;
    lastAction?: unknown;
    logs?: string;
    lastCrashReason?: string | null;
    userClosed?: boolean;
    tabs?: unknown[];
    note?: string;
}
export interface BrowserBackend {
    readonly name: BrowserBackendName;
    start(): Promise<void>;
    stop(): Promise<void> | void;
    execute(action: string, params: Record<string, unknown>, timeout: number): Promise<unknown>;
    getStatus(): Promise<BrowserBackendStatus> | BrowserBackendStatus;
}
export interface AgentBrowserBackendOptions {
    controlPort: number;
    profile: string;
    initialUrl?: string;
    ephemeral?: boolean;
    agentBrowserDir?: string;
    agentBrowserApp?: string;
    controlToken?: string;
}
export interface BrowserDaemonOptions {
    backend: BrowserBackendName;
    agent: AgentBrowserBackendOptions;
}
//# sourceMappingURL=types.d.ts.map