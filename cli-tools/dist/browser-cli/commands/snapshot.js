/**
 * Snapshot command - capture page DOM snapshot
 */
import { executeCommand } from '../websocket/client.js';
import { outputSuccess, outputError } from '../utils/output.js';
export function registerSnapshotCommand(program) {
    program
        .command('snapshot')
        .description('Capture page DOM snapshot')
        .option('--no-interactive', 'Include non-interactive nodes')
        .option('--no-compact', 'Do not compact output')
        .option('--depth <n>', 'Maximum tree depth', '6')
        .option('--selector <selector>', 'Scope snapshot to CSS selector')
        .option('--max-refs <n>', 'Maximum number of refs to include', '80')
        .option('--max-chars <n>', 'Maximum snapshot characters', '12000')
        .option('--cursor', 'Include cursor-interactive elements')
        .option('--full-page', 'Include offscreen nodes (disable viewport filtering)')
        .action(async (options) => {
        try {
            const depth = Number.parseInt(options.depth ?? '6', 10);
            const maxRefs = Number.parseInt(options.maxRefs ?? '80', 10);
            const maxChars = Number.parseInt(options.maxChars ?? '12000', 10);
            const response = await executeCommand('snapshot', {
                interactive: options.interactive !== false,
                compact: options.compact !== false,
                depth: Number.isFinite(depth) && depth >= 0 ? depth : 6,
                selector: options.selector || '',
                maxRefs: Number.isFinite(maxRefs) && maxRefs > 0 ? maxRefs : 80,
                maxChars: Number.isFinite(maxChars) && maxChars >= 200 ? maxChars : 12000,
                cursor: options.cursor === true,
                inView: options.fullPage === true ? false : undefined
            });
            if (response.success) {
                outputSuccess(response.data);
            }
            else {
                outputError(response.error || 'Snapshot failed');
            }
        }
        catch (err) {
            outputError(err instanceof Error ? err.message : String(err));
        }
    });
}
//# sourceMappingURL=snapshot.js.map