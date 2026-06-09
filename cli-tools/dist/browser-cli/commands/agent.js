/**
 * Agent browser convenience commands
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { AGENT_BROWSER_PORT } from '../server/backends/index.js';
import { executeCommand, getDaemonStatus } from '../websocket/client.js';
import { outputSuccess, outputError } from '../utils/output.js';
import { startDaemon, stopDaemon } from './server.js';
function agentRoot() {
    return path.join(os.homedir(), '.browser-use-cli', 'agent-browser');
}
function profileRoot() {
    return path.join(agentRoot(), 'profiles');
}
function logsFile() {
    return path.join(agentRoot(), 'logs', 'agent-browser.log');
}
function readTail(file, lines) {
    if (!fs.existsSync(file))
        return '';
    const content = fs.readFileSync(file, 'utf8');
    return content.split(/\r?\n/).slice(-Math.max(1, lines)).join('\n');
}
function objectData(value) {
    return value && typeof value === 'object' ? value : {};
}
function compactTakeoverStatus(data) {
    const status = objectData(data);
    const userControl = objectData(status.userControl);
    const attention = status.attention && typeof status.attention === 'object'
        ? status.attention
        : null;
    const active = userControl.active === true;
    const paused = status.paused === true;
    const runtimeConnected = status.runtimeConnected === true;
    return {
        backend: status.backend,
        runtimeConnected,
        readyForAi: runtimeConnected && !active && !paused && !attention,
        paused,
        locked: status.locked === true,
        active,
        attention,
        userControl,
        activeTab: status.activeTab || null,
        queue: status.queue || null,
        lastAction: status.lastAction || null
    };
}
function normalizeNotifyType(value) {
    const type = String(value || 'user_action_required').trim();
    if (['user_action_required', 'user_takeover'].includes(type))
        return type;
    throw new Error('Invalid notify type. Use user_action_required or user_takeover.');
}
export function registerAgentCommands(program) {
    const agent = program
        .command('agent')
        .description('Manage Why Browser');
    agent
        .command('start')
        .description('Start daemon and Why Browser')
        .option('--profile <name>', 'Agent browser profile name', 'agent-default')
        .option('--url <url>', 'Initial URL to open')
        .option('--ephemeral', 'Use a temporary profile')
        .option('--control-port <port>', 'Agent browser control port', String(AGENT_BROWSER_PORT))
        .option('-f, --foreground', 'Run daemon in foreground')
        .action(async (options) => {
        const controlPort = Number.parseInt(options.controlPort || String(AGENT_BROWSER_PORT), 10);
        const result = await startDaemon({
            backend: 'agent-browser',
            foreground: options.foreground === true,
            profile: options.profile || 'agent-default',
            url: options.url,
            ephemeral: options.ephemeral === true,
            controlPort: Number.isFinite(controlPort) && controlPort > 0 ? controlPort : AGENT_BROWSER_PORT
        });
        if (result.ok) {
            outputSuccess({
                message: result.message,
                pid: result.pid,
                backend: result.message === 'Daemon is already running' ? undefined : 'agent-browser'
            });
        }
        else
            outputError(result.error || 'Failed to start Why Browser');
    });
    agent
        .command('stop')
        .description('Stop daemon and Why Browser')
        .action(() => {
        const result = stopDaemon();
        if (result.ok)
            outputSuccess({ message: result.message, pid: result.pid });
        else
            outputError(result.error || 'Failed to stop Why Browser');
    });
    agent
        .command('restart')
        .description('Restart Why Browser runtime')
        .action(async () => {
        const response = await executeCommand('agentRestart');
        if (response.success)
            outputSuccess(response.data);
        else
            outputError(response.error || 'Failed to restart Why Browser');
    });
    agent
        .command('status')
        .description('Show Why Browser status')
        .action(async () => {
        const response = await getDaemonStatus();
        if (response.success)
            outputSuccess(response.data);
        else
            outputError(response.error || 'Agent browser is not running');
    });
    agent
        .command('takeover-status')
        .description('Show user takeover state for external agents and skills')
        .action(async () => {
        const response = await getDaemonStatus();
        if (response.success)
            outputSuccess(compactTakeoverStatus(response.data));
        else
            outputError(response.error || 'Why Browser is not running');
    });
    agent
        .command('pause')
        .description('Pause Why Browser command execution')
        .action(async () => {
        const response = await executeCommand('agentPause');
        if (response.success)
            outputSuccess(response.data);
        else
            outputError(response.error || 'Failed to pause Why Browser');
    });
    agent
        .command('resume')
        .description('Resume Why Browser command execution')
        .action(async () => {
        const response = await executeCommand('agentResume');
        if (response.success)
            outputSuccess(response.data);
        else
            outputError(response.error || 'Failed to resume Why Browser');
    });
    agent
        .command('takeover')
        .description('Pause AI control and hand the current page to the user')
        .option('--title <title>', 'Message title shown in Why Browser')
        .option('--message <message>', 'Message body shown in Why Browser')
        .action(async (options) => {
        const response = await executeCommand('agentTakeover', {
            source: 'cli',
            title: options.title,
            message: options.message
        });
        if (response.success)
            outputSuccess(response.data);
        else
            outputError(response.error || 'Failed to hand control to the user');
    });
    agent
        .command('notify')
        .description('Notify Why Browser that the external agent needs user action')
        .option('--type <type>', 'user_action_required | user_takeover', 'user_action_required')
        .option('--title <title>', 'Message title shown in Why Browser')
        .option('--message <message>', 'Message body shown in Why Browser')
        .option('--detail <detail>', 'Evidence or extra detail for the agent')
        .option('--platform <platform>', 'Website or platform name')
        .option('--url <url>', 'Related page URL')
        .option('--level <level>', 'warning | danger', 'warning')
        .option('--short-label <label>', 'Short status text')
        .option('--attention-only', 'Pause and show the reminder without handing page control to the user')
        .action(async (options) => {
        try {
            const type = normalizeNotifyType(options.type);
            const payload = {
                source: 'external-agent',
                type,
                title: options.title,
                message: options.message,
                detail: options.detail,
                platform: options.platform,
                url: options.url,
                level: options.level === 'danger' ? 'danger' : 'warning',
                shortLabel: options.shortLabel
            };
            const action = options.attentionOnly === true ? 'agentAttention' : 'agentTakeover';
            const response = await executeCommand(action, payload);
            if (response.success)
                outputSuccess(response.data);
            else
                outputError(response.error || 'Failed to notify Why Browser');
        }
        catch (error) {
            outputError(error instanceof Error ? error.message : String(error));
        }
    });
    agent
        .command('handoff')
        .description('Return control from the user to AI')
        .action(async () => {
        const response = await executeCommand('agentHandoff', { source: 'cli' });
        if (response.success)
            outputSuccess(response.data);
        else
            outputError(response.error || 'Failed to return control to AI');
    });
    agent
        .command('logs')
        .description('Show recent Why Browser logs')
        .option('-n, --lines <n>', 'Number of lines to show', '120')
        .action((options) => {
        const lines = Number.parseInt(String(options.lines || '120'), 10);
        const file = logsFile();
        outputSuccess({
            file,
            tail: readTail(file, Number.isFinite(lines) ? lines : 120)
        });
    });
    agent
        .command('profiles')
        .description('List local Why Browser profiles')
        .action(() => {
        const root = profileRoot();
        const profiles = fs.existsSync(root)
            ? fs.readdirSync(root, { withFileTypes: true })
                .filter((entry) => entry.isDirectory())
                .map((entry) => {
                const dir = path.join(root, entry.name);
                const stat = fs.statSync(dir);
                return {
                    name: entry.name,
                    path: dir,
                    updatedAt: stat.mtime.toISOString()
                };
            })
                .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
            : [];
        outputSuccess({ root, profiles });
    });
    agent
        .command('clean')
        .description('Delete a Why Browser profile')
        .requiredOption('--profile <name>', 'Profile name to delete')
        .action(async (options) => {
        const name = String(options.profile || '').replace(/[^a-zA-Z0-9._-]/g, '-');
        if (!name || name === 'agent-default') {
            outputError('Refusing to clean the default or empty profile. Use a named profile.');
            return;
        }
        const status = await getDaemonStatus();
        const data = status.success && status.data && typeof status.data === 'object'
            ? status.data
            : {};
        if (data.runtimeConnected === true && data.profile === name) {
            outputError(`Profile "${name}" is currently active. Stop Why Browser before cleaning it.`);
            return;
        }
        const dir = path.join(profileRoot(), name);
        if (!fs.existsSync(dir)) {
            outputSuccess({ message: 'Profile does not exist', profile: name, path: dir });
            return;
        }
        fs.rmSync(dir, { recursive: true, force: true });
        outputSuccess({ message: 'Profile cleaned', profile: name, path: dir });
    });
}
//# sourceMappingURL=agent.js.map