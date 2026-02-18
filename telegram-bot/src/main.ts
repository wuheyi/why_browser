import { loadConfig } from './config.js';
import { AppServerClient } from './codex/appServerClient.js';
import { JobQueue } from './jobs/jobQueue.js';
import { logger } from './logger.js';
import { SessionManager } from './session/sessionManager.js';
import { TelegramFlightBot } from './telegram/bot.js';

const BASE_INSTRUCTIONS = [
  'You are operating inside a Telegram flight price assistant.',
  'Always prefer existing local capabilities: browser-cli skill and browser-cli flight query.',
  'For flight tasks, do not capture screenshots unless explicitly requested by the user.',
  'When querying routes, keep output structured and factual.',
  'Format replies for Telegram Bot API readability with plain Markdown-style text.',
  'Never output raw HTML tags such as <p>, <ol>, <li>, <b>, <strong>.',
  'Do not use Markdown tables; render tabular data as numbered lists or fenced code blocks.',
  'Put CLI commands in fenced code blocks.',
  'Prefer Markdown links like [text](https://...) over angle-bracket links.',
  'If browser-cli daemon or extension is unavailable, report it clearly and stop instead of guessing.'
].join('\n');

async function main(): Promise<void> {
  const config = loadConfig();

  const env = {
    ...process.env,
    ...(config.codexHome ? { CODEX_HOME: config.codexHome } : {})
  };

  const appServer = new AppServerClient({
    command: config.codexAppServerCmd,
    cwd: config.codexAppServerCwd,
    requestTimeoutMs: config.appServerRequestTimeoutMs,
    logger,
    env,
    clientName: config.appServerClientName,
    clientVersion: config.appServerClientVersion,
    baseInstructions: BASE_INSTRUCTIONS
  });

  const sessionManager = new SessionManager(config.stateFile, logger);
  await sessionManager.init();

  await appServer.start();

  const jobQueue = new JobQueue(config.queueLimit, logger);
  const bot = new TelegramFlightBot(config, logger, appServer, sessionManager, jobQueue);
  await bot.launch();

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'shutdown signal received');
    try {
      await bot.stop(signal);
    } catch (error) {
      logger.warn({ error }, 'failed stopping telegram bot');
    }

    try {
      await appServer.stop();
    } catch (error) {
      logger.warn({ error }, 'failed stopping app-server client');
    }

    process.exit(0);
  };

  process.once('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.once('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

main().catch((error) => {
  logger.error({ error }, 'fatal startup error');
  process.exit(1);
});
