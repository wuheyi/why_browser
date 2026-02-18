import type { Context, Telegram } from 'telegraf';
import { Telegraf } from 'telegraf';
import type { Logger } from 'pino';
import { AppServerClient } from '../codex/appServerClient.js';
import { runBrowserHealthCheck } from '../health/browserCliHealth.js';
import { JobQueue } from '../jobs/jobQueue.js';
import { SessionManager } from '../session/sessionManager.js';
import type { AppServerEvent, BotConfig, Job, TurnExecutionResult } from '../types.js';
import { sendRawText, TelegramDeltaStreamer } from './output.js';

function getText(ctx: Context): string | null {
  const message = (ctx.message as { text?: unknown } | undefined) ?? undefined;
  return typeof message?.text === 'string' ? message.text : null;
}

function getChatId(ctx: Context): number {
  const id = ctx.chat?.id;
  if (typeof id !== 'number') {
    throw new Error('chat id is unavailable for this update');
  }
  return id;
}

function normalizePreview(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function buildHelpText(): string {
  return [
    'Commands:',
    '/new [name] - create and switch to a new conversation',
    '/sessions - list conversations from Codex',
    '/use <conversation_id> - switch active conversation',
    '/status - show queue and active conversation',
    '/cancel - abort current running turn',
    '/help - show this help',
    '',
    'Any non-command text will be sent to Codex as-is.'
  ].join('\n');
}

export class TelegramFlightBot {
  private readonly config: BotConfig;
  private readonly logger: Logger;
  private readonly appServer: AppServerClient;
  private readonly sessionManager: SessionManager;
  private readonly jobQueue: JobQueue;
  private readonly bot: Telegraf;

  constructor(
    config: BotConfig,
    logger: Logger,
    appServer: AppServerClient,
    sessionManager: SessionManager,
    jobQueue: JobQueue
  ) {
    this.config = config;
    this.logger = logger;
    this.appServer = appServer;
    this.sessionManager = sessionManager;
    this.jobQueue = jobQueue;
    this.bot = new Telegraf(this.config.telegramToken);

    this.appServer.on('disconnected', () => {
      this.logger.warn('codex app-server disconnected; auto-reconnect in progress');
    });
    this.appServer.on('reconnected', () => {
      this.logger.info('codex app-server reconnected');
    });
  }

  async launch(): Promise<void> {
    this.registerHandlers();
    await this.bot.launch({
      dropPendingUpdates: false
    });
    this.logger.info('telegram bot launched (long polling)');
  }

  async stop(reason: string): Promise<void> {
    this.logger.info({ reason }, 'stopping telegram bot');
    await this.bot.stop(reason);
  }

  private registerHandlers(): void {
    this.bot.use(async (ctx, next) => {
      const userId = ctx.from?.id;
      if (!userId) {
        if (ctx.chat) {
          await ctx.reply('Access denied: user id is unavailable.');
        }
        return;
      }

      const allowed = this.config.allowedUserIds;
      if (allowed && !allowed.has(userId)) {
        if (ctx.chat) {
          await ctx.reply('Access denied: this bot is private.');
        }
        return;
      }
      await next();
    });

    this.bot.start(async (ctx) => {
      await ctx.reply(buildHelpText());
    });

    this.bot.command('help', async (ctx) => {
      await ctx.reply(buildHelpText());
    });

    this.bot.command('new', async (ctx) => {
      const chatId = getChatId(ctx);
      const fullText = getText(ctx) ?? '';
      const name = fullText.split(' ').slice(1).join(' ').trim();

      const created = await this.appServer.conversationCreate();
      await this.appServer.ensureConversationListener(created.conversationId);
      await this.sessionManager.setActiveConversation(chatId, created.conversationId);
      await this.sessionManager.setActiveSession(chatId, created.conversationId);

      const suffix = name ? `\nNote: label "${name}" is not stored by app-server.` : '';
      await ctx.reply(`New conversation: ${created.conversationId}${suffix}`);
    });

    this.bot.command('sessions', async (ctx) => {
      const chatId = getChatId(ctx);
      const state = this.sessionManager.get(chatId);
      const items = await this.appServer.conversationList();

      if (items.length === 0) {
        await ctx.reply('No conversations found in Codex app-server history.');
        return;
      }

      const lines = items.slice(0, 30).map((item, index) => {
        const activeFlag = state.activeConversationId === item.conversationId ? '*' : ' ';
        const preview = normalizePreview(item.preview).slice(0, 80);
        const timestamp = item.timestamp ?? 'n/a';
        return `${index + 1}. ${activeFlag} ${item.conversationId} | ${timestamp} | ${preview}`;
      });

      if (items.length > 30) {
        lines.push(`...and ${items.length - 30} more`);
      }

      await sendRawText(ctx.telegram, chatId, lines.join('\n'), this.config.maxTelegramMsgLen, this.logger);
    });

    this.bot.command('use', async (ctx) => {
      const chatId = getChatId(ctx);
      const text = getText(ctx) ?? '';
      const conversationId = text.split(' ').slice(1).join(' ').trim();
      if (!conversationId) {
        await ctx.reply('Usage: /use <conversation_id>');
        return;
      }

      const summary = await this.appServer.conversationGet(conversationId);
      if (!summary) {
        await ctx.reply(`Conversation not found: ${conversationId}`);
        return;
      }

      await this.appServer.ensureConversationReady(conversationId);
      await this.appServer.ensureConversationListener(conversationId);
      await this.sessionManager.setActiveConversation(chatId, conversationId);
      await this.sessionManager.setActiveSession(chatId, conversationId);

      await ctx.reply(`Switched active conversation to: ${conversationId}`);
    });

    this.bot.command('status', async (ctx) => {
      const chatId = getChatId(ctx);
      const state = this.sessionManager.get(chatId);
      const running = this.jobQueue.runningJob;

      const statusLines = [
        `active conversation: ${state.activeConversationId ?? 'none'}`,
        `active session: ${state.activeSessionId ?? 'none'}`,
        `queue pending: ${this.jobQueue.size}`,
        `queue running: ${this.jobQueue.pending}`,
        `running job: ${running ? `${running.jobId} (${running.conversationId})` : 'none'}`
      ];

      await ctx.reply(statusLines.join('\n'));
    });

    this.bot.command('cancel', async (ctx) => {
      const running = this.jobQueue.runningJob;
      if (!running) {
        await ctx.reply('No running job to cancel.');
        return;
      }

      const cancelled = await this.jobQueue.cancelCurrent();
      if (!cancelled) {
        await ctx.reply('No cancellable running job.');
        return;
      }

      await ctx.reply(`Cancellation requested for job ${cancelled.jobId}.`);
    });

    this.bot.on('text', async (ctx) => {
      const text = (getText(ctx) ?? '').trim();
      if (!text) return;
      if (text.startsWith('/')) return;

      const chatId = getChatId(ctx);

      if (!this.jobQueue.canEnqueue()) {
        await ctx.reply('Queue is full. Please retry later.');
        return;
      }

      const conversationId = await this.ensureActiveConversation(chatId);

      const { job, position, task } = this.jobQueue.enqueue(
        chatId,
        conversationId,
        text,
        async (jobItem) => {
          await this.runJob(ctx.telegram, jobItem);
        }
      );

      const queueMsg = position > 1
        ? `Accepted job ${job.jobId}. Queue position: ${position}.`
        : `Accepted job ${job.jobId}. Running now.`;

      await ctx.reply(queueMsg);

      task.catch((error) => {
        this.logger.error(
          {
            error: error instanceof Error ? error.message : String(error),
            jobId: job.jobId
          },
          'job execution failed'
        );
      });
    });
  }

  private async ensureActiveConversation(chatId: number): Promise<string> {
    const state = this.sessionManager.get(chatId);
    if (state.activeConversationId) {
      return state.activeConversationId;
    }

    const created = await this.appServer.sessionNew();
    await this.appServer.ensureConversationListener(created.conversationId);
    await this.sessionManager.setActiveConversation(chatId, created.conversationId);
    await this.sessionManager.setActiveSession(chatId, created.conversationId);
    return created.conversationId;
  }

  private async runJob(telegram: Telegram, job: Job): Promise<void> {
    this.jobQueue.bindCurrentCanceler(async () => {
      await this.appServer.turnAbort(job.conversationId);
    });

    const health = await runBrowserHealthCheck(
      this.config.browserCliHealthcheckCmd,
      this.config.codexAppServerCwd,
      this.config.browserHealthcheckTimeoutMs,
      this.logger
    );

    if (!health.ok) {
      await sendRawText(
        telegram,
        job.chatId,
        `[preflight failed] ${health.message}`,
        this.config.maxTelegramMsgLen,
        this.logger
      );
      throw new Error(health.message);
    }

    await this.appServer.ensureConversationReady(job.conversationId);
    await this.appServer.ensureConversationListener(job.conversationId);

    const streamer = new TelegramDeltaStreamer(
      telegram,
      job.chatId,
      this.config.maxTelegramMsgLen,
      this.logger,
      900
    );
    let streamedText = '';
    let lastAgentSnapshot = '';

    const onTurnEvent = (event: AppServerEvent): void => {
      switch (event.eventType) {
        case 'agent_message_delta': {
          const delta = typeof event.msg.delta === 'string' ? event.msg.delta : '';
          if (delta) {
            streamedText += delta;
            lastAgentSnapshot += delta;
            streamer.append(delta);
          }
          break;
        }
        case 'agent_message': {
          const message = typeof event.msg.message === 'string' ? event.msg.message : '';
          if (!message) break;
          if (lastAgentSnapshot && message.startsWith(lastAgentSnapshot)) {
            const delta = message.slice(lastAgentSnapshot.length);
            if (delta) {
              streamedText += delta;
              streamer.append(delta);
            }
          } else if (!streamedText) {
            streamedText = message;
            streamer.append(message);
          }
          lastAgentSnapshot = message;
          break;
        }
        case 'stream_error': {
          const message = typeof event.msg.message === 'string' ? event.msg.message : '';
          if (message) {
            streamer.appendLine(`\n[stream_error] ${message}\n`);
          }
          break;
        }
        default:
          break;
      }
    };

    await this.appServer.turnCreate(job.conversationId, job.userText);
    const result = await this.appServer.waitForTurnResult(
      job.conversationId,
      this.config.turnTimeoutMs,
      onTurnEvent
    );
    await streamer.close();
    await this.sendTurnResult(telegram, job.chatId, result, streamedText);
  }

  private async sendTurnResult(
    telegram: Telegram,
    chatId: number,
    result: TurnExecutionResult,
    streamedText: string
  ): Promise<void> {
    switch (result.status) {
      case 'completed': {
        const finalText = result.output ?? '';
        if (!streamedText) {
          await sendRawText(
            telegram,
            chatId,
            finalText,
            this.config.maxTelegramMsgLen,
            this.logger
          );
          return;
        }

        if (finalText.startsWith(streamedText)) {
          const tail = finalText.slice(streamedText.length);
          if (tail) {
            await sendRawText(
              telegram,
              chatId,
              tail,
              this.config.maxTelegramMsgLen,
              this.logger
            );
          }
          return;
        }

        if (finalText !== streamedText) {
          await sendRawText(
            telegram,
            chatId,
            `\n[final]\n${finalText}`,
            this.config.maxTelegramMsgLen,
            this.logger
          );
        }
        return;
      }
      case 'approval_requested': {
        const message = `[approval requested] App-server requested manual approval (${result.reason ?? 'unknown'}). Auto-denied in bot mode.`;
        await sendRawText(telegram, chatId, message, this.config.maxTelegramMsgLen, this.logger);
        return;
      }
      case 'aborted': {
        const message = `[turn aborted] ${result.reason ?? 'interrupted'}`;
        await sendRawText(telegram, chatId, message, this.config.maxTelegramMsgLen, this.logger);
        return;
      }
      case 'failed': {
        const message = `[turn failed] ${result.reason ?? 'unknown error'}`;
        await sendRawText(telegram, chatId, message, this.config.maxTelegramMsgLen, this.logger);
        return;
      }
      default:
        return;
    }
  }
}
