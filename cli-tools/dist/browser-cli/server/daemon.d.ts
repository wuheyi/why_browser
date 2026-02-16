/**
 * Browser CLI Daemon Server
 *
 * Architecture:
 * - WebSocket Server on port 19222: Chrome Extension connects here
 * - HTTP Server on port 19223: CLI commands connect here
 *
 * This allows the Extension to maintain a persistent connection
 * while CLI commands can be executed quickly without reconnection delay.
 */
declare const EXTENSION_PORT = 19222;
declare const CLI_PORT = 19223;
declare const PID_FILE: string;
declare class BrowserDaemon {
    private extensionWss;
    private httpServer;
    private extensionClient;
    private pendingRequests;
    start(): Promise<void>;
    private startExtensionServer;
    private startCliServer;
    private sendCommand;
    stop(): void;
    isRunning(): boolean;
    static getPid(): number | null;
    static stopByPid(): boolean;
    private failPendingRequests;
    private isActionSuccess;
    private extractActionError;
}
export { BrowserDaemon, PID_FILE, CLI_PORT, EXTENSION_PORT };
//# sourceMappingURL=daemon.d.ts.map