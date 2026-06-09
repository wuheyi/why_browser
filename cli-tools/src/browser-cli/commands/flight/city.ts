import cityCodesJson from '../../data/city-codes.cn.json' with { type: 'json' };
import { METRO_PREFERRED_CODES } from './types.js';
import type {
  CityCodeDataset,
  CityCodeRecord,
  NormalizedCityCodeRecord,
  RouteContext
} from './types.js';
import { normalizeAlias, safeString } from './utils.js';

export const cityCodeData = cityCodesJson as CityCodeDataset;
const rawCityRecords = Array.isArray(cityCodeData.records) ? cityCodeData.records : [];
const cityRecords = rawCityRecords
  .map(normalizeCityRecord)
  .filter((record) => record.iata.length === 3)
  .sort((a, b) => a.iata.localeCompare(b.iata));

const cityByIata = new Map<string, NormalizedCityCodeRecord>();
const cityByAlias = new Map<string, NormalizedCityCodeRecord[]>();

for (const record of cityRecords) {
  if (!cityByIata.has(record.iata)) {
    cityByIata.set(record.iata, record);
  } else {
    const existing = cityByIata.get(record.iata);
    if (existing && !existing.cityZh && record.cityZh) {
      cityByIata.set(record.iata, record);
    }
  }

  const aliases = new Set<string>();
  aliases.add(record.iata);
  if (record.cityZh) aliases.add(record.cityZh);
  if (record.cityEn) aliases.add(record.cityEn);
  for (const alias of record.aliases) aliases.add(alias);

  for (const alias of aliases) {
    const key = normalizeAlias(alias);
    if (!key) continue;
    const list = cityByAlias.get(key) || [];
    if (!list.some((item) => item.iata === record.iata)) {
      list.push(record);
      cityByAlias.set(key, list);
    }
  }
}

export function normalizeCityRecord(input: CityCodeRecord): NormalizedCityCodeRecord {
  const iata = safeString(input.iata).toUpperCase();
  const cityZh = safeString(input.city_zh);
  const cityEn = safeString(input.city_en);
  const airportEn = safeString(input.airport_en);
  const aliasesRaw = Array.isArray(input.aliases) ? input.aliases : [];
  const aliases = [...new Set(aliasesRaw.map((value) => safeString(value)).filter(Boolean))];
  return { iata, cityZh, cityEn, airportEn, aliases };
}

export function lookupByIata(iata: string): NormalizedCityCodeRecord | undefined {
  return cityByIata.get(iata.toUpperCase());
}

export function lookupByCity(input: string): NormalizedCityCodeRecord[] {
  const queryRaw = input.trim();
  const queryNorm = normalizeAlias(queryRaw);
  const candidates = cityByAlias.get(queryNorm) || [];

  const scored = candidates.map((record) => {
    let score = 0;
    if (normalizeAlias(record.cityZh) === queryNorm && queryNorm) score += 40;
    if (normalizeAlias(record.cityEn) === queryNorm && queryNorm) score += 30;
    if (record.aliases.some((alias) => normalizeAlias(alias) === queryNorm)) score += 20;
    if (normalizeAlias(record.iata) === queryNorm) score += 15;
    if (METRO_PREFERRED_CODES.has(record.iata)) score += 5;
    if (record.cityZh === queryRaw) score += 5;
    return { record, score };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.record.iata.localeCompare(b.record.iata);
  });

  return scored.map((item) => item.record);
}

export function buildRouteContext(fromIata: string, toIata: string, date: string): RouteContext {
  const fromInfo = lookupByIata(fromIata);
  const toInfo = lookupByIata(toIata);

  return {
    fromIata,
    toIata,
    date,
    fromCityZh: fromInfo?.cityZh || '',
    toCityZh: toInfo?.cityZh || '',
    fromCityName: fromInfo?.cityEn || fromIata,
    toCityName: toInfo?.cityEn || toIata
  };
}

export function formatCityRecord(record: NormalizedCityCodeRecord): Record<string, unknown> {
  return {
    iata: record.iata,
    city_zh: record.cityZh || null,
    city_en: record.cityEn || null,
    airport_en: record.airportEn || null,
    aliases: record.aliases
  };
}
