import { execaCommand } from 'execa';
import type { Logger } from 'pino';

export interface BrowserHealthResult {
  ok: boolean;
  message: string;
}

function tryParseJsonLine(stdout: string): Record<string, unknown> | null {
  const lines = stdout
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .reverse();

  for (const line of lines) {
    try {
      const parsed = JSON.parse(line) as Record<string, unknown>;
      return parsed;
    } catch {
      // continue
    }
  }

  return null;
}

export async function runBrowserHealthCheck(
  cmd: string,
  cwd: string,
  timeoutMs: number,
  logger: Logger
): Promise<BrowserHealthResult> {
  try {
    const result = await execaCommand(cmd, {
      cwd,
      timeout: timeoutMs,
      reject: false,
      all: false,
      env: process.env
    });

    const parsed = tryParseJsonLine(result.stdout ?? '');
    if (!parsed) {
      const stderr = result.stderr?.trim();
      return {
        ok: false,
        message: stderr ? `browser-cli healthcheck output invalid: ${stderr}` : 'browser-cli healthcheck returned non-JSON output'
      };
    }

    const success = parsed.success === true;
    const data = typeof parsed.data === 'object' && parsed.data !== null
      ? parsed.data as Record<string, unknown>
      : null;

    if (!success) {
      return {
        ok: false,
        message: typeof parsed.error === 'string' ? parsed.error : 'browser-cli server status failed'
      };
    }

    if (!data || data.running !== true) {
      return {
        ok: false,
        message: 'browser-cli daemon is not running. Start with: browser-cli server start'
      };
    }

    const backend = typeof data.backend === 'string' ? data.backend : 'extension';
    const runtimeConnected = data.runtimeConnected === true || data.extensionConnected === true;

    if (!runtimeConnected) {
      return {
        ok: false,
        message: backend === 'agent-browser'
          ? 'Agent browser is not connected. Start with: browser-cli agent start'
          : 'Chrome extension is not connected. Please reload extension and refresh a page.'
      };
    }

    return { ok: true, message: 'ok' };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    logger.warn({ error: msg }, 'browser healthcheck command failed');
    return {
      ok: false,
      message: `browser-cli healthcheck failed: ${msg}`
    };
  }
}
