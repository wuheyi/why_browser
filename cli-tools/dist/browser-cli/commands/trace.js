/**
 * Why Browser trace commands
 */
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { outputSuccess, outputError } from '../utils/output.js';
function tracesDir() {
    return path.join(os.homedir(), '.browser-use-cli', 'agent-browser', 'traces');
}
function listTraces() {
    const dir = tracesDir();
    if (!fs.existsSync(dir))
        return [];
    return fs.readdirSync(dir)
        .filter((name) => name.endsWith('.jsonl'))
        .map((name) => {
        const file = path.join(dir, name);
        const stat = fs.statSync(file);
        return {
            id: name.replace(/\.jsonl$/, ''),
            file,
            bytes: stat.size,
            updatedAt: stat.mtime.toISOString()
        };
    })
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
function resolveTrace(idOrLatest) {
    const traces = listTraces();
    if (!idOrLatest || idOrLatest === 'latest')
        return traces[0]?.file || null;
    const exact = traces.find((trace) => trace.id === idOrLatest || path.basename(trace.file) === idOrLatest);
    if (exact)
        return exact.file;
    const direct = path.resolve(idOrLatest);
    return fs.existsSync(direct) ? direct : null;
}
export function registerTraceCommands(program) {
    const trace = program
        .command('trace')
        .description('Inspect Why Browser traces');
    trace
        .command('list')
        .description('List recorded traces')
        .action(() => {
        outputSuccess({ root: tracesDir(), traces: listTraces() });
    });
    trace
        .command('show [trace]')
        .description('Show a trace JSONL file (defaults to latest)')
        .option('-n, --lines <n>', 'Number of lines to show', '80')
        .action((traceId, options) => {
        const file = resolveTrace(traceId);
        if (!file) {
            outputError('Trace not found');
            return;
        }
        const lines = Number.parseInt(String(options.lines || '80'), 10);
        const content = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
        outputSuccess({
            file,
            events: content.slice(-Math.max(1, Number.isFinite(lines) ? lines : 80)).map((line) => {
                try {
                    return JSON.parse(line);
                }
                catch {
                    return { raw: line };
                }
            })
        });
    });
    trace
        .command('open [trace]')
        .description('Open a trace file in the system default app')
        .action((traceId) => {
        const file = resolveTrace(traceId);
        if (!file) {
            outputError('Trace not found');
            return;
        }
        const child = spawn('open', [file], { detached: true, stdio: 'ignore' });
        child.unref();
        outputSuccess({ file, opened: true });
    });
}
//# sourceMappingURL=trace.js.map