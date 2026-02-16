/**
 * Scroll commands
 */

import { Command } from 'commander';
import { executeCommand } from '../websocket/client.js';
import { outputSuccess, outputError } from '../utils/output.js';

function normalizeRef(ref: string): string {
  const trimmed = ref.trim();
  if (/^@e\d+$/i.test(trimmed)) return trimmed.slice(1).toLowerCase();
  if (/^ref=e\d+$/i.test(trimmed)) return trimmed.slice(4).toLowerCase();
  return trimmed.toLowerCase();
}

function refOrSelector(target: string): Record<string, string> {
  const trimmed = target.trim();
  if (/^(@e\d+|e\d+|ref=e\d+)$/i.test(trimmed)) {
    return { ref: normalizeRef(trimmed) };
  }
  return { selector: target };
}

async function runScrollCommand(action: string, params: Record<string, unknown>): Promise<void> {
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

export function registerScrollCommands(program: Command): void {
  // scroll
  program
    .command('scroll <direction>')
    .description('Scroll the page (up, down, left, right)')
    .option('--amount <pixels>', 'Scroll amount in pixels', '500')
    .action(async (direction: string, options) => {
      const amount = Number.parseInt(options.amount, 10);
      if (!Number.isFinite(amount) || amount <= 0) {
        outputError('Invalid --amount value. It must be a positive integer.');
        return;
      }
      await runScrollCommand('scroll', { direction, amount });
    });

  // scroll-into-view
  program
    .command('scroll-into-view <ref>')
    .description('Scroll element into view')
    .action(async (ref: string) => {
      await runScrollCommand('scrollIntoView', refOrSelector(ref));
    });
}
