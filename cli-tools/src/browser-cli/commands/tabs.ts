/**
 * Tab management commands
 */

import { Command } from 'commander';
import { executeCommand } from '../websocket/client.js';
import { outputSuccess, outputError } from '../utils/output.js';

async function runTabCommand(action: string, params?: Record<string, unknown>): Promise<void> {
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

export function registerTabCommands(program: Command): void {
  // tabs
  program
    .command('tabs')
    .description('List all tabs')
    .action(async () => {
      await runTabCommand('getTabs');
    });

  // tab (switch)
  program
    .command('tab <index>')
    .description('Switch to tab by index')
    .action(async (index: string) => {
      await runTabCommand('switchTab', { index: parseInt(index, 10) });
    });

  // new-tab
  program
    .command('new-tab [url]')
    .description('Open a new tab')
    .action(async (url?: string) => {
      await runTabCommand('newTab', url ? { url } : undefined);
    });

  // close-tab
  program
    .command('close-tab [index]')
    .description('Close a tab (current if no index)')
    .action(async (index?: string) => {
      const params = index !== undefined ? { index: parseInt(index, 10) } : undefined;
      await runTabCommand('closeTab', params);
    });
}
