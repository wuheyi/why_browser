interface DateParts {
  year: number;
  month: number;
  day: number;
}

interface JdTopDateEntry {
  ref: string;
  text: string;
  index: number;
  date?: string;
}

export function parseIsoDateParts(date: string): DateParts | null {
  const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
  return { year, month, day };
}

export function assertJdSelectedDate(date: string, snapshotText: string, html: string): void {
  const selected = extractSelectedJdTopDate(snapshotText, html, date);
  if (selected?.date === date) return;

  const selectedLabel = selected
    ? `${selected.date || '<unknown-date>'} from "${selected.text}"`
    : '<no selected JD date detected>';
  throw new Error(`JD date mismatch: expected ${date}, selected ${selectedLabel}`);
}

function extractSelectedJdTopDate(snapshotText: string, html: string, targetDate: string): JdTopDateEntry | null {
  const entries = inferJdTopStripDates(parseJdTopDateEntries(snapshotText), targetDate);
  if (!entries.length) return null;

  const selectedByStyle = entries.find((entry) => {
    const segment = getRefHtmlSegment(html, entry.ref);
    return /(?:r-jwli3a|r-l1r4hg|r-gexzle)/.test(segment);
  });
  if (selectedByStyle) return selectedByStyle;

  return extractSelectedJdTopDateFromHtml(html, targetDate);
}

function parseJdTopDateEntries(snapshotText: string): JdTopDateEntry[] {
  const entries: JdTopDateEntry[] = [];
  const lines = snapshotText.split('\n');

  for (const line of lines) {
    if (line.includes('更多 日期') || line.includes('更多日期')) break;

    const matched = line.match(/- generic "([^"]+)" \[ref=@(e\d+)\]/);
    if (!matched) continue;

    const text = matched[1].replace(/\s+/g, ' ').trim();
    if (!isJdTopDateText(text)) continue;
    entries.push({
      ref: matched[2],
      text,
      index: entries.length
    });
  }

  return entries;
}

function isJdTopDateText(text: string): boolean {
  if (!text) return false;
  if (/¥\s*\d+/.test(text) && /(?:今天|明天|后天|周[一二三四五六日天]|母亲节|父亲节|\d{1,2}[-月]\d{1,2})/.test(text)) {
    return true;
  }
  return /^(?:今天|明天|后天|周[一二三四五六日天]|母亲节|父亲节)\s+\d{1,2}(?:\s|$)/.test(text);
}

function inferJdTopStripDates(entries: JdTopDateEntry[], targetDate: string): JdTopDateEntry[] {
  if (!entries.length) return entries;

  const targetParts = parseIsoDateParts(targetDate);
  const explicit = entries
    .map((entry, index) => ({ entry, index, monthDay: extractMonthDay(entry.text) }))
    .find((item) => item.monthDay !== null);

  let anchorIndex = explicit?.index ?? -1;
  let anchorDate: Date | null = null;

  if (explicit?.monthDay && targetParts) {
    const monthDelta = explicit.monthDay.month - targetParts.month;
    const year = monthDelta > 6
      ? targetParts.year - 1
      : monthDelta < -6
        ? targetParts.year + 1
        : targetParts.year;
    anchorDate = makeUtcDate(year, explicit.monthDay.month, explicit.monthDay.day);
  }

  if (!anchorDate) {
    const todayIndex = entries.findIndex((entry) => entry.text.includes('今天'));
    if (todayIndex >= 0) {
      const now = new Date();
      anchorIndex = todayIndex;
      anchorDate = makeUtcDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
    }
  }

  if (!anchorDate || anchorIndex < 0) {
    return entries;
  }

  return entries.map((entry, index) => ({
    ...entry,
    date: formatDate(addDays(anchorDate, index - anchorIndex))
  }));
}

function extractMonthDay(text: string): { month: number; day: number } | null {
  const normalized = text.replace(/\s+/g, '');
  const dashed = normalized.match(/\b(\d{1,2})[-/.](\d{1,2})\b/);
  if (dashed) {
    return {
      month: Number.parseInt(dashed[1], 10),
      day: Number.parseInt(dashed[2], 10)
    };
  }

  const chinese = normalized.match(/(\d{1,2})月(\d{1,2})日?/);
  if (chinese) {
    return {
      month: Number.parseInt(chinese[1], 10),
      day: Number.parseInt(chinese[2], 10)
    };
  }

  return null;
}

function getRefHtmlSegment(html: string, ref: string): string {
  const marker = `data-da-ref="${ref}"`;
  const start = html.indexOf(marker);
  if (start < 0) return '';
  const tagStart = Math.max(0, html.lastIndexOf('<div', start));
  const next = html.indexOf('data-da-ref="', start + marker.length);
  return html.slice(tagStart, next < 0 ? tagStart + 4000 : next);
}

function extractSelectedJdTopDateFromHtml(html: string, targetDate: string): JdTopDateEntry | null {
  const targetParts = parseIsoDateParts(targetDate);
  if (!targetParts) return null;

  const selectedClassPattern = /(?:r-jwli3a|r-l1r4hg|r-gexzle)/g;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = selectedClassPattern.exec(html)) !== null) {
    const start = Math.max(0, match.index - 400);
    const segment = html.slice(start, match.index + 1400);
    const text = htmlSegmentToText(segment);
    if (!isJdTopDateText(text)) continue;

    const monthDay = extractMonthDay(text);
    if (!monthDay) continue;
    const date = formatDate(makeUtcDate(targetParts.year, monthDay.month, monthDay.day));
    return {
      ref: '',
      text,
      index: index++,
      date
    };
  }

  return null;
}

function htmlSegmentToText(segment: string): string {
  return [...segment.matchAll(/>([^<>]+)</g)]
    .map((item) => decodeHtmlText(item[1]))
    .map((text) => text.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeHtmlText(value: string): string {
  return value
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function makeUtcDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function formatDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
