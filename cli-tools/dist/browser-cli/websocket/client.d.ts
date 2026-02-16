/**
 * WebSocket client for communicating with Browser CLI Daemon
 *
 * Architecture:
 * - Daemon runs WebSocket server on 19222 for Extension
 * - Daemon runs HTTP server on 19223 for CLI commands
 * - This client connects to the HTTP server to send commands
 */
export interface BrowserResponse {
    success: boolean;
    data?: unknown;
    error?: string;
}
export declare function setClientConfig(port?: number, timeout?: number): void;
export declare function executeCommand(action: string, params?: Record<string, unknown>): Promise<BrowserResponse>;
export declare function getDaemonStatus(): Promise<BrowserResponse>;
//# sourceMappingURL=client.d.ts.map