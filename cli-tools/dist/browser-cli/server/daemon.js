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
import { WebSocketServer, WebSocket } from 'ws';
import { createServer } from 'http';
import { randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
const EXTENSION_PORT = 19222;
const CLI_PORT = 19223;
const PID_FILE = path.join(os.tmpdir(), 'browser-cli-daemon.pid');
const DEFAULT_TIMEOUT = 30000;
class BrowserDaemon {
    extensionWss = null;
    httpServer = null;
    extensionClient = null;
    pendingRequests = new Map();
    async start() {
        // Check if already running
        if (this.isRunning()) {
            console.log('Daemon is already running');
            return;
        }
        // Start Extension WebSocket server
        await this.startExtensionServer();
        // Start CLI HTTP server
        await this.startCliServer();
        // Write PID file
        fs.writeFileSync(PID_FILE, process.pid.toString());
        console.log(`Browser CLI Daemon started`);
        console.log(`  Extension WebSocket: ws://127.0.0.1:${EXTENSION_PORT}`);
        console.log(`  CLI HTTP: http://127.0.0.1:${CLI_PORT}`);
        console.log(`  PID: ${process.pid}`);
    }
    async startExtensionServer() {
        return new Promise((resolve, reject) => {
            this.extensionWss = new WebSocketServer({ port: EXTENSION_PORT, host: '127.0.0.1' });
            this.extensionWss.on('listening', () => {
                console.log(`Extension WebSocket server listening on port ${EXTENSION_PORT}`);
                resolve();
            });
            this.extensionWss.on('error', (err) => {
                if (err.code === 'EADDRINUSE') {
                    reject(new Error(`Port ${EXTENSION_PORT} is already in use`));
                }
                else {
                    reject(err);
                }
            });
            this.extensionWss.on('connection', (ws) => {
                console.log('Chrome Extension connected');
                this.extensionClient = ws;
                ws.on('message', (data) => {
                    try {
                        const response = JSON.parse(data.toString());
                        const msgId = response.id;
                        if (msgId && this.pendingRequests.has(msgId)) {
                            const pending = this.pendingRequests.get(msgId);
                            clearTimeout(pending.timer);
                            this.pendingRequests.delete(msgId);
                            pending.resolve(response.result || response);
                        }
                    }
                    catch (err) {
                        // Ignore parse errors
                    }
                });
                ws.on('close', () => {
                    console.log('Chrome Extension disconnected');
                    this.extensionClient = null;
                    this.failPendingRequests('Chrome Extension disconnected');
                });
                ws.on('error', () => {
                    this.extensionClient = null;
                    this.failPendingRequests('Chrome Extension WebSocket error');
                });
            });
        });
    }
    async startCliServer() {
        return new Promise((resolve, reject) => {
            this.httpServer = createServer(async (req, res) => {
                // CORS headers
                res.setHeader('Access-Control-Allow-Origin', '*');
                res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
                res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
                res.setHeader('Content-Type', 'application/json');
                if (req.method === 'OPTIONS') {
                    res.writeHead(200);
                    res.end();
                    return;
                }
                if (req.method === 'GET' && req.url === '/status') {
                    res.writeHead(200);
                    res.end(JSON.stringify({
                        success: true,
                        data: {
                            running: true,
                            extensionConnected: this.extensionClient !== null,
                            pid: process.pid
                        }
                    }));
                    return;
                }
                if (req.method !== 'POST' || req.url !== '/command') {
                    res.writeHead(404);
                    res.end(JSON.stringify({ success: false, error: 'Not found' }));
                    return;
                }
                // Read request body
                let body = '';
                req.on('data', (chunk) => { body += chunk; });
                req.on('end', async () => {
                    try {
                        const { action, params, timeout } = JSON.parse(body);
                        const result = await this.sendCommand(action, params || {}, timeout || DEFAULT_TIMEOUT);
                        if (this.isActionSuccess(result)) {
                            res.writeHead(200);
                            res.end(JSON.stringify({ success: true, data: result }));
                        }
                        else {
                            res.writeHead(200);
                            res.end(JSON.stringify({
                                success: false,
                                error: this.extractActionError(result),
                                data: result
                            }));
                        }
                    }
                    catch (err) {
                        res.writeHead(500);
                        res.end(JSON.stringify({
                            success: false,
                            error: err instanceof Error ? err.message : String(err)
                        }));
                    }
                });
            });
            this.httpServer.on('error', (err) => {
                if (err.code === 'EADDRINUSE') {
                    reject(new Error(`Port ${CLI_PORT} is already in use`));
                }
                else {
                    reject(err);
                }
            });
            this.httpServer.listen(CLI_PORT, '127.0.0.1', () => {
                console.log(`CLI HTTP server listening on port ${CLI_PORT}`);
                resolve();
            });
        });
    }
    async sendCommand(action, params, timeout) {
        if (!this.extensionClient || this.extensionClient.readyState !== WebSocket.OPEN) {
            throw new Error('Chrome Extension not connected. Please ensure the extension is loaded and refresh a page.');
        }
        return new Promise((resolve, reject) => {
            const msgId = randomUUID();
            const message = {
                id: msgId,
                action,
                params
            };
            const timer = setTimeout(() => {
                this.pendingRequests.delete(msgId);
                reject(new Error(`Request timeout after ${timeout}ms (action=${action})`));
            }, timeout);
            this.pendingRequests.set(msgId, { resolve, reject, timer, action });
            this.extensionClient.send(JSON.stringify(message));
        });
    }
    stop() {
        this.failPendingRequests('Daemon stopped');
        if (this.extensionWss) {
            this.extensionWss.close();
            this.extensionWss = null;
        }
        if (this.httpServer) {
            this.httpServer.close();
            this.httpServer = null;
        }
        if (fs.existsSync(PID_FILE)) {
            fs.unlinkSync(PID_FILE);
        }
        console.log('Daemon stopped');
    }
    isRunning() {
        if (!fs.existsSync(PID_FILE)) {
            return false;
        }
        try {
            const pid = parseInt(fs.readFileSync(PID_FILE, 'utf-8').trim());
            // Check if process is running
            process.kill(pid, 0);
            return true;
        }
        catch {
            // Process not running, clean up stale PID file
            fs.unlinkSync(PID_FILE);
            return false;
        }
    }
    static getPid() {
        if (!fs.existsSync(PID_FILE)) {
            return null;
        }
        try {
            return parseInt(fs.readFileSync(PID_FILE, 'utf-8').trim());
        }
        catch {
            return null;
        }
    }
    static stopByPid() {
        const pid = BrowserDaemon.getPid();
        if (pid === null) {
            return false;
        }
        try {
            process.kill(pid, 'SIGTERM');
            // Wait a bit and clean up PID file
            setTimeout(() => {
                if (fs.existsSync(PID_FILE)) {
                    fs.unlinkSync(PID_FILE);
                }
            }, 1000);
            return true;
        }
        catch {
            // Process might already be dead
            if (fs.existsSync(PID_FILE)) {
                fs.unlinkSync(PID_FILE);
            }
            return false;
        }
    }
    failPendingRequests(reason) {
        for (const [msgId, pending] of this.pendingRequests.entries()) {
            clearTimeout(pending.timer);
            pending.reject(new Error(`${reason} (action=${pending.action}, id=${msgId})`));
        }
        this.pendingRequests.clear();
    }
    isActionSuccess(result) {
        if (result && typeof result === 'object' && 'success' in result) {
            const success = result.success;
            return success !== false;
        }
        return true;
    }
    extractActionError(result) {
        if (result && typeof result === 'object' && 'error' in result) {
            const error = result.error;
            if (typeof error === 'string' && error.trim().length > 0) {
                return error;
            }
        }
        return 'Command execution failed in browser extension';
    }
}
// Export for use in CLI
export { BrowserDaemon, PID_FILE, CLI_PORT, EXTENSION_PORT };
// Run as standalone daemon if executed directly
if (process.argv[1]?.endsWith('daemon.js') || process.argv[1]?.endsWith('daemon.ts')) {
    const daemon = new BrowserDaemon();
    process.on('SIGTERM', () => {
        daemon.stop();
        process.exit(0);
    });
    process.on('SIGINT', () => {
        daemon.stop();
        process.exit(0);
    });
    daemon.start().catch((err) => {
        console.error('Failed to start daemon:', err.message);
        process.exit(1);
    });
}
//# sourceMappingURL=daemon.js.map