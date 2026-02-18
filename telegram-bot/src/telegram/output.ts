import fs from 'node:fs';
import path from 'node:path';
import type { Logger } from 'pino';
import { Input, type Telegram } from 'telegraf';
import type { TelegramImageSendMode, TelegramMediaPathPolicy } from '../types.js';

export interface SendRawTextOptions {
  parseMode?: 'Markdown' | 'MarkdownV2' | 'HTML';
}

export interface SendRichOutputOptions extends SendRawTextOptions {
  cwd: string;
  pathPolicy: TelegramMediaPathPolicy;
  imageSendMode: TelegramImageSendMode;
  mediaPathHints?: string[];
  alreadySentMediaPaths?: Set<string>;
}

type TelegramMediaType = 'photo' | 'voice' | 'audio' | 'document';
type TelegramSendMethod = 'sendPhoto' | 'sendVoice' | 'sendAudio' | 'sendDocument';

interface ResolvedMediaCandidate {
  rawPath: string;
  resolvedPath: string;
  mediaType: TelegramMediaType;
}

interface MediaResolutionSummary {
  accepted: ResolvedMediaCandidate[];
  skippedByPolicy: number;
  missingFiles: number;
  invalidCandidates: number;
  missingCandidates: string[];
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

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function stripHtmlTags(text: string): string {
  return decodeHtmlEntities(text.replace(/<[^>]+>/g, ''));
}

function normalizeHtmlLikeToMarkdown(text: string): string {
  let output = text.replace(/\r\n/g, '\n');

  output = output.replace(/<\s*br\s*\/?\s*>/gi, '\n');
  output = output.replace(/<\s*\/\s*p\s*>/gi, '\n\n');
  output = output.replace(/<\s*p\b[^>]*>/gi, '');
  output = output.replace(/<\s*\/\s*div\s*>/gi, '\n');
  output = output.replace(/<\s*div\b[^>]*>/gi, '');
  output = output.replace(/<\s*\/?\s*ol\b[^>]*>/gi, '\n');
  output = output.replace(/<\s*\/?\s*ul\b[^>]*>/gi, '\n');
  output = output.replace(/<\s*li\b[^>]*>/gi, '- ');
  output = output.replace(/<\s*\/\s*li\s*>/gi, '\n');

  output = output.replace(/<\s*(?:strong|b)\b[^>]*>/gi, '**');
  output = output.replace(/<\s*\/\s*(?:strong|b)\s*>/gi, '**');
  output = output.replace(/<\s*(?:em|i)\b[^>]*>/gi, '_');
  output = output.replace(/<\s*\/\s*(?:em|i)\s*>/gi, '_');

  output = output.replace(/<\s*pre\b[^>]*>/gi, '\n```text\n');
  output = output.replace(/<\s*\/\s*pre\s*>/gi, '\n```\n');
  output = output.replace(/<\s*code\b[^>]*>/gi, '`');
  output = output.replace(/<\s*\/\s*code\s*>/gi, '`');

  output = output.replace(
    /<a\b[^>]*href\s*=\s*(['"])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi,
    (_match, _quote, url, label) => {
      const textLabel = stripHtmlTags(label).trim() || String(url);
      return `[${textLabel}](${String(url)})`;
    }
  );

  output = output.replace(/<[^>]+>/g, '');
  output = decodeHtmlEntities(output);

  return output
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeForTelegram(text: string): string {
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

    output.push(line.replace(/<((?:https?|tg):\/\/[^>\s]+)>/g, '$1'));
    index += 1;
  }

  return output.join('\n');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeHtmlAttr(text: string): string {
  return escapeHtml(text);
}

function applyInlineMarkdownToHtml(line: string): string {
  const placeholders: string[] = [];
  const hold = (html: string): string => {
    const id = placeholders.push(html) - 1;
    return `@@TGHTML${id}@@`;
  };

  let working = line;

  working = working.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, text, url) => {
    return hold(`<a href="${escapeHtmlAttr(url)}">${escapeHtml(text)}</a>`);
  });

  working = working.replace(/`([^`\n]+)`/g, (_m, code) => {
    return hold(`<code>${escapeHtml(code)}</code>`);
  });

  working = working.replace(/\*\*([^*\n]+)\*\*/g, (_m, bold) => {
    return hold(`<b>${escapeHtml(bold)}</b>`);
  });

  working = working.replace(/__([^_\n]+)__/g, (_m, bold) => {
    return hold(`<b>${escapeHtml(bold)}</b>`);
  });

  working = working.replace(/_([^_\n]+)_/g, (_m, italic) => {
    return hold(`<i>${escapeHtml(italic)}</i>`);
  });

  working = escapeHtml(working);

  working = working.replace(/(https?:\/\/[^\s<]+)/g, (url) => {
    return `<a href="${escapeHtmlAttr(url)}">${escapeHtml(url)}</a>`;
  });

  working = working.replace(/@@TGHTML(\d+)@@/g, (_m, idx) => {
    return placeholders[Number(idx)] ?? '';
  });

  return working;
}

function convertToTelegramHtml(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const output: string[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      if (!inCodeBlock) {
        inCodeBlock = true;
        codeLines = [];
      } else {
        output.push(`<pre>${escapeHtml(codeLines.join('\n'))}</pre>`);
        inCodeBlock = false;
        codeLines = [];
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(line);
      continue;
    }

    output.push(applyInlineMarkdownToHtml(line));
  }

  if (inCodeBlock) {
    output.push(`<pre>${escapeHtml(codeLines.join('\n'))}</pre>`);
  }

  return output.join('\n');
}

function htmlToPlainText(text: string): string {
  const withLinks = text.replace(
    /<a\b[^>]*href\s*=\s*(['"])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi,
    (_match, _quote, url, label) => {
      const title = stripHtmlTags(label).trim() || String(url);
      return `${title} (${String(url)})`;
    }
  );

  return stripHtmlTags(
    withLinks
      .replace(/<\s*br\s*\/?\s*>/gi, '\n')
      .replace(/<\s*\/\s*(?:p|div|li|ol|ul|pre)\s*>/gi, '\n')
  ).replace(/\n{3,}/g, '\n\n');
}

function normalizePathToken(raw: string): string {
  return raw.trim().replace(/^['"`]+|['"`]+$/g, '');
}

function looksLikeLocalPathToken(raw: string): boolean {
  const token = normalizePathToken(raw);
  if (!token) return false;
  if (/^(?:https?|tg):\/\//i.test(token)) return false;
  if (token.includes('://')) return false;
  if (!token.includes('/')) return false;
  if (token.includes('?') || token.includes('#')) return false;
  if (/[\[\]()<>{}]/.test(token)) return false;
  if (!/[A-Za-z0-9._-]+\.[A-Za-z0-9]{1,10}$/.test(token)) return false;

  if (!(token.startsWith('/') || token.startsWith('./') || token.startsWith('../'))) {
    const firstSegment = token.split('/')[0] ?? '';
    if (firstSegment.includes('.')) return false;
  }
  return true;
}

export function extractMediaPathCandidates(text: string): string[] {
  const extracted: string[] = [];
  const seen = new Set<string>();
  const push = (value: string): void => {
    const token = normalizePathToken(value);
    if (!looksLikeLocalPathToken(token)) return;
    if (seen.has(token)) return;
    seen.add(token);
    extracted.push(token);
  };

  text.replace(/!\[[^\]]*]\(([^)\n]+)\)/g, (_match, candidate: string) => {
    push(candidate);
    return _match;
  });

  text.replace(/`([^`\n]+)`/g, (_match, candidate: string) => {
    push(candidate);
    return _match;
  });

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const withoutPrefix = line.replace(/^(?:\d+\.\s+|[-*]\s+)/, '');
    const barePathPattern = /(?:^|[\s(])((?:\/|\.{1,2}\/|[A-Za-z0-9_-]+\/)[A-Za-z0-9._/-]*\.[A-Za-z0-9]{1,10})(?=$|[\s),，。:：;；!！?？])/g;
    for (const match of withoutPrefix.matchAll(barePathPattern)) {
      if (match[1]) {
        push(match[1]);
      }
    }
  }

  return extracted;
}

function mergeUniquePathCandidates(...candidateLists: string[][]): string[] {
  const merged: string[] = [];
  const seen = new Set<string>();
  for (const list of candidateLists) {
    for (const item of list) {
      const normalized = normalizePathToken(item);
      if (!looksLikeLocalPathToken(normalized)) continue;
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      merged.push(normalized);
    }
  }
  return merged;
}

function isPathWithin(baseDir: string, targetPath: string): boolean {
  const rel = path.relative(baseDir, targetPath);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function isPathAllowed(
  resolvedPath: string,
  cwd: string,
  policy: TelegramMediaPathPolicy
): boolean {
  const normalizedCwd = path.resolve(cwd);
  if (policy === 'absolute_any') {
    return path.isAbsolute(resolvedPath);
  }

  if (policy === 'workspace_only') {
    return isPathWithin(normalizedCwd, resolvedPath);
  }

  const artifactsRoot = path.resolve(normalizedCwd, 'artifacts');
  return isPathWithin(artifactsRoot, resolvedPath);
}

function detectMediaType(filePath: string): TelegramMediaType {
  const ext = path.extname(filePath).toLowerCase().replace(/^\./, '');
  if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) return 'photo';
  if (ext === 'ogg') return 'voice';
  if (['mp3', 'm4a', 'wav', 'aac'].includes(ext)) return 'audio';
  return 'document';
}

function resolveMediaCandidates(
  candidates: string[],
  cwd: string,
  pathPolicy: TelegramMediaPathPolicy
): MediaResolutionSummary {
  const accepted: ResolvedMediaCandidate[] = [];
  const dedupe = new Set<string>();
  let skippedByPolicy = 0;
  let missingFiles = 0;
  let invalidCandidates = 0;
  const missingCandidates: string[] = [];

  for (const candidate of candidates) {
    const normalized = normalizePathToken(candidate);
    const resolvedPath = path.isAbsolute(normalized)
      ? path.normalize(normalized)
      : path.resolve(cwd, normalized);

    if (!path.isAbsolute(resolvedPath)) {
      invalidCandidates += 1;
      continue;
    }

    if (!isPathAllowed(resolvedPath, cwd, pathPolicy)) {
      skippedByPolicy += 1;
      continue;
    }

    if (!fs.existsSync(resolvedPath)) {
      missingFiles += 1;
      missingCandidates.push(normalized);
      continue;
    }

    let stat: fs.Stats;
    try {
      stat = fs.statSync(resolvedPath);
    } catch {
      missingFiles += 1;
      missingCandidates.push(normalized);
      continue;
    }
    if (!stat.isFile()) {
      invalidCandidates += 1;
      continue;
    }

    if (dedupe.has(resolvedPath)) {
      continue;
    }
    dedupe.add(resolvedPath);

    accepted.push({
      rawPath: normalized,
      resolvedPath,
      mediaType: detectMediaType(resolvedPath)
    });
  }

  return { accepted, skippedByPolicy, missingFiles, invalidCandidates, missingCandidates };
}

function startsWithKnownPath(text: string, knownPaths: string[]): boolean {
  const firstToken = text.split(/\s+/)[0] ?? '';
  const normalizedFirst = normalizePathToken(firstToken).replace(/[，,:：。)\]]+$/g, '');
  if (knownPaths.includes(normalizedFirst)) return true;

  for (const known of knownPaths) {
    if (text === known) return true;
    if (text.startsWith(`${known} `)) return true;
    if (text.startsWith(`\`${known}\``)) return true;
    if (text.startsWith(`${known}：`)) return true;
    if (text.startsWith(`${known}:`)) return true;
    if (text.startsWith(`${known}，`)) return true;
    if (text.startsWith(`${known},`)) return true;
    if (text.startsWith(`${known}。`)) return true;
    if (text.startsWith(`${known}——`)) return true;
    if (text.startsWith(`${known}--`)) return true;
    if (text.startsWith(`${known})`)) return true;
  }
  return false;
}

function removeKnownPathFragments(line: string, knownPaths: string[]): string {
  let output = line;
  const sorted = [...knownPaths].sort((a, b) => b.length - a.length);
  for (const known of sorted) {
    if (!known) continue;
    output = output.split(known).join('');
  }
  return output
    .replace(/``+/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\(\s*\)/g, '')
    .replace(/^\s*[-*]\s*$/, '')
    .replace(/^\s*\d+\.\s*$/, '');
}

function cleanTextAfterMediaExtraction(text: string, knownPaths: string[]): string {
  let output = text;

  output = output.replace(/!\[[^\]]*]\(([^)\n]+)\)/g, (_match, candidate: string) => {
    const normalized = normalizePathToken(candidate);
    return knownPaths.includes(normalized) ? '' : _match;
  });

  const lines = output.split('\n');
  const kept: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (kept.length > 0 && kept[kept.length - 1] !== '') {
        kept.push('');
      }
      continue;
    }

    const withoutPrefix = trimmed.replace(/^(?:\d+\.\s+|[-*]\s+)/, '');
    if (startsWithKnownPath(withoutPrefix, knownPaths)) {
      continue;
    }

    const inlineCleaned = line.replace(/`([^`\n]+)`/g, (_match, candidate: string) => {
      const normalized = normalizePathToken(candidate);
      return knownPaths.includes(normalized) ? '' : _match;
    });
    const cleanedLine = removeKnownPathFragments(inlineCleaned, knownPaths).trim();
    if (!cleanedLine) continue;
    if (/^(?:[-*]|\d+\.)\s*$/.test(cleanedLine)) continue;
    kept.push(cleanedLine);
  }

  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

async function sendMediaByType(
  telegram: Telegram,
  chatId: number,
  mediaType: TelegramMediaType,
  filePath: string,
  imageSendMode: TelegramImageSendMode
): Promise<TelegramSendMethod> {
  switch (mediaType) {
    case 'photo': {
      if (imageSendMode === 'document') {
        await telegram.sendDocument(chatId, Input.fromLocalFile(filePath));
        return 'sendDocument';
      }
      await telegram.sendPhoto(chatId, Input.fromLocalFile(filePath));
      return 'sendPhoto';
    }
    case 'voice':
      await telegram.sendVoice(chatId, Input.fromLocalFile(filePath));
      return 'sendVoice';
    case 'audio':
      await telegram.sendAudio(chatId, Input.fromLocalFile(filePath));
      return 'sendAudio';
    default:
      await telegram.sendDocument(chatId, Input.fromLocalFile(filePath));
      return 'sendDocument';
  }
}

function getErrorDescription(error: unknown): string {
  if (error && typeof error === 'object') {
    const maybeResponse = (error as { response?: { description?: unknown } }).response;
    const description = maybeResponse?.description;
    if (typeof description === 'string' && description) {
      return description;
    }
  }

  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;

  return String(error);
}

function isTelegramEntityParseError(error: unknown): boolean {
  const description = getErrorDescription(error).toLowerCase();
  return description.includes("can't parse entities");
}

function buildSendOptions(parseMode?: SendRawTextOptions['parseMode']): {
  parse_mode?: SendRawTextOptions['parseMode'];
  disable_web_page_preview: boolean;
} {
  if (parseMode) {
    return { parse_mode: parseMode, disable_web_page_preview: true };
  }
  return { disable_web_page_preview: true };
}

export async function sendRichOutput(
  telegram: Telegram,
  chatId: number,
  text: string,
  maxLen: number,
  logger: Logger,
  options: SendRichOutputOptions
): Promise<void> {
  const payloadRaw = text.length > 0 ? text : '[empty output]';
  const extractedFromText = extractMediaPathCandidates(payloadRaw);
  const extractedFromHints = (options.mediaPathHints ?? []).flatMap((hint) => extractMediaPathCandidates(hint));
  const extractedCandidates = mergeUniquePathCandidates(extractedFromText, extractedFromHints);
  const resolution = resolveMediaCandidates(extractedCandidates, options.cwd, options.pathPolicy);

  logger.info(
    {
      chatId,
      pathPolicy: options.pathPolicy,
      textExtractedCount: extractedFromText.length,
      hintExtractedCount: extractedFromHints.length,
      extractedCount: extractedCandidates.length,
      acceptedCount: resolution.accepted.length,
      skippedByPolicy: resolution.skippedByPolicy,
      missingFiles: resolution.missingFiles,
      invalidCandidates: resolution.invalidCandidates
    },
    'telegram media extracted'
  );

  const failedFiles = resolution.missingCandidates.map((item) => path.basename(item));
  if (resolution.missingCandidates.length > 0) {
    logger.warn(
      {
        chatId,
        files: resolution.missingCandidates
      },
      'telegram media file missing'
    );
  }
  for (const media of resolution.accepted) {
    if (options.alreadySentMediaPaths?.has(media.resolvedPath)) {
      logger.debug(
        {
          chatId,
          filename: path.basename(media.resolvedPath),
          mediaType: media.mediaType
        },
        'telegram media skipped duplicate'
      );
      continue;
    }

    try {
      const sentMethod = await sendMediaByType(
        telegram,
        chatId,
        media.mediaType,
        media.resolvedPath,
        options.imageSendMode
      );
      logger.info(
        {
          chatId,
          mediaType: media.mediaType,
          filename: path.basename(media.resolvedPath),
          method: sentMethod
        },
        'telegram media sent'
      );
      options.alreadySentMediaPaths?.add(media.resolvedPath);
    } catch (error) {
      if (media.mediaType === 'photo' && options.imageSendMode === 'photo') {
        logger.warn(
          {
            chatId,
            filename: path.basename(media.resolvedPath),
            error: getErrorDescription(error)
          },
          'telegram media send failed; fallback to sendDocument'
        );
        try {
          const fallbackMethod = await sendMediaByType(
            telegram,
            chatId,
            'document',
            media.resolvedPath,
            options.imageSendMode
          );
          logger.info(
            {
              chatId,
              mediaType: 'document',
              filename: path.basename(media.resolvedPath),
              method: fallbackMethod
            },
            'telegram media sent'
          );
          options.alreadySentMediaPaths?.add(media.resolvedPath);
          continue;
        } catch (fallbackError) {
          logger.error(
            {
              chatId,
              filename: path.basename(media.resolvedPath),
              mediaType: media.mediaType,
              error: getErrorDescription(fallbackError)
            },
            'telegram media send failed'
          );
          failedFiles.push(path.basename(media.resolvedPath));
          continue;
        }
      }

      logger.error(
        {
          chatId,
          filename: path.basename(media.resolvedPath),
          mediaType: media.mediaType,
          error: getErrorDescription(error)
        },
        'telegram media send failed'
      );
      failedFiles.push(path.basename(media.resolvedPath));
    }
  }

  const knownPaths = Array.from(
    new Set([
      ...extractedCandidates.map((item) => normalizePathToken(item)),
      ...resolution.accepted.map((item) => item.resolvedPath)
    ])
  );

  let cleanedText = cleanTextAfterMediaExtraction(payloadRaw, knownPaths);
  const uniqueFailedFiles = Array.from(new Set(failedFiles));
  if (uniqueFailedFiles.length > 0) {
    const failedMessage = `以下文件发送失败：${uniqueFailedFiles.join(', ')}`;
    cleanedText = cleanedText ? `${cleanedText}\n\n${failedMessage}` : failedMessage;
  }

  if (cleanedText.length === 0) {
    if (resolution.accepted.length > 0) {
      return;
    }
    cleanedText = '[empty output]';
  }

  await sendRawText(telegram, chatId, cleanedText, maxLen, logger, {
    parseMode: options.parseMode
  });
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
  const parseMode = options?.parseMode;
  const normalized = normalizeForTelegram(normalizeHtmlLikeToMarkdown(payloadRaw));
  const sourceLimit = parseMode === 'HTML'
    ? Math.max(200, Math.min(maxLen - 50, Math.floor(maxLen * 0.6)))
    : maxLen;
  const sourceChunks = splitTelegramText(normalized, sourceLimit);

  for (const [index, sourceChunk] of sourceChunks.entries()) {
    let chunk = parseMode === 'HTML' ? convertToTelegramHtml(sourceChunk) : sourceChunk;
    let chunkParseMode = parseMode;
    let lastError: unknown = null;

    if (chunk.length > maxLen) {
      logger.warn(
        { chatId, index, chunkLength: chunk.length, maxLen },
        'formatted chunk too large; fallback to plain source chunk'
      );
      chunk = sourceChunk;
      chunkParseMode = undefined;
    }

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        if (chunkParseMode) {
          try {
            await telegram.sendMessage(chatId, chunk, buildSendOptions(chunkParseMode));
            lastError = null;
            break;
          } catch (parseError) {
            if (!isTelegramEntityParseError(parseError)) {
              throw parseError;
            }

            const fallbackText = chunkParseMode === 'HTML'
              ? htmlToPlainText(chunk)
              : sourceChunk;

            logger.warn(
              {
                chatId,
                index,
                chunkParseMode,
                error: getErrorDescription(parseError)
              },
              'formatted render failed for chunk; fallback to plain text'
            );
            await telegram.sendMessage(chatId, fallbackText || sourceChunk, buildSendOptions());
            lastError = null;
            break;
          }
        } else {
          await telegram.sendMessage(chatId, chunk, buildSendOptions());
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
          totalChunks: sourceChunks.length,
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
