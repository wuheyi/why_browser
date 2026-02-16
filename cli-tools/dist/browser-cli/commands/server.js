/**
 * Server management commands
 */
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { getDaemonStatus } from '../websocket/client.js';
import { outputSuccess, outputError } from '../utils/output.js';
const PID_FILE = path.join(os.tmpdir(), 'browser-cli-daemon.pid');
function getPid() {
    if (!fs.existsSync(PID_FILE)) {
        return null;
    }
    try {
        const pid = parseInt(fs.readFileSync(PID_FILE, 'utf-8').trim());
        // Check if process is running
        process.kill(pid, 0);
        return pid;
    }
    catch {
        // Process not running, clean up stale PID file
        if (fs.existsSync(PID_FILE)) {
            fs.unlinkSync(PID_FILE);
        }
        return null;
    }
}
export function registerServerCommands(program) {
    const server = program
        .command('server')
        .description('Manage browser-cli daemon server');
    // server start
    server
        .command('start')
        .description('Start the daemon server in background')
        .option('-f, --foreground', 'Run in foreground (for debugging)')
        .action(async (options) => {
        const existingPid = getPid();
        if (existingPid) {
            outputSuccess({ message: 'Daemon is already running', pid: existingPid });
            return;
        }
        if (options.foreground) {
            // Run in foreground - import and run daemon directly
            const { BrowserDaemon } = await import('../server/daemon.js');
            const daemon = new BrowserDaemon();
            process.on('SIGTERM', () => {
                daemon.stop();
                process.exit(0);
            });
            process.on('SIGINT', () => {
                daemon.stop();
                process.exit(0);
            });
            try {
                await daemon.start();
                // Keep process running
                setInterval(() => { }, 1000);
            }
            catch (err) {
                outputError(err instanceof Error ? err.message : String(err));
            }
        }
        else {
            // Run in background
            try {
                // Find the daemon script path
                const daemonScript = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'server', 'daemon.js');
                // Spawn detached process
                const child = spawn('node', [daemonScript], {
                    detached: true,
                    stdio: 'ignore',
                    env: { ...process.env }
                });
                child.unref();
                // Wait a bit for daemon to start
                await new Promise(resolve => setTimeout(resolve, 2000));
                const pid = getPid();
                if (pid) {
                    outputSuccess({ message: 'Daemon started', pid });
                }
                else {
                    outputError('Failed to start daemon');
                }
            }
            catch (err) {
                outputError(err instanceof Error ? err.message : String(err));
            }
        }
    });
    // server stop
    server
        .command('stop')
        .description('Stop the daemon server')
        .action(() => {
        const pid = getPid();
        if (!pid) {
            outputSuccess({ message: 'Daemon is not running' });
            return;
        }
        try {
            process.kill(pid, 'SIGTERM');
            // Clean up PID file
            if (fs.existsSync(PID_FILE)) {
                fs.unlinkSync(PID_FILE);
            }
            outputSuccess({ message: 'Daemon stopped', pid });
        }
        catch (err) {
            outputError(err instanceof Error ? err.message : String(err));
        }
    });
    // server status
    server
        .command('status')
        .description('Check daemon server status')
        .action(async () => {
        const pid = getPid();
        if (!pid) {
            outputSuccess({
                running: false,
                message: 'Daemon is not running. Start with: browser-cli server start'
            });
            return;
        }
        // Try to get detailed status from daemon
        const response = await getDaemonStatus();
        if (response.success && response.data) {
            outputSuccess(response.data);
        }
        else {
            outputSuccess({
                running: true,
                pid,
                extensionConnected: 'unknown',
                note: 'Could not get detailed status from daemon'
            });
        }
    });
    // server restart
    server
        .command('restart')
        .description('Restart the daemon server')
        .action(async () => {
        const pid = getPid();
        if (pid) {
            try {
                process.kill(pid, 'SIGTERM');
                if (fs.existsSync(PID_FILE)) {
                    fs.unlinkSync(PID_FILE);
                }
            }
            catch {
                // Ignore errors
            }
            // Wait for process to stop
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
        // Start new daemon
        try {
            const daemonScript = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'server', 'daemon.js');
            const child = spawn('node', [daemonScript], {
                detached: true,
                stdio: 'ignore',
                env: { ...process.env }
            });
            child.unref();
            await new Promise(resolve => setTimeout(resolve, 2000));
            const newPid = getPid();
            if (newPid) {
                outputSuccess({ message: 'Daemon restarted', pid: newPid });
            }
            else {
                outputError('Failed to restart daemon');
            }
        }
        catch (err) {
            outputError(err instanceof Error ? err.message : String(err));
        }
    });
}
//# sourceMappingURL=server.js.map