/**
 * Keyboard commands
 */
import { executeCommand } from '../websocket/client.js';
import { outputSuccess, outputError } from '../utils/output.js';
async function runKeyCommand(action, params) {
    try {
        const response = await executeCommand(action, params);
        if (response.success) {
            outputSuccess(response.data ?? { message: `${action} completed` });
        }
        else {
            outputError(response.error || `${action} failed`);
        }
    }
    catch (err) {
        outputError(err instanceof Error ? err.message : String(err));
    }
}
export function registerKeyCommands(program) {
    // press
    program
        .command('press <key>')
        .description('Press a key (supports combinations like Control+a)')
        .action(async (key) => {
        await runKeyCommand('press', { key });
    });
    // keydown
    program
        .command('keydown <key>')
        .description('Hold down a key')
        .action(async (key) => {
        await runKeyCommand('keydown', { key });
    });
    // keyup
    program
        .command('keyup <key>')
        .description('Release a key')
        .action(async (key) => {
        await runKeyCommand('keyup', { key });
    });
}
//# sourceMappingURL=keys.js.map