/**
 * Browser CLI Daemon Server
 *
 * CLI commands always talk to this daemon over HTTP. The daemon routes browser
 * actions to a selectable backend:
 * - agent-browser: standalone Electron Chromium shell, default for normal users
 * - extension: legacy Chrome extension relay
 */
import { createServer } from 'http';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createBackend, defaultDaemonOptions, EXTENSION_PORT } from './backends/index.js';
import { executeActionSequence } from './sequence.js';
const CLI_PORT = 19223;
const PID_FILE = path.join(os.tmpdir(), 'browser-cli-daemon.pid');
const DEFAULT_TIMEOUT = 30000;
class BrowserDaemon {
    httpServer = null;
    backend;
    options;
    constructor(options = defaultDaemonOptions()) {
        this.options = options;
        this.backend = createBackend(options);
    }
    async start() {
        if (this.isRunning()) {
            console.log('Daemon is already running');
            return;
        }
        await this.backend.start();
        await this.startCliServer();
        fs.writeFileSync(PID_FILE, process.pid.toString());
        console.log('Browser CLI Daemon started');
        console.log(`  Backend: ${this.backend.name}`);
        if (this.backend.name === 'extension') {
            console.log(`  Extension WebSocket: ws://127.0.0.1:${EXTENSION_PORT}`);
        }
        console.log(`  CLI HTTP: http://127.0.0.1:${CLI_PORT}`);
        console.log(`  PID: ${process.pid}`);
    }
    async startCliServer() {
        return new Promise((resolve, reject) => {
            this.httpServer = createServer(async (req, res) => {
                res.setHeader('Access-Control-Allow-Origin', '*');
                res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
                res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
                res.setHeader('Content-Type', 'application/json');
                if (req.method === 'OPTIONS') {
                    res.writeHead(200);
                    res.end(JSON.stringify({ success: true }));
                    return;
                }
                if (req.method === 'GET' && req.url === '/status') {
                    try {
                        const backendStatus = await this.backend.getStatus();
                        res.writeHead(200);
                        res.end(JSON.stringify({
                            success: true,
                            data: {
                                running: true,
                                pid: process.pid,
                                ...backendStatus
                            }
                        }));
                    }
                    catch (err) {
                        res.writeHead(200);
                        res.end(JSON.stringify({
                            success: true,
                            data: {
                                running: true,
                                pid: process.pid,
                                backend: this.backend.name,
                                runtimeConnected: false,
                                extensionConnected: false,
                                note: err instanceof Error ? err.message : String(err)
                            }
                        }));
                    }
                    return;
                }
                if (req.method !== 'POST' || req.url !== '/command') {
                    res.writeHead(404);
                    res.end(JSON.stringify({ success: false, error: 'Not found' }));
                    return;
                }
                let body = '';
                req.on('data', (chunk) => { body += chunk; });
                req.on('end', async () => {
                    try {
                        const { action, params, timeout } = JSON.parse(body);
                        const commandTimeout = timeout || DEFAULT_TIMEOUT;
                        const result = action === 'sequence'
                            ? await executeActionSequence(params || {}, (stepAction, stepParams, stepTimeout) => this.backend.execute(stepAction, stepParams, stepTimeout), commandTimeout)
                            : await this.backend.execute(action, params || {}, commandTimeout);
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
    async stop() {
        await this.backend.stop();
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
            const pid = parseInt(fs.readFileSync(PID_FILE, 'utf-8').trim(), 10);
            process.kill(pid, 0);
            return true;
        }
        catch {
            fs.unlinkSync(PID_FILE);
            return false;
        }
    }
    static getPid() {
        if (!fs.existsSync(PID_FILE)) {
            return null;
        }
        try {
            return parseInt(fs.readFileSync(PID_FILE, 'utf-8').trim(), 10);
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
            setTimeout(() => {
                if (fs.existsSync(PID_FILE)) {
                    fs.unlinkSync(PID_FILE);
                }
            }, 1000);
            return true;
        }
        catch {
            if (fs.existsSync(PID_FILE)) {
                fs.unlinkSync(PID_FILE);
            }
            return false;
        }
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
        return 'Command execution failed in browser backend';
    }
}
export { BrowserDaemon, PID_FILE, CLI_PORT, EXTENSION_PORT };
if (process.argv[1]?.endsWith('daemon.js') || process.argv[1]?.endsWith('daemon.ts')) {
    const daemon = new BrowserDaemon();
    process.on('SIGTERM', async () => {
        await daemon.stop();
        process.exit(0);
    });
    process.on('SIGINT', async () => {
        await daemon.stop();
        process.exit(0);
    });
    daemon.start().catch((err) => {
        console.error('Failed to start daemon:', err.message);
        process.exit(1);
    });
}
//# sourceMappingURL=daemon.js.map