/**
 * Element interaction commands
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

async function runElementCommand(action: string, params: Record<string, unknown>): Promise<void> {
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

export function registerElementCommands(program: Command): void {
  // click
  program
    .command('click <ref>')
    .description('Click an element by reference')
    .action(async (ref: string) => {
      await runElementCommand('click', refOrSelector(ref));
    });

  // dblclick
  program
    .command('dblclick <ref>')
    .description('Double-click an element by reference')
    .action(async (ref: string) => {
      await runElementCommand('dblclick', refOrSelector(ref));
    });

  // fill
  program
    .command('fill <ref> <text>')
    .description('Clear and fill an input element')
    .action(async (ref: string, text: string) => {
      await runElementCommand('fill', { ...refOrSelector(ref), text });
    });

  // type
  program
    .command('type <ref> <text>')
    .description('Type text into an element (append)')
    .action(async (ref: string, text: string) => {
      await runElementCommand('type', { ...refOrSelector(ref), text });
    });

  // input-text (advanced input for rich text editors)
  program
    .command('input-text <ref> <text>')
    .description('Advanced text input with keyboard simulation (for rich text editors)')
    .option('--clear', 'Clear existing content before input')
    .option('--delay <ms>', 'Delay between characters in milliseconds', '10')
    .action(async (ref: string, text: string, options: { clear?: boolean; delay?: string }) => {
      await runElementCommand('inputText', { 
        ...refOrSelector(ref),
        text, 
        clear: options.clear || false,
        delay: parseInt(options.delay || '10', 10)
      });
    });

  // shadow-input (for Shadow DOM elements like Gemini, Notion, etc.)
  program
    .command('shadow-input <text>')
    .description('Input text into Shadow DOM elements (Gemini, Notion, etc.)')
    .option('--clear', 'Clear existing content before input')
    .option('--submit', 'Press Enter after input to submit')
    .option('--selector <selector>', 'Custom CSS selector to find element in Shadow DOM')
    .option('--submit-mode <mode>', 'Submit mode: auto | enter | ctrl-enter', 'auto')
    .option('--retry <n>', 'Retry attempts when target not found', '2')
    .action(async (
      text: string,
      options: { clear?: boolean; submit?: boolean; selector?: string; submitMode?: string; retry?: string }
    ) => {
      const retry = Number.parseInt(options.retry || '2', 10);
      await runElementCommand('shadowInput', { 
        text, 
        clear: options.clear || false,
        submit: options.submit || false,
        selector: options.selector || '',
        submitMode: options.submitMode || 'auto',
        retry: Number.isFinite(retry) && retry >= 0 ? retry : 2
      });
    });

  // focus
  program
    .command('focus <ref>')
    .description('Focus an element')
    .action(async (ref: string) => {
      await runElementCommand('focus', refOrSelector(ref));
    });

  // hover
  program
    .command('hover <ref>')
    .description('Hover over an element')
    .action(async (ref: string) => {
      await runElementCommand('hover', refOrSelector(ref));
    });

  // select
  program
    .command('select <ref> <value>')
    .description('Select an option from dropdown')
    .action(async (ref: string, value: string) => {
      await runElementCommand('select', { ...refOrSelector(ref), value });
    });

  // check
  program
    .command('check <ref>')
    .description('Check a checkbox')
    .action(async (ref: string) => {
      await runElementCommand('check', refOrSelector(ref));
    });

  // uncheck
  program
    .command('uncheck <ref>')
    .description('Uncheck a checkbox')
    .action(async (ref: string) => {
      await runElementCommand('uncheck', refOrSelector(ref));
    });

  // drag
  program
    .command('drag <source> <target>')
    .description('Drag from source element to target element')
    .action(async (source: string, target: string) => {
      const sourceArg = refOrSelector(source);
      const targetArg = refOrSelector(target);
      await runElementCommand('drag', {
        ...(sourceArg.ref ? { sourceRef: sourceArg.ref } : { sourceSelector: sourceArg.selector }),
        ...(targetArg.ref ? { targetRef: targetArg.ref } : { targetSelector: targetArg.selector }),
      });
    });

  // upload
  program
    .command('upload <ref>')
    .description('Trigger file upload on an element')
    .action(async (ref: string) => {
      await runElementCommand('upload', refOrSelector(ref));
    });
}
