import http from 'http';
import crypto from 'crypto';
import net from 'net';
import { spawn, type ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { fileURLToPath } from 'url';
import type { AgentBrowserBackendOptions, BrowserBackend, BrowserBackendStatus } from './types.js';

export const AGENT_BROWSER_PORT = 19224;
const USER_CLOSED_REASON = 'Why Browser was closed by user';
const APP_BUNDLE_NAME = 'Why Browser.app';
const APP_EXECUTABLE_NAME = 'Why Browser';
const CONTROL_TOKEN_ERROR = 'Invalid Why Browser control token';

interface AgentResponse {
  success: boolean;
  data?: unknown;
  error?: string;
  statusCode?: number;
}

interface ResolveAgentBrowserLaunchTargetOptions {
  agentBrowserDir?: string;
  agentBrowserApp?: string;
  installedAppPaths?: string[];
  devDir?: string;
  platform?: NodeJS.Platform;
}

interface ResolveAgentControlTokenOptions {
  explicitToken?: string;
  profile?: string;
  controlPort?: number;
  ephemeral?: boolean;
  rootDir?: string;
}

export type AgentBrowserLaunchTarget =
  | {
      kind: 'installed-app';
      appPath: string;
      executable: string;
    }
  | {
      kind: 'dev-dir';
      appDir: string;
    };

export function isCleanAgentBrowserExit(code: number | null, signal: NodeJS.Signals | null): boolean {
  return code === 0 && signal === null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function safeTokenFilePart(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, '-');
}

function agentBrowserRoot(): string {
  return path.join(os.homedir(), '.browser-use-cli', 'agent-browser');
}

export function resolveAgentControlToken(options: ResolveAgentControlTokenOptions = {}): string {
  const explicitToken = options.explicitToken?.trim();
  if (explicitToken) return explicitToken;
  if (options.ephemeral === true) return crypto.randomBytes(18).toString('hex');

  const rootDir = options.rootDir || agentBrowserRoot();
  const tokenDir = path.join(rootDir, 'control-tokens');
  const profile = safeTokenFilePart(options.profile || 'agent-default');
  const port = Number.isFinite(options.controlPort) && Number(options.controlPort) > 0
    ? Number(options.controlPort)
    : AGENT_BROWSER_PORT;
  const tokenFile = path.join(tokenDir, `${profile}-${port}.token`);

  try {
    const existing = fs.readFileSync(tokenFile, 'utf8').trim();
    if (existing) return existing;
  } catch {
    // Missing or unreadable token files are replaced below.
  }

  const token = crypto.randomBytes(18).toString('hex');
  fs.mkdirSync(tokenDir, { recursive: true });
  fs.writeFileSync(tokenFile, `${token}\n`, { mode: 0o600 });
  try {
    fs.chmodSync(tokenFile, 0o600);
  } catch {
    // Best effort: the token still lives under the user's home directory.
  }
  return token;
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

function isControlTokenMismatch(response: AgentResponse): boolean {
  return response.statusCode === 401
    && typeof response.error === 'string'
    && response.error.includes(CONTROL_TOKEN_ERROR);
}

export function isControlPortBlockedResponse(response: AgentResponse): boolean {
  return !response.success && typeof response.statusCode === 'number';
}

function isConnectionRefused(response: AgentResponse): boolean {
  return response.error === 'ECONNREFUSED';
}

function isTransientConnectionError(response: AgentResponse): boolean {
  return ['ECONNREFUSED', 'ECONNRESET', 'socket hang up'].includes(String(response.error));
}

function isProcessAlive(child: ChildProcess | null): boolean {
  if (!child || !child.pid || child.killed) return false;
  if (child.exitCode !== null || child.signalCode !== null) return false;
  try {
    process.kill(child.pid, 0);
    return true;
  } catch {
    return false;
  }
}

function isControlPortOpen(port: number, timeout = 350): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (open: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(timeout);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, '127.0.0.1');
  });
}

function defaultAgentBrowserDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..', '..', '..', '..', '..', 'agent-browser');
}

function appExecutablePath(appPath: string): string {
  const resolved = path.resolve(appPath);
  if (resolved.endsWith('.app')) {
    return path.join(resolved, 'Contents', 'MacOS', APP_EXECUTABLE_NAME);
  }
  return resolved;
}

function fileExists(file: string): boolean {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

function devInstallError(appDir: string): string | null {
  if (!fs.existsSync(path.join(appDir, 'package.json'))) {
    return `Agent browser app not found at ${appDir}`;
  }
  if (!fs.existsSync(path.join(appDir, 'node_modules', '.bin', 'electron'))) {
    return `Agent browser dependencies are missing. Run: cd ${appDir} && npm install`;
  }
  return null;
}

function defaultInstalledAppPaths(platform: NodeJS.Platform = process.platform): string[] {
  if (platform !== 'darwin') return [];
  return [
    path.join('/Applications', APP_BUNDLE_NAME),
    path.join(os.homedir(), 'Applications', APP_BUNDLE_NAME)
  ];
}

export function resolveAgentBrowserLaunchTarget(
  options: ResolveAgentBrowserLaunchTargetOptions = {}
): AgentBrowserLaunchTarget {
  const explicitApp = options.agentBrowserApp || process.env.BROWSER_CLI_AGENT_BROWSER_APP;
  if (explicitApp) {
    const executable = appExecutablePath(explicitApp);
    if (!fileExists(executable)) {
      throw new Error(`Why Browser app executable not found at ${executable}`);
    }
    return { kind: 'installed-app', appPath: path.resolve(explicitApp), executable };
  }

  const explicitDir = options.agentBrowserDir || process.env.BROWSER_CLI_AGENT_BROWSER_DIR;
  if (explicitDir) {
    const appDir = path.resolve(explicitDir);
    const error = devInstallError(appDir);
    if (error) throw new Error(error);
    return { kind: 'dev-dir', appDir };
  }

  const installedAppPaths = options.installedAppPaths || defaultInstalledAppPaths(options.platform);
  for (const appPath of installedAppPaths) {
    const executable = appExecutablePath(appPath);
    if (fileExists(executable)) {
      return { kind: 'installed-app', appPath: path.resolve(appPath), executable };
    }
  }

  const appDir = options.devDir || defaultAgentBrowserDir();
  const error = devInstallError(appDir);
  if (!error) return { kind: 'dev-dir', appDir };

  const expectedApps = installedAppPaths.length > 0 ? installedAppPaths.join(' or ') : APP_BUNDLE_NAME;
  throw new Error(`Why Browser app not found. Install it to ${expectedApps}, or set BROWSER_CLI_AGENT_BROWSER_DIR for a development checkout. ${error}`);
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
    this.controlToken = resolveAgentControlToken({
      explicitToken: options.controlToken || process.env.BROWSER_CLI_AGENT_CONTROL_TOKEN,
      profile: options.profile,
      controlPort: options.controlPort,
      ephemeral: options.ephemeral
    });
  }

  async start(): Promise<void> {
    const existing = await this.request('/status', 'GET', undefined, 1200);
    if (existing.success) {
      this.startHeartbeat();
      return;
    }
    if (await this.blockIfControlPortIsOccupied(existing)) {
      return;
    }
    await this.launchBrowser('initial');
    this.startHeartbeat();
  }

  private async request(reqPath: string, method: string, body?: unknown, timeout = 30000): Promise<AgentResponse> {
    return requestJson(this.options.controlPort, reqPath, method, body, timeout, this.controlToken);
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

  private controlPortBlockedMessage(response?: AgentResponse): string {
    if (response && isControlTokenMismatch(response)) {
      return `Why Browser is already running on 127.0.0.1:${this.options.controlPort}, but this daemon does not have its control token. Reuse the existing daemon/token, or quit that Why Browser instance before starting another one.`;
    }
    return `Control port 127.0.0.1:${this.options.controlPort} is already in use. Refusing to start another Why Browser instance.`;
  }

  private async blockIfControlPortIsOccupied(response?: AgentResponse): Promise<boolean> {
    if (response?.success) return false;
    if (response && isConnectionRefused(response)) return false;
    const occupied = response && isControlPortBlockedResponse(response)
      ? true
      : await isControlPortOpen(this.options.controlPort);
    if (!occupied) return false;
    this.userClosed = false;
    this.lastCrashReason = this.controlPortBlockedMessage(response);
    return true;
  }

  private async waitForControlPortToClose(timeoutMs = 4000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (!await isControlPortOpen(this.options.controlPort, 200)) return true;
      await sleep(200);
    }
    return !await isControlPortOpen(this.options.controlPort, 200);
  }

  private async shutdownControlledBrowser(): Promise<boolean> {
    await this.request('/shutdown', 'POST', {}, 1500).catch(() => ({ success: false }));
    return this.waitForControlPortToClose();
  }

  private async launchBrowser(reason: 'initial' | 'heartbeat' | 'command' | 'restart'): Promise<void> {
    if (this.launching) return this.launching;

    this.launching = (async () => {
      const existing = await this.request('/status', 'GET', undefined, 1200);
      if (existing.success) {
        if (reason !== 'restart') {
          this.lastHeartbeatAt = new Date().toISOString();
          this.lastCrashReason = null;
          return;
        }
        if (!await this.shutdownControlledBrowser()) {
          await this.blockIfControlPortIsOccupied();
          return;
        }
      } else if (await this.blockIfControlPortIsOccupied(existing)) {
        return;
      } else if (reason !== 'restart' && isProcessAlive(this.child)) {
        this.lastCrashReason = 'Why Browser process is running, but the control API is not reachable yet.';
        return;
      }

      const launchTarget = resolveAgentBrowserLaunchTarget({
        agentBrowserDir: this.options.agentBrowserDir,
        agentBrowserApp: this.options.agentBrowserApp
      });

      this.userClosed = false;
      if (reason !== 'initial') this.restartCount += 1;
      await this.killChild();

      const appArgs = [
        '--control-port',
        String(this.options.controlPort),
        '--profile',
        this.options.profile,
        '--control-token',
        this.controlToken
      ];
      if (this.options.initialUrl) appArgs.push('--url', this.options.initialUrl);
      if (this.options.ephemeral === true) appArgs.push('--ephemeral');

      const log = this.openLogFd();
      const command = launchTarget.kind === 'installed-app' ? launchTarget.executable : 'npm';
      const args = launchTarget.kind === 'installed-app' ? appArgs : ['start', '--', ...appArgs];
      fs.writeSync(this.logFd ?? log, `[daemon] launch target=${launchTarget.kind === 'installed-app' ? launchTarget.appPath : launchTarget.appDir}\n`);
      const child = spawn(command, args, {
        cwd: launchTarget.kind === 'installed-app' ? path.dirname(launchTarget.executable) : launchTarget.appDir,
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
        if (await this.blockIfControlPortIsOccupied(status)) {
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

    if (await this.blockIfControlPortIsOccupied(response)) return;
    if (await this.waitForCleanUserExit()) return;
    if (isProcessAlive(this.child)) {
      this.lastCrashReason = response.error || 'Why Browser process is running, but heartbeat failed';
      return;
    }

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
      if (this.lastCrashReason?.includes('Refusing to start another Why Browser instance')
        || this.lastCrashReason?.includes('does not have its control token')) {
        return { success: false, error: this.lastCrashReason, restartCount: this.restartCount };
      }
      return { success: true, restarted: true, restartCount: this.restartCount };
    }

    if (this.userClosed) {
      await this.launchBrowser('command');
    }

    let response = await this.request('/command', 'POST', { action, params }, timeout);
    if (await this.blockIfControlPortIsOccupied(response)) {
      return { success: false, error: this.lastCrashReason || 'Why Browser is already running but is not controllable by this daemon' };
    }
    if (!response.success && isTransientConnectionError(response)) {
      if (isProcessAlive(this.child) && !await this.waitForCleanUserExit()) {
        return {
          success: false,
          error: response.error || 'Why Browser process is running, but the control API is not reachable yet'
        };
      }
      await this.launchBrowser('command');
      response = await this.request('/command', 'POST', { action, params }, timeout);
    }
    if (await this.blockIfControlPortIsOccupied(response)) {
      return { success: false, error: this.lastCrashReason || 'Why Browser is already running but is not controllable by this daemon' };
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
          : this.lastCrashReason || response.error || 'Agent browser is not reachable'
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
