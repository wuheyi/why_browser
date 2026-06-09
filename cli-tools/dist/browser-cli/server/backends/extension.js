import { randomUUID } from 'crypto';
import { WebSocket, WebSocketServer } from 'ws';
export const EXTENSION_PORT = 19222;
export class ExtensionBackend {
    name = 'extension';
    extensionWss = null;
    extensionClient = null;
    pendingRequests = new Map();
    async start() {
        await new Promise((resolve, reject) => {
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
                    catch {
                        // Ignore malformed extension messages.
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
    async execute(action, params, timeout) {
        if (!this.extensionClient || this.extensionClient.readyState !== WebSocket.OPEN) {
            throw new Error('Chrome Extension not connected. Please ensure the extension is loaded and refresh a page.');
        }
        return new Promise((resolve, reject) => {
            const msgId = randomUUID();
            const message = { id: msgId, action, params };
            const timer = setTimeout(() => {
                this.pendingRequests.delete(msgId);
                reject(new Error(`Request timeout after ${timeout}ms (action=${action})`));
            }, timeout);
            this.pendingRequests.set(msgId, { resolve, reject, timer, action });
            this.extensionClient.send(JSON.stringify(message));
        });
    }
    getStatus() {
        return {
            backend: this.name,
            runtimeConnected: this.extensionClient !== null,
            extensionConnected: this.extensionClient !== null
        };
    }
    stop() {
        this.failPendingRequests('Daemon stopped');
        if (this.extensionWss) {
            this.extensionWss.close();
            this.extensionWss = null;
        }
        this.extensionClient = null;
    }
    failPendingRequests(reason) {
        for (const [msgId, pending] of this.pendingRequests.entries()) {
            clearTimeout(pending.timer);
            pending.reject(new Error(`${reason} (action=${pending.action}, id=${msgId})`));
        }
        this.pendingRequests.clear();
    }
}
//# sourceMappingURL=extension.js.map