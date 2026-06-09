import http from 'http';
import crypto from 'crypto';
import { spawn, type ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { fileURLToPath } from 'url';
import type { AgentBrowserBackendOptions, BrowserBackend, BrowserBackendStatus } from './types.js';

export const AGENT_BROWSER_PORT = 19224;
const USER_CLOSED_REASON = 'Why Browser was closed by user';

interface AgentResponse {
  success: boolean;
  data?: unknown;
  error?: string;
  statusCode?: number;
}

export function isCleanAgentBrowserExit(code: number | null, signal: NodeJS.Signals | null): boolean {
  return code === 0 && signal === null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function requestJson(
  port: number,
  reqPath: string,
  method: string,
  body?: unknown,
  timeout = 30000,
  controlToken?: string
): Promise<AgentResponse> {
  return new Promise((resolve) => {
    const postData = body ? JSON.stringify(body) : '';
    const headers: Record<string, string | number> = {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(postData)
    };
    if (controlToken) headers['X-Agent-Browser-Token'] = controlToken;

    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: reqPath,
      method,
      headers,
      timeout
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          resolve({ ...(JSON.parse(data) as AgentResponse), statusCode: res.statusCode });
        } catch {
          resolve({ success: false, error: 'Invalid response from Why Browser', statusCode: res.statusCode });
        }
      });
    });

    req.on('error', (err: NodeJS.ErrnoException) => {
      resolve({ success: false, error: err.code || err.message });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve({ success: false, error: `Agent browser request timeout after ${timeout}ms` });
    });
    if (postData) req.write(postData);
    req.end();
  });
}

function defaultAgentBrowserDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..', '..', '..', '..', '..', 'agent-browser');
}

function agentBrowserRoot(): string {
  return path.join(os.homedir(), '.browser-use-cli', 'agent-browser');
}

function agentBrowserLogFile(): string {
  return path.join(agentBrowserRoot(), 'logs', 'agent-browser.log');
}

export class AgentBrowserBackend implements BrowserBackend {
  readonly name = 'agent-browser' as const;
  private readonly options: AgentBrowserBackendOptions;
  private readonly controlToken: string;
  private child: ChildProcess | null = null;
  private heartbeat: NodeJS.Timeout | null = null;
  private stopping = false;
  private launching: Promise<void> | null = null;
  private lastHeartbeatAt: string | null = null;
  private lastCrashReason: string | null = null;
  private userClosed = false;
  private restartCount = 0;
  private logFd: number | null = null;

  constructor(options: AgentBrowserBackendOptions) {
    this.options = options;
    this.controlToken = options.controlToken || process.env.BROWSER_CLI_AGENT_CONTROL_TOKEN || crypto.randomBytes(18).toString('hex');
  }

  async start(): Promise<void> {
    const existing = await this.request('/status', 'GET', undefined, 1200);
    if (existing.success) {
      this.startHeartbeat();
      return;
    }
    await this.launchBrowser('initial');
    this.startHeartbeat();
  }

  private async request(reqPath: string, method: string, body?: unknown, timeout = 30000): Promise<AgentResponse> {
    return requestJson(this.options.controlPort, reqPath, method, body, timeout, this.controlToken);
  }

  private validateInstall(appDir: string): void {
    if (!fs.existsSync(path.join(appDir, 'package.json'))) {
      throw new Error(`Agent browser app not found at ${appDir}`);
    }
    if (!fs.existsSync(path.join(appDir, 'node_modules', '.bin', 'electron'))) {
      throw new Error(`Agent browser dependencies are missing. Run: cd ${appDir} && npm install`);
    }
  }

  private openLogFd(): number {
    const file = agentBrowserLogFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (this.logFd === null) {
      this.logFd = fs.openSync(file, 'a');
    }
    fs.writeSync(this.logFd, `\n[daemon] ${new Date().toISOString()} starting agent-browser profile=${this.options.profile} port=${this.options.controlPort}\n`);
    return this.logFd;
  }

  private async launchBrowser(reason: 'initial' | 'heartbeat' | 'command' | 'restart'): Promise<void> {
    if (this.launching) return this.launching;

    this.launching = (async () => {
      const appDir = this.options.agentBrowserDir || process.env.BROWSER_CLI_AGENT_BROWSER_DIR || defaultAgentBrowserDir();
      this.validateInstall(appDir);

      this.userClosed = false;
      if (reason !== 'initial') this.restartCount += 1;
      await this.killChild();

      const args = [
        'start',
        '--',
        '--control-port',
        String(this.options.controlPort),
        '--profile',
        this.options.profile,
        '--control-token',
        this.controlToken
      ];
      if (this.options.initialUrl) args.push('--url', this.options.initialUrl);
      if (this.options.ephemeral === true) args.push('--ephemeral');

      const log = this.openLogFd();
      const child = spawn('npm', args, {
        cwd: appDir,
        detached: true,
        stdio: ['ignore', log, log],
        env: {
          ...process.env,
          BROWSER_CLI_AGENT_CONTROL_TOKEN: this.controlToken,
          ELECTRON_DISABLE_SECURITY_WARNINGS: 'true'
        }
      });
      this.child = child;
      child.unref();
      child.on('exit', (code, signal) => {
        if (this.child !== child) return;
        this.child = null;
        if (this.stopping) return;
        if (isCleanAgentBrowserExit(code, signal)) {
          this.markUserClosed();
          return;
        }
        this.lastCrashReason = `Why Browser exited code=${code ?? 'null'} signal=${signal ?? 'null'}`;
      });

      const deadline = Date.now() + 18000;
      while (Date.now() < deadline) {
        const status = await this.request('/status', 'GET', undefined, 1200);
        if (status.success) {
          this.lastHeartbeatAt = new Date().toISOString();
          this.lastCrashReason = null;
          return;
        }
        await sleep(300);
      }

      throw new Error('Agent browser did not become ready within 18s');
    })();

    try {
      await this.launching;
    } finally {
      this.launching = null;
    }
  }

  private markUserClosed(): void {
    this.userClosed = true;
    this.lastCrashReason = USER_CLOSED_REASON;
  }

  private async waitForCleanUserExit(timeoutMs = 900): Promise<boolean> {
    if (this.userClosed) return true;
    const child = this.child;
    if (!child) return false;
    if (isCleanAgentBrowserExit(child.exitCode, child.signalCode)) {
      this.markUserClosed();
      return true;
    }
    if (child.exitCode !== null || child.signalCode !== null) return false;

    return new Promise((resolve) => {
      let settled = false;
      let timer: NodeJS.Timeout;

      const finish = (closed: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        child.off('exit', onExit);
        resolve(closed);
      };
      const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
        if (isCleanAgentBrowserExit(code, signal)) {
          this.markUserClosed();
          finish(true);
          return;
        }
        finish(false);
      };

      child.once('exit', onExit);
      timer = setTimeout(() => {
        if (this.userClosed || isCleanAgentBrowserExit(child.exitCode, child.signalCode)) {
          this.markUserClosed();
          finish(true);
          return;
        }
        finish(false);
      }, timeoutMs);
      timer.unref();
    });
  }

  private async checkHeartbeat(): Promise<void> {
    if (this.stopping || this.userClosed) return;
    const response = await this.request('/health', 'GET', undefined, 1200);
    if (response.success) {
      this.lastHeartbeatAt = new Date().toISOString();
      this.lastCrashReason = null;
      return;
    }

    if (await this.waitForCleanUserExit()) return;

    this.lastCrashReason = response.error || 'Why Browser heartbeat failed';
    await this.launchBrowser('heartbeat');
  }

  private startHeartbeat(): void {
    if (this.heartbeat) return;
    this.heartbeat = setInterval(() => {
      this.checkHeartbeat().catch((error) => {
        this.lastCrashReason = error instanceof Error ? error.message : String(error);
      });
    }, 2500);
    this.heartbeat.unref();
  }

  private async killChild(): Promise<void> {
    if (!this.child || this.child.killed || !this.child.pid) return;
    try {
      process.kill(-this.child.pid, 'SIGTERM');
    } catch {
      try {
        this.child.kill('SIGTERM');
      } catch {
        // ignore child process cleanup failures
      }
    }
    await sleep(500);
  }

  async execute(action: string, params: Record<string, unknown>, timeout: number): Promise<unknown> {
    if (action === 'agentRestart') {
      await this.launchBrowser('restart');
      return { success: true, restarted: true, restartCount: this.restartCount };
    }

    if (this.userClosed) {
      await this.launchBrowser('command');
    }

    let response = await this.request('/command', 'POST', { action, params }, timeout);
    if (!response.success && ['ECONNREFUSED', 'ECONNRESET', 'socket hang up'].includes(String(response.error))) {
      await this.launchBrowser('command');
      response = await this.request('/command', 'POST', { action, params }, timeout);
    }
    if (response.success) return response.data;
    return {
      success: false,
      error: response.error || 'Agent browser command failed',
      data: response.data
    };
  }

  async getStatus(): Promise<BrowserBackendStatus> {
    const response = await this.request('/status', 'GET', undefined, 1200);
    if (!response.success) {
      return {
        backend: this.name,
        runtimeConnected: false,
        extensionConnected: false,
        profile: this.options.profile,
        ephemeral: this.options.ephemeral === true,
        browserPid: this.userClosed ? null : (this.child?.pid || null),
        controlPort: this.options.controlPort,
        lastHeartbeatAt: this.lastHeartbeatAt,
        restartCount: this.restartCount,
        logs: agentBrowserLogFile(),
        userClosed: this.userClosed,
        lastCrashReason: this.lastCrashReason,
        note: this.userClosed
          ? 'Why Browser is closed. Run a browser command or browser-cli agent restart to reopen it.'
          : response.error || 'Agent browser is not reachable'
      };
    }

    const data = typeof response.data === 'object' && response.data !== null
      ? response.data as Record<string, unknown>
      : {};
    const queue = typeof data.queue === 'object' && data.queue !== null ? data.queue : undefined;
    const activeTab = typeof data.activeTab === 'object' && data.activeTab !== null ? data.activeTab : undefined;

    return {
      backend: this.name,
      runtimeConnected: data.runtimeConnected === true,
      extensionConnected: false,
      profile: typeof data.profile === 'string' ? data.profile : this.options.profile,
      profilePath: typeof data.profilePath === 'string' ? data.profilePath : undefined,
      ephemeral: data.ephemeral === true,
      locked: data.locked === true,
      paused: data.paused === true,
      currentAction: typeof data.currentAction === 'string' ? data.currentAction : null,
      attention: data.attention,
      userControl: data.userControl,
      activeWebContentsId: typeof data.activeWebContentsId === 'number' ? data.activeWebContentsId : null,
      browserPid: typeof data.browserPid === 'number' ? data.browserPid : (this.child?.pid || null),
      controlPort: this.options.controlPort,
      lastHeartbeatAt: this.lastHeartbeatAt,
      restartCount: this.restartCount,
      userClosed: false,
      activeTab,
      queue,
      lastAction: data.lastAction,
      logs: agentBrowserLogFile(),
      lastCrashReason: this.lastCrashReason,
      tabs: Array.isArray(data.tabs) ? data.tabs : []
    };
  }

  async stop(): Promise<void> {
    this.stopping = true;
    if (this.heartbeat) {
      clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
    await this.request('/shutdown', 'POST', {}, 1500).catch(() => ({ success: false }));
    await this.killChild();
    this.child = null;
    if (this.logFd !== null) {
      try {
        fs.closeSync(this.logFd);
      } catch {
        // ignore log cleanup failures
      }
      this.logFd = null;
    }
  }
}
