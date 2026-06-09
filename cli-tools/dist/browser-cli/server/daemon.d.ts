/**
 * Browser CLI Daemon Server
 *
 * CLI commands always talk to this daemon over HTTP. The daemon routes browser
 * actions to a selectable backend:
 * - agent-browser: standalone Electron Chromium shell, default for normal users
 * - extension: legacy Chrome extension relay
 */
import { EXTENSION_PORT, type BrowserDaemonOptions } from './backends/index.js';
declare const CLI_PORT = 19223;
declare const PID_FILE: string;
declare class BrowserDaemon {
    private httpServer;
    private backend;
    private options;
    constructor(options?: BrowserDaemonOptions);
    start(): Promise<void>;
    private startCliServer;
    stop(): Promise<void>;
    isRunning(): boolean;
    static getPid(): number | null;
    static stopByPid(): boolean;
    private isActionSuccess;
    private extractActionError;
}
export { BrowserDaemon, PID_FILE, CLI_PORT, EXTENSION_PORT };
//# sourceMappingURL=daemon.d.ts.map