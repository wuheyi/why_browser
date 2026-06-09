const http = require('node:http');

function jsonResponse(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Agent-Browser-Token'
  });
  res.end(body);
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 4 * 1024 * 1024) {
        reject(new Error('Request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!body.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(error);
      }
    });
  });
}

class ControlServer {
  constructor({ config, getStatus, executeCommand, shutdown, cancel, restartTab, traceRecorder }) {
    this.config = config;
    this.getStatus = getStatus;
    this.executeCommand = executeCommand;
    this.shutdown = shutdown;
    this.cancel = cancel;
    this.restartTab = restartTab;
    this.traceRecorder = traceRecorder;
    this.server = null;
  }

  assertToken(req) {
    if (!this.config.controlToken) return;
    const token = req.headers['x-agent-browser-token'];
    if (token !== this.config.controlToken) {
      const error = new Error('Invalid Why Browser control token');
      error.statusCode = 401;
      throw error;
    }
  }

  start() {
    this.server = http.createServer(async (req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Agent-Browser-Token');
      if (req.method === 'OPTIONS') {
        jsonResponse(res, 200, { success: true });
        return;
      }

      try {
        this.assertToken(req);
        if (req.method === 'GET' && req.url === '/health') {
          jsonResponse(res, 200, { success: true, data: { ok: true, at: new Date().toISOString() } });
          return;
        }
        if (req.method === 'GET' && req.url === '/status') {
          jsonResponse(res, 200, { success: true, data: this.getStatus() });
          return;
        }
        if (req.method === 'POST' && req.url === '/command') {
          const body = await parseBody(req);
          const result = await this.executeCommand(body.action, body.params || {});
          jsonResponse(res, 200, result?.success === false
            ? { success: false, error: result.error || 'Command failed', data: result }
            : { success: true, data: result });
          return;
        }
        if (req.method === 'POST' && req.url === '/cancel') {
          jsonResponse(res, 200, { success: true, data: this.cancel() });
          return;
        }
        if (req.method === 'POST' && req.url === '/restart-tab') {
          jsonResponse(res, 200, { success: true, data: this.restartTab() });
          return;
        }
        if (req.method === 'POST' && req.url === '/shutdown') {
          jsonResponse(res, 200, { success: true });
          this.shutdown();
          return;
        }
        jsonResponse(res, 404, { success: false, error: 'Not found' });
      } catch (error) {
        jsonResponse(res, error.statusCode || 500, {
          success: false,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    });

    this.server.on('error', (error) => {
      console.error('Why Browser control server error:', error instanceof Error ? error.message : String(error));
    });
    this.server.listen(this.config.controlPort, '127.0.0.1');
  }

  stop() {
    if (!this.server) return;
    this.server.close();
    this.server = null;
  }
}

module.exports = { ControlServer };
