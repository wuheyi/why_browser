export interface SequenceStep {
  action: string;
  params: Record<string, unknown>;
  label?: string;
  delayMs?: number;
  timeoutMs?: number;
}

export interface SequenceExecutionResult {
  success: boolean;
  count: number;
  completed: number;
  stoppedAt?: number;
  error?: string;
  results: Array<{
    index: number;
    action: string;
    label?: string;
    success: boolean;
    result: unknown;
    durationMs: number;
  }>;
}

const MAX_SEQUENCE_STEPS = 100;
const BLOCKED_ACTIONS = new Set([
  'sequence',
  'agentPause',
  'agentResume',
  'agentAttention',
  'agentClearAttention',
  'agentTakeover',
  'agentHandoff',
  'agentRestart'
]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clampDelayMs(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return undefined;
  return Math.min(10000, Math.floor(parsed));
}

function normalizeParams(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return { ...(value as Record<string, unknown>) };
}

export function isActionResultSuccess(result: unknown): boolean {
  if (result && typeof result === 'object' && 'success' in result) {
    return (result as { success?: unknown }).success !== false;
  }
  return true;
}

export function normalizeSequenceActions(value: unknown): SequenceStep[] {
  if (!Array.isArray(value)) {
    throw new Error('sequence requires actions to be an array');
  }
  if (value.length === 0) {
    throw new Error('sequence requires at least one action');
  }
  if (value.length > MAX_SEQUENCE_STEPS) {
    throw new Error(`sequence supports at most ${MAX_SEQUENCE_STEPS} actions`);
  }

  return value.map((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error(`sequence action #${index + 1} must be an object`);
    }

    const item = raw as Record<string, unknown>;
    const action = String(item.action || '').trim();
    if (!action) {
      throw new Error(`sequence action #${index + 1} is missing action`);
    }
    if (BLOCKED_ACTIONS.has(action)) {
      throw new Error(`sequence action #${index + 1} cannot run ${action}`);
    }

    return {
      action,
      params: normalizeParams(item.params),
      label: typeof item.label === 'string' && item.label.trim() ? item.label.trim() : undefined,
      delayMs: clampDelayMs(item.delayMs),
      timeoutMs: clampDelayMs(item.timeoutMs)
    };
  });
}

export async function executeActionSequence(
  params: Record<string, unknown>,
  executeStep: (action: string, params: Record<string, unknown>, timeout: number) => Promise<unknown>,
  timeout: number
): Promise<SequenceExecutionResult> {
  const actions = normalizeSequenceActions(params.actions);
  const stopOnError = params.stopOnError !== false;
  const defaultDelayMs = clampDelayMs(params.delayMs) || 0;
  const results: SequenceExecutionResult['results'] = [];

  for (let index = 0; index < actions.length; index += 1) {
    const step = actions[index];
    const startedAt = Date.now();
    const result = await executeStep(step.action, step.params, step.timeoutMs || timeout);
    const ok = isActionResultSuccess(result);
    results.push({
      index,
      action: step.action,
      label: step.label,
      success: ok,
      result,
      durationMs: Date.now() - startedAt
    });

    if (!ok && stopOnError) {
      const error = result && typeof result === 'object' && 'error' in result
        ? String((result as { error?: unknown }).error || `Action ${step.action} failed`)
        : `Action ${step.action} failed`;
      return {
        success: false,
        count: actions.length,
        completed: results.length,
        stoppedAt: index,
        error: `Sequence stopped at step ${index + 1}: ${error}`,
        results
      };
    }

    const delayMs = step.delayMs ?? defaultDelayMs;
    if (delayMs > 0 && index < actions.length - 1) {
      await sleep(delayMs);
    }
  }

  return {
    success: true,
    count: actions.length,
    completed: results.length,
    results
  };
}
