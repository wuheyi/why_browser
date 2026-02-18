import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { BotConfig } from './types.js';

const envSchema = z.object({
  TELEGRAM_BOT_TOKEN: z.string().min(1),
  TELEGRAM_ALLOWED_USER_IDS: z.string().optional().default(''),
  CODEX_APP_SERVER_CMD: z.string().default('codex app-server'),
  CODEX_APP_SERVER_CWD: z.string().default(process.cwd()),
  CODEX_HOME: z.string().optional(),
  TELEGRAM_MEDIA_PATH_POLICY: z.enum(['workspace_only', 'absolute_any', 'artifacts_only']).default('absolute_any'),
  TELEGRAM_IMAGE_SEND_MODE: z.enum(['photo', 'document']).default('document'),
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

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(moduleDir, '..');
const envFilePath = path.join(projectRoot, '.env');

function stripOptionalQuotes(value: string): string {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function loadDotEnvIfPresent(): void {
  if (!fs.existsSync(envFilePath)) {
    return;
  }

  const content = fs.readFileSync(envFilePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('#')) {
      continue;
    }

    const equalIndex = line.indexOf('=');
    if (equalIndex <= 0) {
      continue;
    }

    let key = line.slice(0, equalIndex).trim();
    if (key.startsWith('export ')) {
      key = key.slice('export '.length).trim();
    }
    if (!key || process.env[key] !== undefined) {
      continue;
    }

    const rawValue = line.slice(equalIndex + 1).trim();
    process.env[key] = stripOptionalQuotes(rawValue);
  }
}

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
  loadDotEnvIfPresent();
  const parsed = envSchema.parse(process.env);
  return {
    telegramToken: parsed.TELEGRAM_BOT_TOKEN,
    allowedUserIds: parseAllowedUserIds(parsed.TELEGRAM_ALLOWED_USER_IDS),
    codexAppServerCmd: parsed.CODEX_APP_SERVER_CMD,
    codexAppServerCwd: path.resolve(parsed.CODEX_APP_SERVER_CWD),
    codexHome: parsed.CODEX_HOME,
    telegramMediaPathPolicy: parsed.TELEGRAM_MEDIA_PATH_POLICY,
    telegramImageSendMode: parsed.TELEGRAM_IMAGE_SEND_MODE,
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
