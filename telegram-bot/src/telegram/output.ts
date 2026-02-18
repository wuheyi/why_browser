import type { Logger } from 'pino';
import type { Telegram } from 'telegraf';

export function splitTelegramText(text: string, maxLen: number): string[] {
  if (text.length <= maxLen) return [text];

  const chunks: string[] = [];
  let remaining = text;

  while (remaining.length > maxLen) {
    let splitAt = remaining.lastIndexOf('\n', maxLen);
    if (splitAt <= 0) {
      splitAt = maxLen;
    }

    const part = remaining.slice(0, splitAt);
    chunks.push(part);
    remaining = remaining.slice(splitAt);

    if (remaining.startsWith('\n')) {
      remaining = remaining.slice(1);
    }
  }

  if (remaining.length > 0) {
    chunks.push(remaining);
  }

  return chunks;
}

export async function sendRawText(
  telegram: Telegram,
  chatId: number,
  text: string,
  maxLen: number,
  logger: Logger
): Promise<void> {
  const payload = text.length > 0 ? text : '[empty output]';
  const chunks = splitTelegramText(payload, maxLen);

  for (const [index, chunk] of chunks.entries()) {
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        await telegram.sendMessage(chatId, chunk);
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        logger.warn(
          {
            chatId,
            index,
            attempt,
            error: error instanceof Error ? error.message : String(error)
          },
          'failed to send telegram chunk'
        );
        await new Promise((resolve) => setTimeout(resolve, attempt * 300));
      }
    }

    if (lastError) {
      logger.error(
        {
          chatId,
          index,
          totalChunks: chunks.length,
          textLength: chunk.length,
          lastError: lastError instanceof Error ? lastError.message : String(lastError),
          raw: chunk
        },
        'permanently failed to send telegram chunk'
      );
      throw lastError instanceof Error ? lastError : new Error(String(lastError));
    }
  }
}

export class TelegramDeltaStreamer {
  private pending = '';
  private timer: NodeJS.Timeout | null = null;
  private closed = false;
  private chain: Promise<void> = Promise.resolve();
  private readonly flushIntervalMs: number;

  constructor(
    private readonly telegram: Telegram,
    private readonly chatId: number,
    private readonly maxLen: number,
    private readonly logger: Logger,
    flushIntervalMs = 900
  ) {
    this.flushIntervalMs = flushIntervalMs;
  }

  append(text: string): void {
    if (this.closed || !text) return;
    this.pending += text;
    this.scheduleFlush();
  }

  appendLine(line: string): void {
    if (!line) return;
    this.append(`${line}\n`);
  }

  private scheduleFlush(): void {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.flushIntervalMs);
  }

  async flush(): Promise<void> {
    if (this.closed && this.pending.length === 0) return;
    const payload = this.pending;
    if (!payload) return;
    this.pending = '';

    this.chain = this.chain
      .then(async () => {
        await sendRawText(this.telegram, this.chatId, payload, this.maxLen, this.logger);
      })
      .catch((error) => {
        this.logger.warn(
          { error: error instanceof Error ? error.message : String(error) },
          'stream flush failed'
        );
      });

    await this.chain;
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    await this.flush();
    await this.chain;
  }
}
