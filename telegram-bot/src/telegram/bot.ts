import path from 'node:path';
import type { Context, Telegram } from 'telegraf';
import { Telegraf } from 'telegraf';
import type { Logger } from 'pino';
import { AppServerClient } from '../codex/appServerClient.js';
import { runBrowserHealthCheck } from '../health/browserCliHealth.js';
import { JobQueue } from '../jobs/jobQueue.js';
import { SessionManager } from '../session/sessionManager.js';
import type { AppServerEvent, BotConfig, Job, TurnExecutionResult } from '../types.js';
import { extractMediaPathCandidates, sendRawText, sendRichOutput } from './output.js';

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

const TYPING_ACTION_INTERVAL_MS = 4000;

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

function formatFailureReason(reason?: string): string {
  if (!reason || reason.trim() === '') {
    return '未知原因';
  }

  const trimmed = reason.trim();
  if (trimmed.length <= 120) {
    return trimmed;
  }
  return `${trimmed.slice(0, 120)}...`;
}

function formatUsageLimitMessage(reason?: string): string | null {
  if (!reason) return null;
  const trimmed = reason.trim();
  if (!/usage limit/i.test(trimmed)) {
    return null;
  }

  const retryAtMatch = trimmed.match(/try again at (.+?)(?:[.!?]|$)/i);
  const retryInMatch = trimmed.match(/try again in (.+?)(?:[.!?]|$)/i);
  const retryHint = retryAtMatch?.[1] ?? retryInMatch?.[1] ?? null;

  const lines = [
    '任务执行失败：当前账号调用额度已用尽。'
  ];
  if (retryHint) {
    lines.push(`可重试时间：${retryHint}`);
  }
  lines.push('处理方式：1) 等待额度恢复后重试；2) 切换到有额度的 API Key。');
  return lines.join('\n');
}

function resolveCompletedRawOutput(
  result: TurnExecutionResult,
  fallbackOutput: string
): { text: string; source: 'result_output' | 'agent_snapshot' } {
  const resultOutput = result.output ?? '';
  if (resultOutput.length > 0) {
    return { text: resultOutput, source: 'result_output' };
  }
  return { text: fallbackOutput, source: 'agent_snapshot' };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function tryParseJson(raw: string): unknown | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!(trimmed.startsWith('{') || trimmed.startsWith('['))) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

function mayContainMediaPath(raw: string): boolean {
  if (raw.length <= 200_000) return true;
  return /(artifacts\/|\/Users\/|\.png\b|\.jpe?g\b|\.gif\b|\.webp\b|\.ogg\b|\.mp3\b|\.m4a\b|\.wav\b|\.aac\b|\.pdf\b)/i.test(raw);
}

function hasSupportedOutboundMediaExt(candidatePath: string): boolean {
  const ext = path.extname(candidatePath).toLowerCase();
  return [
    '.jpg',
    '.jpeg',
    '.png',
    '.gif',
    '.webp',
    '.ogg',
    '.mp3',
    '.m4a',
    '.wav',
    '.aac',
    '.pdf'
  ].includes(ext);
}

function collectMediaPathHints(value: unknown, out: Set<string>, depth = 0): void {
  if (depth > 8 || value === null || value === undefined) return;

  if (typeof value === 'string') {
    if (!mayContainMediaPath(value)) return;
    for (const candidate of extractMediaPathCandidates(value)) {
      if (!hasSupportedOutboundMediaExt(candidate)) continue;
      out.add(candidate);
    }
    const parsed = tryParseJson(value);
    if (parsed !== null) {
      collectMediaPathHints(parsed, out, depth + 1);
    }
    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      collectMediaPathHints(item, out, depth + 1);
    }
    return;
  }

  if (!isRecord(value)) return;
  for (const nested of Object.values(value)) {
    collectMediaPathHints(nested, out, depth + 1);
  }
}

function extractMediaPathHintsFromEvent(event: AppServerEvent): string[] {
  const hints = new Set<string>();
  collectMediaPathHints(event.msg, hints);
  collectMediaPathHints(event.raw, hints);
  return Array.from(hints);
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

      if (name) {
        await ctx.reply(`已创建新会话（备注：${name}）。`);
      } else {
        await ctx.reply('已创建新会话。');
      }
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

      await ctx.reply('已切换会话。');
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

      await ctx.reply('已请求取消当前任务。');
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

      if (position > 1) {
        await ctx.reply(`已加入队列，前面还有 ${position - 1} 个任务。`);
      } else {
        await ctx.telegram.sendChatAction(chatId, 'typing');
      }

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

  private async resolveConversationForJob(chatId: number, conversationId: string): Promise<string> {
    try {
      await this.appServer.ensureConversationReady(conversationId);
      await this.appServer.ensureConversationListener(conversationId);
      return conversationId;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes('Conversation not found')) {
        throw error;
      }

      const created = await this.appServer.sessionNew();
      await this.appServer.ensureConversationListener(created.conversationId);
      await this.sessionManager.setActiveConversation(chatId, created.conversationId);
      await this.sessionManager.setActiveSession(chatId, created.conversationId);

      this.logger.warn(
        {
          chatId,
          staleConversationId: conversationId,
          replacementConversationId: created.conversationId
        },
        'active conversation not found; recreated automatically'
      );
      return created.conversationId;
    }
  }

  private async runJob(telegram: Telegram, job: Job): Promise<void> {
    const stopTyping = this.startTypingIndicator(telegram, job.chatId);
    try {
      const activeConversationId = await this.resolveConversationForJob(job.chatId, job.conversationId);
      if (activeConversationId !== job.conversationId) {
        await sendRawText(
          telegram,
          job.chatId,
          '检测到历史会话已失效，已自动创建新会话继续处理。',
          this.config.maxTelegramMsgLen,
          this.logger
        );
      }

      this.jobQueue.bindCurrentCanceler(async () => {
        await this.appServer.turnAbort(activeConversationId);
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
          `运行前检查失败：${health.message}`,
          this.config.maxTelegramMsgLen,
          this.logger
        );
        throw new Error(health.message);
      }

      let lastAgentSnapshot = '';
      const mediaPathHints = new Set<string>();
      const sentMediaPaths = new Set<string>();
      let lastForwardedAgentMessage = '';
      let streamForwardChain: Promise<void> = Promise.resolve();

      const queueForwardAgentMessage = (message: string): void => {
        const hintSnapshot = Array.from(mediaPathHints);
        streamForwardChain = streamForwardChain
          .then(async () => {
            await sendRichOutput(
              telegram,
              job.chatId,
              message,
              this.config.maxTelegramMsgLen,
              this.logger,
              {
                parseMode: 'HTML',
                cwd: this.config.codexAppServerCwd,
                pathPolicy: this.config.telegramMediaPathPolicy,
                imageSendMode: this.config.telegramImageSendMode,
                mediaPathHints: hintSnapshot,
                alreadySentMediaPaths: sentMediaPaths
              }
            );
          })
          .catch((error) => {
            this.logger.error(
              {
                chatId: job.chatId,
                conversationId: activeConversationId,
                error: error instanceof Error ? error.message : String(error)
              },
              'failed to forward intermediate agent message'
            );
          });
      };

      const onTurnEvent = (event: AppServerEvent): void => {
        const newlyDetected = extractMediaPathHintsFromEvent(event).filter((hint) => !mediaPathHints.has(hint));
        for (const hint of newlyDetected) {
          mediaPathHints.add(hint);
        }
        if (newlyDetected.length > 0) {
          this.logger.info(
            {
              chatId: job.chatId,
              conversationId: job.conversationId,
              eventType: event.eventType,
              newHintCount: newlyDetected.length,
              totalHintCount: mediaPathHints.size
            },
            'telegram media hint detected from turn event'
          );
        }

        switch (event.eventType) {
          case 'agent_message_delta': {
            const delta = typeof event.msg.delta === 'string' ? event.msg.delta : '';
            if (delta) {
              lastAgentSnapshot += delta;
            }
            break;
          }
          case 'agent_message': {
            const message = typeof event.msg.message === 'string' ? event.msg.message : '';
            if (!message) break;
            lastAgentSnapshot = message;
            if (message !== lastForwardedAgentMessage) {
              lastForwardedAgentMessage = message;
              this.logger.info(
                {
                  chatId: job.chatId,
                  conversationId: activeConversationId,
                  outputLength: message.length,
                  codexRawOutput: message
                },
                'codex raw intermediate output'
              );
              queueForwardAgentMessage(message);
            }
            break;
          }
          case 'stream_error': {
            const message = typeof event.msg.message === 'string' ? event.msg.message : '';
            if (message) {
              this.logger.warn({ message }, 'received stream_error event');
            }
            break;
          }
          default:
            break;
        }
      };

      await this.appServer.turnCreate(activeConversationId, job.userText);
      const result = await this.appServer.waitForTurnResult(
        activeConversationId,
        this.config.turnTimeoutMs,
        onTurnEvent
      );
      await streamForwardChain;
      const mediaPathHintList = Array.from(mediaPathHints);
      this.logTurnRawOutput(job, result, lastAgentSnapshot, mediaPathHintList);
      await this.sendTurnResult(
        telegram,
        job.chatId,
        result,
        lastAgentSnapshot,
        mediaPathHintList,
        lastForwardedAgentMessage,
        sentMediaPaths
      );
    } finally {
      stopTyping();
    }
  }

  private logTurnRawOutput(
    job: Job,
    result: TurnExecutionResult,
    fallbackOutput: string,
    mediaPathHints: string[]
  ): void {
    if (result.status === 'completed') {
      const resolved = resolveCompletedRawOutput(result, fallbackOutput);
      this.logger.info(
        {
          jobId: job.jobId,
          chatId: job.chatId,
          conversationId: job.conversationId,
          status: result.status,
          outputSource: resolved.source,
          outputLength: resolved.text.length,
          mediaHintCount: mediaPathHints.length,
          mediaHints: mediaPathHints.slice(0, 10),
          codexRawOutput: resolved.text
        },
        'codex raw completed output'
      );
      return;
    }

    this.logger.info(
      {
        jobId: job.jobId,
        chatId: job.chatId,
        conversationId: job.conversationId,
        status: result.status,
        reason: result.reason ?? null,
        outputLength: (result.output ?? '').length,
        mediaHintCount: mediaPathHints.length,
        mediaHints: mediaPathHints.slice(0, 10),
        codexRawOutput: result.output ?? ''
      },
      'codex raw non-completed output'
    );
  }

  private async sendTurnResult(
    telegram: Telegram,
    chatId: number,
    result: TurnExecutionResult,
    fallbackOutput: string,
    mediaPathHints: string[],
    lastForwardedAgentMessage: string,
    sentMediaPaths: Set<string>
  ): Promise<void> {
    switch (result.status) {
      case 'completed': {
        const finalText = resolveCompletedRawOutput(result, fallbackOutput).text;
        const shouldSkipText =
          finalText.trim().length > 0 &&
          finalText.trim() === lastForwardedAgentMessage.trim();

        if (shouldSkipText) {
          if (mediaPathHints.length > 0) {
            await sendRichOutput(
              telegram,
              chatId,
              '',
              this.config.maxTelegramMsgLen,
              this.logger,
              {
                parseMode: 'HTML',
                cwd: this.config.codexAppServerCwd,
                pathPolicy: this.config.telegramMediaPathPolicy,
                imageSendMode: this.config.telegramImageSendMode,
                mediaPathHints,
                alreadySentMediaPaths: sentMediaPaths
              }
            );
          }
          return;
        }

        await sendRichOutput(
          telegram,
          chatId,
          finalText,
          this.config.maxTelegramMsgLen,
          this.logger,
          {
            parseMode: 'HTML',
            cwd: this.config.codexAppServerCwd,
            pathPolicy: this.config.telegramMediaPathPolicy,
            imageSendMode: this.config.telegramImageSendMode,
            mediaPathHints,
            alreadySentMediaPaths: sentMediaPaths
          }
        );
        return;
      }
      case 'approval_requested': {
        const message = `当前请求需要手动审批，机器人模式已自动拒绝。\n原因：${formatFailureReason(result.reason)}`;
        await sendRawText(telegram, chatId, message, this.config.maxTelegramMsgLen, this.logger);
        return;
      }
      case 'aborted': {
        const message = `任务已中断：${formatFailureReason(result.reason ?? 'interrupted')}`;
        await sendRawText(telegram, chatId, message, this.config.maxTelegramMsgLen, this.logger);
        return;
      }
      case 'failed': {
        const usageLimitMessage = formatUsageLimitMessage(result.reason ?? '');
        if (usageLimitMessage) {
          await sendRawText(telegram, chatId, usageLimitMessage, this.config.maxTelegramMsgLen, this.logger);
          return;
        }
        const message = `任务执行失败：${formatFailureReason(result.reason ?? 'unknown error')}`;
        await sendRawText(telegram, chatId, message, this.config.maxTelegramMsgLen, this.logger);
        return;
      }
      default:
        return;
    }
  }

  private startTypingIndicator(telegram: Telegram, chatId: number): () => void {
    let stopped = false;
    let timer: NodeJS.Timeout | null = null;

    const tick = async (): Promise<void> => {
      if (stopped) return;

      try {
        await telegram.sendChatAction(chatId, 'typing');
      } catch (error) {
        this.logger.debug(
          { chatId, error: error instanceof Error ? error.message : String(error) },
          'failed to send typing action'
        );
      } finally {
        if (!stopped) {
          timer = setTimeout(() => {
            void tick();
          }, TYPING_ACTION_INTERVAL_MS);
        }
      }
    };

    void tick();

    return () => {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };
  }
}
