import { FLIGHT_SNAPSHOT_SELECTORS } from './types.js';
import type { FlightLocateResult, PlatformKey, SnapshotOptions } from './types.js';
import { pressKey, scrollDown, snapshot, waitMs } from './browserActions.js';
import { dismissFliggyNotifyPopup } from './domFlows.js';
import { findFlightRefInSnapshot, normalizeFlightToken, sliceByToken } from './utils.js';

export function findFliggyRowSelectorByFlight(html: string, flightNo: string): string | null {
  const token = normalizeFlightToken(flightNo);
  if (!token) return null;

  const segments = sliceByToken(html, 'class="flight-list-item');
  for (const segment of segments) {
    if (!normalizeFlightToken(segment).includes(token)) continue;
    const originNo = (segment.match(/data-origin-no="(\d+)"/) || [])[1];
    if (originNo) {
      return `.flight-list-item[data-origin-no="${originNo}"]`;
    }
  }

  return null;
}

export function findNthRowIndexByFlight(
  html: string,
  flightNo: string,
  segmentToken: string
): number | null {
  const token = normalizeFlightToken(flightNo);
  if (!token) return null;

  const segments = sliceByToken(html, segmentToken);
  for (let idx = 0; idx < segments.length; idx += 1) {
    if (!normalizeFlightToken(segments[idx]).includes(token)) continue;
    return idx + 1;
  }
  return null;
}

export function uniqueSelectors(selectors: string[]): string[] {
  return [...new Set(selectors.map((item) => item.trim()).filter(Boolean))];
}

export function findCtripRowSelectorsByFlight(html: string, flightNo: string): string[] {
  const token = normalizeFlightToken(flightNo);
  if (!token) return [];

  const selectors: string[] = [];
  const segments = sliceByToken(html, 'class="flight-item domestic"');
  for (const segment of segments) {
    if (!normalizeFlightToken(segment).includes(token)) continue;
    const airlineId = (segment.match(/id="(airlineName[^"]+)"/) || [])[1];
    const flightInfoId = (segment.match(/id="(flightInfo-[^"]+)"/) || [])[1];
    if (airlineId) selectors.push(`#${airlineId}`);
    if (flightInfoId) selectors.push(`#${flightInfoId}`);
    break;
  }

  const index = findNthRowIndexByFlight(html, flightNo, 'class="flight-item domestic"');
  if (index) {
    selectors.push(`.flight-list .flight-item.domestic:nth-of-type(${index})`);
    selectors.push(`.flight-item.domestic:nth-of-type(${index})`);
  }

  return uniqueSelectors(selectors);
}

export function findPlatformRowSelectorsByFlight(platform: PlatformKey, html: string, flightNo: string): string[] {
  if (!html.trim()) return [];
  if (platform === 'fliggy') {
    const fliggySelector = findFliggyRowSelectorByFlight(html, flightNo);
    return fliggySelector ? [fliggySelector] : [];
  }

  if (platform === 'ctrip') {
    return findCtripRowSelectorsByFlight(html, flightNo);
  }

  if (platform === 'tongcheng') {
    const index = findNthRowIndexByFlight(html, flightNo, 'class="flight-item"');
    if (!index) return [];
    return [
      `.dataListContainer .flight-item:nth-of-type(${index})`,
      `.flight-item:nth-of-type(${index})`
    ];
  }

  if (platform === 'qunar') {
    const index = findNthRowIndexByFlight(html, flightNo, '<div class="b-airfly"');
    if (!index) return [];
    return [
      `.m-airfly-lst .b-airfly:nth-of-type(${index})`,
      `.b-airfly:nth-of-type(${index})`
    ];
  }

  return [];
}

export async function locateFlightFromSnapshot(
  platform: PlatformKey,
  flightNo: string,
  maxScrolls: number,
  scrollStep: number
): Promise<FlightLocateResult> {
  const selectors = FLIGHT_SNAPSHOT_SELECTORS[platform] || [];
  let attempts = 0;

  const scanSnapshot = async (
    strategy: string,
    selector?: string,
    options: SnapshotOptions = {}
  ): Promise<FlightLocateResult | null> => {
    attempts += 1;
    try {
      const snap = await snapshot({
        fullPage: options.fullPage ?? true,
        interactive: options.interactive ?? true,
        compact: options.compact ?? true,
        depth: options.depth ?? 8,
        maxRefs: options.maxRefs ?? 500,
        maxChars: options.maxChars ?? 180000,
        selector: selector || options.selector || ''
      });
      const matched = findFlightRefInSnapshot(snap, flightNo);
      if (!matched) return null;
      return {
        ref: matched.ref,
        strategy,
        attempts,
        snapshot_selector: selector || undefined,
        anchor_line: snap.split('\n')[matched.anchor_line_index] || undefined,
        matched_line: matched.line
      };
    } catch {
      return null;
    }
  };

  for (const selector of selectors) {
    const found = await scanSnapshot(`selector-snapshot(${selector})`, selector, {
      fullPage: true,
      interactive: true,
      compact: true,
      maxRefs: 500,
      maxChars: 180000
    });
    if (found) return found;
  }

  const fullPageHit = await scanSnapshot('full-page snapshot', undefined, {
    fullPage: true,
    interactive: true,
    compact: true,
    maxRefs: 500,
    maxChars: 220000
  });
  if (fullPageHit) return fullPageHit;

  const broadHit = await scanSnapshot('broad snapshot (non-interactive)', undefined, {
    fullPage: true,
    interactive: false,
    compact: false,
    maxRefs: 600,
    maxChars: 220000
  });
  if (broadHit) return broadHit;

  try {
    await pressKey('Home');
    await waitMs(300);
  } catch {
    // Ignore and continue with viewport scanning.
  }

  for (let round = 0; round < maxScrolls; round += 1) {
    if (platform === 'fliggy' && round % 3 === 0) {
      await dismissFliggyNotifyPopup().catch(() => false);
    }

    const found = await scanSnapshot(`viewport-scan#${round + 1}`, undefined, {
      fullPage: false,
      interactive: true,
      compact: true,
      maxRefs: 220,
      maxChars: 70000
    });
    if (found) return found;

    if (round < maxScrolls - 1) {
      await scrollDown(scrollStep).catch(() => undefined);
      await waitMs(280).catch(() => undefined);
    }
  }

  return {
    strategy: 'not-found',
    attempts
  };
}
