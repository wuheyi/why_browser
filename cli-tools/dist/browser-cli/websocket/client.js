/**
 * WebSocket client for communicating with Browser CLI Daemon
 *
 * Architecture:
 * - Daemon runs WebSocket server on 19222 for Extension
 * - Daemon runs HTTP server on 19223 for CLI commands
 * - This client connects to the HTTP server to send commands
 */
import http from 'http';
const CLI_PORT = 19223;
const DEFAULT_TIMEOUT = 30000;
let clientTimeout = DEFAULT_TIMEOUT;
export function setClientConfig(port, timeout) {
    // Port is fixed to CLI_PORT (19223), ignore port parameter
    if (timeout !== undefined)
        clientTimeout = timeout;
}
async function httpRequest(path, method, body) {
    return new Promise((resolve) => {
        const postData = body ? JSON.stringify(body) : '';
        const options = {
            hostname: '127.0.0.1',
            port: CLI_PORT,
            path,
            method,
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(postData)
            },
            timeout: clientTimeout
        };
        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', (chunk) => { data += chunk; });
            res.on('end', () => {
                try {
                    const result = JSON.parse(data);
                    resolve(result);
                }
                catch {
                    resolve({ success: false, error: 'Invalid response from daemon' });
                }
            });
        });
        req.on('error', (err) => {
            if (err.code === 'ECONNREFUSED') {
                resolve({
                    success: false,
                    error: 'Daemon not running. Start it with: browser-cli server start'
                });
            }
            else {
                resolve({ success: false, error: err.message });
            }
        });
        req.on('timeout', () => {
            req.destroy();
            resolve({ success: false, error: `Request timeout after ${clientTimeout}ms` });
        });
        if (postData) {
            req.write(postData);
        }
        req.end();
    });
}
export async function executeCommand(action, params) {
    return httpRequest('/command', 'POST', {
        action,
        params: params || {},
        timeout: clientTimeout
    });
}
export async function getDaemonStatus() {
    return httpRequest('/status', 'GET');
}
//# sourceMappingURL=client.js.map