/**
 * Navigation commands
 */

import { Command } from 'commander';
import { executeCommand } from '../websocket/client.js';
import { outputSuccess, outputError } from '../utils/output.js';

async function runNavCommand(action: string, params?: Record<string, unknown>): Promise<void> {
  try {
    const response = await executeCommand(action, params);
    if (response.success) {
      outputSuccess(response.data ?? { message: `${action} completed` });
    } else {
      outputError(response.error || `${action} failed`);
    }
  } catch (err) {
    outputError(err instanceof Error ? err.message : String(err));
  }
}

export function registerNavigateCommands(program: Command): void {
  // navigate
  program
    .command('navigate <url>')
    .description('Navigate to a URL')
    .action(async (url: string) => {
      await runNavCommand('navigate', { url });
    });

  // back
  program
    .command('back')
    .description('Go back in history')
    .action(async () => {
      await runNavCommand('back');
    });

  // forward
  program
    .command('forward')
    .description('Go forward in history')
    .action(async () => {
      await runNavCommand('forward');
    });

  // reload
  program
    .command('reload')
    .description('Reload the page')
    .action(async () => {
      await runNavCommand('reload');
    });

  // wait
  program
    .command('wait')
    .description('Wait for condition')
    .option('--ms <milliseconds>', 'Wait for milliseconds')
    .option('--text <text>', 'Wait for text to appear')
    .option('--selector <selector>', 'Wait for selector to appear')
    .action(async (options) => {
      const params: Record<string, unknown> = {};
      if (options.ms) {
        const ms = Number.parseInt(options.ms, 10);
        if (!Number.isFinite(ms) || ms < 0) {
          outputError('Invalid --ms value. It must be a non-negative integer.');
          return;
        }
        params.ms = ms;
      }
      if (options.text) params.text = options.text;
      if (options.selector) params.selector = options.selector;

      if (Object.keys(params).length === 0) {
        outputError('wait requires one of: --ms, --text, --selector');
        return;
      }
      await runNavCommand('wait', params);
    });
}
