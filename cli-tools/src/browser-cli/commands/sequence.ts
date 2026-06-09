/**
 * Multi-action sequence command.
 */

import { Command } from 'commander';
import * as fs from 'fs';
import * as path from 'path';
import { executeCommand } from '../websocket/client.js';
import { outputSuccess, outputError } from '../utils/output.js';
import { normalizeSequenceActions, type SequenceStep } from '../server/sequence.js';

const REF_ACTIONS = new Set([
  'click',
  'dblclick',
  'fill',
  'type',
  'inputText',
  'hover',
  'focus',
  'select',
  'check',
  'uncheck',
  'scrollIntoView',
  'upload',
  'getText',
  'getValue',
  'getHtml',
  'getAttr',
  'getBox',
  'isVisible'
]);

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

function parseJson(input: string): unknown {
  try {
    return JSON.parse(input);
  } catch (error) {
    throw new Error(`Invalid sequence JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function readSequenceInput(actionsJson: string | undefined, file: string | undefined): unknown {
  if (file) {
    const fullPath = path.resolve(file);
    return parseJson(fs.readFileSync(fullPath, 'utf8'));
  }
  if (!actionsJson || !actionsJson.trim()) {
    throw new Error('sequence requires JSON actions or --file <path>');
  }
  return parseJson(actionsJson);
}

function expandTopLevelParams(raw: unknown): unknown {
  if (!Array.isArray(raw)) return raw;

  return raw.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    const source = item as Record<string, unknown>;
    if (!source.action || typeof source.action !== 'string') return item;
    if (source.params && typeof source.params === 'object' && !Array.isArray(source.params)) return item;

    const params: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(source)) {
      if (['action', 'label', 'delayMs', 'timeoutMs'].includes(key)) continue;
      if (key === 'ref' && REF_ACTIONS.has(source.action) && typeof source.ref === 'string') continue;
      params[key] = value;
    }
    if (REF_ACTIONS.has(source.action) && typeof source.ref === 'string') {
      Object.assign(params, refOrSelector(source.ref));
    }
    return { ...source, params };
  });
}

export function parseSequenceInput(actionsJson: string | undefined, file?: string): SequenceStep[] {
  return normalizeSequenceActions(expandTopLevelParams(readSequenceInput(actionsJson, file)));
}

function parseDelay(value: string | undefined): number {
  if (!value) return 0;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error('--delay must be a non-negative integer');
  }
  return parsed;
}

async function runSequenceCommand(
  actionsJson: string | undefined,
  options: { file?: string; continueOnError?: boolean; delay?: string; dryRun?: boolean }
): Promise<void> {
  try {
    const actions = parseSequenceInput(actionsJson, options.file);
    const delayMs = parseDelay(options.delay);
    const payload = {
      actions,
      delayMs,
      stopOnError: options.continueOnError !== true
    };

    if (options.dryRun) {
      outputSuccess(payload);
      return;
    }

    const response = await executeCommand('sequence', payload);
    if (response.success) {
      outputSuccess(response.data);
    } else {
      outputError(response.error || 'sequence failed');
    }
  } catch (error) {
    outputError(error instanceof Error ? error.message : String(error));
  }
}

export function registerSequenceCommand(program: Command): void {
  program
    .command('sequence [actions]')
    .description('Run multiple browser actions sequentially from JSON')
    .option('--file <path>', 'Read action JSON array from a file')
    .option('--continue-on-error', 'Continue running later actions after a failed step')
    .option('--delay <ms>', 'Delay between actions in milliseconds', '0')
    .option('--dry-run', 'Print normalized sequence without executing it')
    .action(runSequenceCommand);
}
