import type { Logger } from 'pino';
import type { Telegram } from 'telegraf';

export interface SendRawTextOptions {
  parseMode?: 'Markdown' | 'MarkdownV2' | 'HTML';
}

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

function looksLikeTableRow(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  return /[^\s|]/.test(trimmed);
}

function isTableSeparatorLine(line: string): boolean {
  return /^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(line.trim());
}

function parseTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((item) => item.trim());
}

function renderTableAsCodeBlock(rows: string[][]): string[] {
  const widthByColumn: number[] = [];
  for (const row of rows) {
    row.forEach((cell, index) => {
      widthByColumn[index] = Math.max(widthByColumn[index] ?? 0, cell.length);
    });
  }

  const alignedLines = rows.map((row) => {
    return row
      .map((cell, index) => cell.padEnd(widthByColumn[index] ?? cell.length, ' '))
      .join(' | ');
  });

  return ['```text', ...alignedLines, '```'];
}

function normalizeTelegramMarkdown(text: string): string {
  const normalized = text.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const output: string[] = [];

  let index = 0;
  while (index < lines.length) {
    const line = lines[index];

    const commandMatch = line.match(/^\s*-\s*(?:指令|command)\s*[:：]\s*(.*)$/i);
    if (commandMatch) {
      const commandParts: string[] = [];
      const first = commandMatch[1].trim();
      if (first) commandParts.push(first);

      let cursor = index + 1;
      while (cursor < lines.length && /^\s*--/.test(lines[cursor])) {
        commandParts.push(lines[cursor].trim());
        cursor += 1;
      }

      if (commandParts.length > 0) {
        output.push('- 指令:');
        output.push('```bash');
        output.push(commandParts.join(' '));
        output.push('```');
        index = cursor;
        continue;
      }
    }

    if (
      index + 1 < lines.length &&
      looksLikeTableRow(line) &&
      isTableSeparatorLine(lines[index + 1])
    ) {
      const tableRows: string[][] = [parseTableRow(line)];
      let cursor = index + 2;

      while (cursor < lines.length && looksLikeTableRow(lines[cursor])) {
        tableRows.push(parseTableRow(lines[cursor]));
        cursor += 1;
      }

      output.push(...renderTableAsCodeBlock(tableRows));
      index = cursor;
      continue;
    }

    const updatedLine = line.replace(/<((?:https?|tg):\/\/[^>\s]+)>/g, '$1');

    output.push(updatedLine);
    index += 1;
  }

  return output.join('\n');
}

function escapeMarkdownV2Text(text: string): string {
  return text.replace(/([_*\[\]()~`>#+\-=|{}.!\\])/g, '\\$1');
}

function escapeMarkdownV2Code(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/`/g, '\\`');
}

function escapeMarkdownV2Url(url: string): string {
  return url.replace(/\\/g, '\\\\').replace(/\)/g, '\\)');
}

function convertToMarkdownV2(text: string): string {
  const lines = text.split('\n');
  const output: string[] = [];
  let inCodeBlock = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      output.push(line);
      continue;
    }

    if (inCodeBlock) {
      output.push(escapeMarkdownV2Code(line));
      continue;
    }

    const urlRegex = /(?:https?|tg):\/\/[^\s<>()]+/g;
    let result = '';
    let cursor = 0;

    for (const match of line.matchAll(urlRegex)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      const url = match[0];

      if (start > cursor) {
        result += escapeMarkdownV2Text(line.slice(cursor, start));
      }

      const escapedUrl = escapeMarkdownV2Url(url);
      const escapedText = escapeMarkdownV2Text(url);
      result += `[${escapedText}](${escapedUrl})`;
      cursor = end;
    }

    if (cursor < line.length) {
      result += escapeMarkdownV2Text(line.slice(cursor));
    }

    output.push(result);
  }

  return output.join('\n');
}

function getErrorDescription(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;

  if (error && typeof error === 'object') {
    const maybeResponse = (error as { response?: { description?: unknown } }).response;
    const description = maybeResponse?.description;
    if (typeof description === 'string' && description) {
      return description;
    }
  }

  return String(error);
}

function isTelegramEntityParseError(error: unknown): boolean {
  const description = getErrorDescription(error).toLowerCase();
  return description.includes("can't parse entities");
}

export async function sendRawText(
  telegram: Telegram,
  chatId: number,
  text: string,
  maxLen: number,
  logger: Logger,
  options?: SendRawTextOptions
): Promise<void> {
  const payloadRaw = text.length > 0 ? text : '[empty output]';
  const payload = options?.parseMode === 'MarkdownV2'
    ? convertToMarkdownV2(normalizeTelegramMarkdown(payloadRaw))
    : payloadRaw;
  const chunks = splitTelegramText(payload, maxLen);
  const parseMode = options?.parseMode;

  for (const [index, chunk] of chunks.entries()) {
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        if (parseMode) {
          try {
            await telegram.sendMessage(chatId, chunk, { parse_mode: parseMode });
            lastError = null;
            break;
          } catch (parseError) {
            if (!isTelegramEntityParseError(parseError)) {
              throw parseError;
            }

            logger.warn(
              {
                chatId,
                index,
                parseMode,
                error: getErrorDescription(parseError)
              },
              'markdown render failed for chunk; fallback to plain text'
            );
            await telegram.sendMessage(chatId, chunk);
            lastError = null;
            break;
          }
        } else {
          await telegram.sendMessage(chatId, chunk);
        }
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        logger.warn(
          {
            chatId,
            index,
            attempt,
            error: getErrorDescription(error)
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
