import { ALL_PLATFORMS } from './types.js';
import type { FlightRefMatch, FlightResult, PlatformKey, RouteContext } from './types.js';

export function safeString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function normalizeAlias(input: string): string {
  return input.trim().toLowerCase().replace(/\s+/g, '');
}

export function normalizeComparableText(input: string): string {
  return input.replace(/\s+/g, '').toLowerCase();
}

export function normalizeFlightToken(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isValidFlightNo(value: string): boolean {
  const token = normalizeFlightToken(value);
  return /^[A-Z0-9]{3,8}$/.test(token);
}

export function extractRefFromSnapshotLine(line: string): string | null {
  const matched = line.match(/\[ref=@(e\d+)\]/i);
  return matched ? matched[1].toLowerCase() : null;
}

export function findFlightRefInSnapshot(snapshotText: string, flightNo: string): FlightRefMatch | null {
  const token = normalizeFlightToken(flightNo);
  if (!token) return null;

  const lines = snapshotText.split('\n');
  const anchorIndexes: number[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    if (normalizeFlightToken(lines[i]).includes(token)) {
      anchorIndexes.push(i);
    }
  }

  for (const anchor of anchorIndexes) {
    const directRef = extractRefFromSnapshotLine(lines[anchor]);
    if (directRef) {
      return {
        ref: directRef,
        line: lines[anchor],
        line_index: anchor,
        anchor_line_index: anchor,
        distance: 0
      };
    }

    for (let radius = 1; radius <= 20; radius += 1) {
      const indexes = [anchor - radius, anchor + radius];
      for (const idx of indexes) {
        if (idx < 0 || idx >= lines.length) continue;
        const ref = extractRefFromSnapshotLine(lines[idx]);
        if (!ref) continue;
        return {
          ref,
          line: lines[idx],
          line_index: idx,
          anchor_line_index: anchor,
          distance: Math.abs(idx - anchor)
        };
      }
    }
  }

  return null;
}

export function hasOrderedTokens(source: string, left: string, right: string): boolean {
  const s = normalizeComparableText(source);
  const l = normalizeComparableText(left);
  const r = normalizeComparableText(right);
  if (!l || !r) return false;

  const leftIdx = s.indexOf(l);
  if (leftIdx < 0) return false;

  const rightIdx = s.indexOf(r, leftIdx + l.length);
  return rightIdx >= 0;
}

export function assertJdRoute(meta: { title: string }, context: RouteContext): void {
  const fromName = context.fromCityZh || context.fromCityName || context.fromIata;
  const toName = context.toCityZh || context.toCityName || context.toIata;
  if (hasOrderedTokens(meta.title, fromName, toName)) return;
  throw new Error(`JD route mismatch: expected ${fromName}->${toName}, got title: ${meta.title}`);
}

export function isPlatformKey(input: string): input is PlatformKey {
  return ALL_PLATFORMS.includes(input as PlatformKey);
}

export function isValidIata(value: string): boolean {
  return /^[A-Za-z0-9]{3}$/.test(value);
}

export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime());
}

export function toDateKey(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [yearRaw, monthRaw, dayRaw] = value.split('-');
  const year = Number.parseInt(yearRaw, 10);
  const month = Number.parseInt(monthRaw, 10);
  const day = Number.parseInt(dayRaw, 10);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;

  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return year * 10_000 + month * 100 + day;
}

export function todayDateKey(): number {
  const now = new Date();
  return now.getFullYear() * 10_000 + (now.getMonth() + 1) * 100 + now.getDate();
}

export function isPastDate(value: string): boolean {
  const dateKey = toDateKey(value);
  if (dateKey === null) return false;
  return dateKey < todayDateKey();
}

export function todayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidTime(value: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(value)) return false;
  const [hours, minutes] = value.split(':').map((part) => Number.parseInt(part, 10));
  return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
}

export function toMinutes(value: string): number {
  if (!isValidTime(value)) return -1;
  const [hours, minutes] = value.split(':').map((part) => Number.parseInt(part, 10));
  return hours * 60 + minutes;
}

export function inWindow(time: string, start: string, end: string): boolean {
  const value = toMinutes(time);
  const startValue = toMinutes(start);
  const endValue = toMinutes(end);
  if (value < 0 || startValue < 0 || endValue < 0) return false;
  return value >= startValue && value <= endValue;
}

export function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sliceByToken(input: string, token: string): string[] {
  const positions: number[] = [];
  let index = input.indexOf(token);
  while (index !== -1) {
    positions.push(index);
    index = input.indexOf(token, index + token.length);
  }

  return positions.map((start, idx) => {
    const end = idx + 1 < positions.length ? positions[idx + 1] : input.length;
    return input.slice(start, end);
  });
}

export function dedupeFlights(rows: FlightResult[]): FlightResult[] {
  const map = new Map<string, FlightResult>();
  for (const row of rows) {
    const key = [
      row.platform,
      row.flight_no,
      row.departure_time,
      row.arrival_time,
      String(row.price_tax_included),
      row.currency,
      row.direct ? '1' : '0'
    ].join('|');

    const existing = map.get(key);
    if (!existing) {
      map.set(key, row);
      continue;
    }

    if (!existing.airline.trim() && row.airline.trim()) {
      map.set(key, row);
    }
  }
  return [...map.values()];
}

export function selectPlatforms(value: string): PlatformKey[] {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'all') return [...ALL_PLATFORMS];
  if (isPlatformKey(normalized)) return [normalized];
  throw new Error(`Invalid --platform value: ${value}`);
}

export function safePathToken(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, '_');
}
