import path from 'node:path';
import { z } from 'zod';
import { BotConfig } from './types.js';

const envSchema = z.object({
  TELEGRAM_BOT_TOKEN: z.string().min(1),
  TELEGRAM_ALLOWED_USER_IDS: z.string().optional().default(''),
  CODEX_APP_SERVER_CMD: z.string().default('codex app-server'),
  CODEX_APP_SERVER_CWD: z.string().default(process.cwd()),
  CODEX_HOME: z.string().optional(),
  STATE_FILE: z.string().default(path.resolve(process.cwd(), 'artifacts/telegram-bot/state.json')),
  QUEUE_LIMIT: z.coerce.number().int().positive().default(50),
  MAX_TELEGRAM_MSG_LEN: z.coerce.number().int().min(200).max(4096).default(4096),
  APP_SERVER_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(180000),
  TURN_TIMEOUT_MS: z.coerce.number().int().positive().default(1800000),
  BROWSER_CLI_HEALTHCHECK_CMD: z.string().default('browser-cli server status'),
  BROWSER_HEALTHCHECK_TIMEOUT_MS: z.coerce.number().int().positive().default(20000),
  APP_SERVER_CLIENT_NAME: z.string().default('tg-flight-bot'),
  APP_SERVER_CLIENT_VERSION: z.string().default('0.1.0')
});

function parseAllowedUserIds(raw: string): Set<number> | null {
  const value = raw.trim();
  if (value === '' || value === '*') {
    return null;
  }

  const set = new Set<number>();
  for (const token of value.split(',').map((item) => item.trim()).filter(Boolean)) {
    const value = Number.parseInt(token, 10);
    if (Number.isNaN(value)) {
      throw new Error(`Invalid TELEGRAM_ALLOWED_USER_IDS item: ${token}`);
    }
    set.add(value);
  }
  if (set.size === 0) {
    return null;
  }
  return set;
}

export function loadConfig(): BotConfig {
  const parsed = envSchema.parse(process.env);
  return {
    telegramToken: parsed.TELEGRAM_BOT_TOKEN,
    allowedUserIds: parseAllowedUserIds(parsed.TELEGRAM_ALLOWED_USER_IDS),
    codexAppServerCmd: parsed.CODEX_APP_SERVER_CMD,
    codexAppServerCwd: path.resolve(parsed.CODEX_APP_SERVER_CWD),
    codexHome: parsed.CODEX_HOME,
    stateFile: path.resolve(parsed.STATE_FILE),
    queueLimit: parsed.QUEUE_LIMIT,
    maxTelegramMsgLen: parsed.MAX_TELEGRAM_MSG_LEN,
    appServerRequestTimeoutMs: parsed.APP_SERVER_REQUEST_TIMEOUT_MS,
    turnTimeoutMs: parsed.TURN_TIMEOUT_MS,
    browserCliHealthcheckCmd: parsed.BROWSER_CLI_HEALTHCHECK_CMD,
    browserHealthcheckTimeoutMs: parsed.BROWSER_HEALTHCHECK_TIMEOUT_MS,
    appServerClientName: parsed.APP_SERVER_CLIENT_NAME,
    appServerClientVersion: parsed.APP_SERVER_CLIENT_VERSION
  };
}
