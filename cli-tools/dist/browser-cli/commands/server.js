/**
 * Server management commands
 */
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { BrowserDaemon } from '../server/daemon.js';
import { AGENT_BROWSER_PORT, normalizeBackendName, resolveAgentBrowserLaunchTarget } from '../server/backends/index.js';
import { getDaemonStatus } from '../websocket/client.js';
import { outputSuccess, outputError } from '../utils/output.js';
const PID_FILE = path.join(os.tmpdir(), 'browser-cli-daemon.pid');
export function getPid() {
    if (!fs.existsSync(PID_FILE)) {
        return null;
    }
    try {
        const pid = parseInt(fs.readFileSync(PID_FILE, 'utf-8').trim(), 10);
        process.kill(pid, 0);
        return pid;
    }
    catch {
        if (fs.existsSync(PID_FILE)) {
            fs.unlinkSync(PID_FILE);
        }
        return null;
    }
}
function daemonOptionsFromStartOptions(options) {
    const backend = normalizeBackendName(options.backend);
    const controlPort = typeof options.controlPort === 'number' && Number.isFinite(options.controlPort) && options.controlPort > 0
        ? options.controlPort
        : AGENT_BROWSER_PORT;
    return {
        backend,
        agent: {
            controlPort,
            profile: options.profile || 'agent-default',
            initialUrl: options.url,
            ephemeral: options.ephemeral === true,
            agentBrowserApp: process.env.BROWSER_CLI_AGENT_BROWSER_APP || undefined,
            agentBrowserDir: process.env.BROWSER_CLI_AGENT_BROWSER_DIR || undefined
        }
    };
}
function daemonEnv(options) {
    const resolved = daemonOptionsFromStartOptions(options);
    const env = {
        ...process.env,
        BROWSER_CLI_BACKEND: resolved.backend,
        BROWSER_CLI_AGENT_CONTROL_PORT: String(resolved.agent.controlPort),
        BROWSER_CLI_AGENT_PROFILE: resolved.agent.profile,
        BROWSER_CLI_AGENT_URL: resolved.agent.initialUrl || '',
        BROWSER_CLI_AGENT_EPHEMERAL: resolved.agent.ephemeral === true ? '1' : '0'
    };
    if (resolved.agent.controlToken) {
        env.BROWSER_CLI_AGENT_CONTROL_TOKEN = resolved.agent.controlToken;
    }
    else {
        delete env.BROWSER_CLI_AGENT_CONTROL_TOKEN;
    }
    return env;
}
function validateAgentBrowserInstall(options) {
    const resolved = daemonOptionsFromStartOptions(options);
    if (resolved.backend !== 'agent-browser')
        return null;
    try {
        resolveAgentBrowserLaunchTarget({
            agentBrowserApp: resolved.agent.agentBrowserApp,
            agentBrowserDir: resolved.agent.agentBrowserDir
        });
    }
    catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
    return null;
}
export async function startDaemon(options = {}) {
    const existingPid = getPid();
    if (existingPid) {
        return { ok: true, pid: existingPid, message: 'Daemon is already running' };
    }
    const validationError = validateAgentBrowserInstall(options);
    if (validationError) {
        return { ok: false, error: validationError };
    }
    if (options.foreground) {
        const daemon = new BrowserDaemon(daemonOptionsFromStartOptions(options));
        process.on('SIGTERM', async () => {
            await daemon.stop();
            process.exit(0);
        });
        process.on('SIGINT', async () => {
            await daemon.stop();
            process.exit(0);
        });
        try {
            await daemon.start();
            setInterval(() => { }, 1000);
            return { ok: true, pid: process.pid, message: 'Daemon started in foreground' };
        }
        catch (err) {
            return { ok: false, error: err instanceof Error ? err.message : String(err) };
        }
    }
    try {
        const daemonScript = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'server', 'daemon.js');
        const child = spawn('node', [daemonScript], {
            detached: true,
            stdio: 'ignore',
            env: daemonEnv(options)
        });
        child.unref();
        const deadline = Date.now() + 15000;
        while (Date.now() < deadline) {
            const pid = getPid();
            if (pid)
                return { ok: true, pid, message: 'Daemon started' };
            await new Promise(resolve => setTimeout(resolve, 300));
        }
        return { ok: false, error: 'Failed to start daemon' };
    }
    catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}
export function stopDaemon() {
    const pid = getPid();
    if (!pid) {
        return { ok: true, message: 'Daemon is not running' };
    }
    try {
        process.kill(pid, 'SIGTERM');
        if (fs.existsSync(PID_FILE)) {
            fs.unlinkSync(PID_FILE);
        }
        return { ok: true, pid, message: 'Daemon stopped' };
    }
    catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}
function addBackendOptions(command) {
    return command
        .option('--backend <backend>', 'Browser backend: agent-browser | extension', 'agent-browser')
        .option('--profile <name>', 'Agent browser profile name', 'agent-default')
        .option('--url <url>', 'Initial URL for agent-browser backend')
        .option('--ephemeral', 'Use a temporary agent-browser profile')
        .option('--control-port <port>', 'Agent browser control port', String(AGENT_BROWSER_PORT));
}
function parseStartOptions(options, foreground) {
    const controlPort = Number.parseInt(String(options.controlPort || AGENT_BROWSER_PORT), 10);
    return {
        backend: typeof options.backend === 'string' ? options.backend : 'agent-browser',
        foreground,
        profile: typeof options.profile === 'string' ? options.profile : 'agent-default',
        url: typeof options.url === 'string' && options.url.length > 0 ? options.url : undefined,
        ephemeral: options.ephemeral === true,
        controlPort: Number.isFinite(controlPort) && controlPort > 0 ? controlPort : AGENT_BROWSER_PORT
    };
}
export function registerServerCommands(program) {
    const server = program
        .command('server')
        .description('Manage browser-cli daemon server');
    addBackendOptions(server
        .command('start')
        .description('Start the daemon server in background')
        .option('-f, --foreground', 'Run in foreground (for debugging)')).action(async (options) => {
        const result = await startDaemon(parseStartOptions(options, options.foreground === true));
        if (result.ok)
            outputSuccess({ message: result.message, pid: result.pid });
        else
            outputError(result.error || 'Failed to start daemon');
    });
    server
        .command('stop')
        .description('Stop the daemon server')
        .action(() => {
        const result = stopDaemon();
        if (result.ok)
            outputSuccess({ message: result.message, pid: result.pid });
        else
            outputError(result.error || 'Failed to stop daemon');
    });
    server
        .command('status')
        .description('Check daemon server status')
        .action(async () => {
        const pid = getPid();
        if (!pid) {
            outputSuccess({
                running: false,
                backend: 'agent-browser',
                runtimeConnected: false,
                extensionConnected: false,
                message: 'Daemon is not running. Start with: browser-cli agent start'
            });
            return;
        }
        const response = await getDaemonStatus();
        if (response.success && response.data) {
            outputSuccess(response.data);
        }
        else {
            outputSuccess({
                running: true,
                pid,
                backend: 'unknown',
                runtimeConnected: false,
                extensionConnected: 'unknown',
                note: 'Could not get detailed status from daemon'
            });
        }
    });
    addBackendOptions(server
        .command('restart')
        .description('Restart the daemon server')).action(async (options) => {
        stopDaemon();
        await new Promise(resolve => setTimeout(resolve, 1000));
        const result = await startDaemon(parseStartOptions(options, false));
        if (result.ok)
            outputSuccess({ message: 'Daemon restarted', pid: result.pid });
        else
            outputError(result.error || 'Failed to restart daemon');
    });
}
//# sourceMappingURL=server.js.map