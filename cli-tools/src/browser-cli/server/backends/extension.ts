import { randomUUID } from 'crypto';
import { WebSocket, WebSocketServer } from 'ws';
import type { BrowserBackend, BrowserBackendStatus } from './types.js';

export const EXTENSION_PORT = 19222;

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
  action: string;
}

export class ExtensionBackend implements BrowserBackend {
  readonly name = 'extension' as const;
  private extensionWss: WebSocketServer | null = null;
  private extensionClient: WebSocket | null = null;
  private pendingRequests: Map<string, PendingRequest> = new Map();

  async start(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.extensionWss = new WebSocketServer({ port: EXTENSION_PORT, host: '127.0.0.1' });

      this.extensionWss.on('listening', () => {
        console.log(`Extension WebSocket server listening on port ${EXTENSION_PORT}`);
        resolve();
      });

      this.extensionWss.on('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE') {
          reject(new Error(`Port ${EXTENSION_PORT} is already in use`));
        } else {
          reject(err);
        }
      });

      this.extensionWss.on('connection', (ws: WebSocket) => {
        console.log('Chrome Extension connected');
        this.extensionClient = ws;

        ws.on('message', (data: Buffer) => {
          try {
            const response = JSON.parse(data.toString());
            const msgId = response.id;

            if (msgId && this.pendingRequests.has(msgId)) {
              const pending = this.pendingRequests.get(msgId)!;
              clearTimeout(pending.timer);
              this.pendingRequests.delete(msgId);
              pending.resolve(response.result || response);
            }
          } catch {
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

  async execute(action: string, params: Record<string, unknown>, timeout: number): Promise<unknown> {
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
      this.extensionClient!.send(JSON.stringify(message));
    });
  }

  getStatus(): BrowserBackendStatus {
    return {
      backend: this.name,
      runtimeConnected: this.extensionClient !== null,
      extensionConnected: this.extensionClient !== null
    };
  }

  stop(): void {
    this.failPendingRequests('Daemon stopped');
    if (this.extensionWss) {
      this.extensionWss.close();
      this.extensionWss = null;
    }
    this.extensionClient = null;
  }

  private failPendingRequests(reason: string): void {
    for (const [msgId, pending] of this.pendingRequests.entries()) {
      clearTimeout(pending.timer);
      pending.reject(new Error(`${reason} (action=${pending.action}, id=${msgId})`));
    }
    this.pendingRequests.clear();
  }
}
