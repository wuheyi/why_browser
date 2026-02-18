#!/usr/bin/env node

const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);
const WORKDIR = path.resolve(__dirname, '..');
const CLI_BIN = path.join(WORKDIR, 'cli-tools', 'bin', 'browser-cli.js');

const DEFAULT_INPUT = path.join(WORKDIR, 'artifacts', 'flight_tasks', 'hgh-bjs-2026-02-21-all.json');
const DEFAULT_OUTPUT_DIR = path.join(WORKDIR, 'artifacts', 'flight_tasks', 'top10-hgh-bjs-2026-02-21');

const PLATFORM_NAME = {
  qunar: '去哪儿',
  jd: '京东',
  ctrip: '携程',
  tongcheng: '同程',
  fliggy: '飞猪'
};

const BIG_AIRLINE_PREFIX = new Set(['CA', 'MU', 'CZ', 'HU', 'MF', 'ZH', 'SC', '3U', 'FM']);
const MEDIUM_AIRLINE_PREFIX = new Set(['JD', 'HO', 'EU', 'TV']);
const REGIONAL_AIRLINE_PREFIX = new Set(['KN', 'GJ', 'G5', 'GS', 'NS']);

const SCORE_WEIGHTS = {
  price: 0.4,
  duration: 0.2,
  departure_time: 0.15,
  airline_size: 0.25
};

function getArg(name, fallback) {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) return fallback;
  return value;
}

function htmlEscape(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function safeToken(value) {
  return String(value ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'na';
}

function toMinutes(hhmm) {
  const matched = String(hhmm).match(/^(\d{2}):(\d{2})$/);
  if (!matched) return NaN;
  const hour = Number.parseInt(matched[1], 10);
  const minute = Number.parseInt(matched[2], 10);
  return hour * 60 + minute;
}

function formatDuration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h${String(m).padStart(2, '0')}m`;
}

function flightDurationMinutes(departure, arrival) {
  const dep = toMinutes(departure);
  const arr = toMinutes(arrival);
  if (!Number.isFinite(dep) || !Number.isFinite(arr)) return 9999;
  let delta = arr - dep;
  if (delta <= 0) delta += 24 * 60;
  return delta;
}

function departureTimeScore(hhmm) {
  const m = toMinutes(hhmm);
  if (!Number.isFinite(m)) return 0;
  const preferredStart = 8 * 60;
  const preferredEnd = 20 * 60;
  if (m >= preferredStart && m <= preferredEnd) return 1;
  const gap = m < preferredStart ? preferredStart - m : m - preferredEnd;
  return Math.max(0, 1 - gap / 300);
}

function airlineTier(flightNo) {
  const prefix = String(flightNo || '').slice(0, 2).toUpperCase();
  if (BIG_AIRLINE_PREFIX.has(prefix)) {
    return { tier: '大型', score: 1 };
  }
  if (MEDIUM_AIRLINE_PREFIX.has(prefix)) {
    return { tier: '中型', score: 0.72 };
  }
  if (REGIONAL_AIRLINE_PREFIX.has(prefix)) {
    return { tier: '区域/低成本', score: 0.42 };
  }
  return { tier: '未知', score: 0.35 };
}

function normalizeInverse(value, minValue, maxValue) {
  if (!Number.isFinite(value)) return 0;
  if (!Number.isFinite(minValue) || !Number.isFinite(maxValue) || minValue === maxValue) return 1;
  return (maxValue - value) / (maxValue - minValue);
}

function formatPrice(value) {
  return `¥${Number(value).toLocaleString('zh-CN')}`;
}

function relativePath(fromFile, toFile) {
  return path.relative(path.dirname(fromFile), toFile).split(path.sep).join('/');
}

async function runBrowserCli(args, execTimeoutMs = 240000) {
  const { stdout, stderr } = await execFileAsync(process.execPath, [CLI_BIN, ...args], {
    cwd: WORKDIR,
    maxBuffer: 20 * 1024 * 1024,
    timeout: execTimeoutMs
  });

  const output = String(stdout || '').trim();
  if (!output) {
    throw new Error(stderr?.trim() || 'browser-cli returned empty output');
  }

  const lastLine = output.split('\n').filter(Boolean).at(-1);
  let parsed;
  try {
    parsed = JSON.parse(lastLine);
  } catch (error) {
    throw new Error(`failed to parse browser-cli output: ${lastLine}`);
  }
  if (!parsed?.success) {
    const errorText = parsed?.error || parsed?.message || String(stderr || '').trim() || 'unknown error';
    throw new Error(errorText);
  }
  return parsed.data;
}

function buildTopCandidates(rawResults) {
  const grouped = new Map();
  for (const row of rawResults) {
    const key = [row.flight_no, row.departure_time, row.arrival_time].join('|');
    const list = grouped.get(key) || [];
    list.push(row);
    grouped.set(key, list);
  }

  const uniqueFlights = [];
  for (const list of grouped.values()) {
    list.sort((a, b) => a.price_tax_included - b.price_tax_included);
    const cheapest = list[0];
    const offers = list
      .map((item) => ({
        platform: item.platform,
        platform_name: item.platform_name || PLATFORM_NAME[item.platform] || item.platform,
        price_tax_included: Number(item.price_tax_included)
      }))
      .sort((a, b) => a.price_tax_included - b.price_tax_included);

    uniqueFlights.push({
      platform: cheapest.platform,
      platform_name: cheapest.platform_name || PLATFORM_NAME[cheapest.platform] || cheapest.platform,
      airline: cheapest.airline || '',
      flight_no: cheapest.flight_no,
      departure_time: cheapest.departure_time,
      arrival_time: cheapest.arrival_time,
      price_tax_included: Number(cheapest.price_tax_included),
      currency: cheapest.currency || 'CNY',
      direct: Boolean(cheapest.direct),
      offers
    });
  }

  const durations = uniqueFlights.map((row) => flightDurationMinutes(row.departure_time, row.arrival_time));
  const prices = uniqueFlights.map((row) => row.price_tax_included);
  const minDuration = Math.min(...durations);
  const maxDuration = Math.max(...durations);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);

  for (const row of uniqueFlights) {
    const durationMinutes = flightDurationMinutes(row.departure_time, row.arrival_time);
    const depScore = departureTimeScore(row.departure_time);
    const tier = airlineTier(row.flight_no);
    const priceScore = normalizeInverse(row.price_tax_included, minPrice, maxPrice);
    const durationScore = normalizeInverse(durationMinutes, minDuration, maxDuration);

    const score =
      SCORE_WEIGHTS.price * priceScore +
      SCORE_WEIGHTS.duration * durationScore +
      SCORE_WEIGHTS.departure_time * depScore +
      SCORE_WEIGHTS.airline_size * tier.score;

    row.metrics = {
      price_score: Number(priceScore.toFixed(6)),
      duration_score: Number(durationScore.toFixed(6)),
      departure_time_score: Number(depScore.toFixed(6)),
      airline_size_score: Number(tier.score.toFixed(6)),
      airline_tier: tier.tier,
      duration_minutes: durationMinutes,
      cost_performance_score: Number((score * 100).toFixed(2))
    };

    row.price_advantage = row.offers.length > 1
      ? row.offers[1].price_tax_included - row.offers[0].price_tax_included
      : 0;
  }

  uniqueFlights.sort((a, b) => {
    if (b.metrics.cost_performance_score !== a.metrics.cost_performance_score) {
      return b.metrics.cost_performance_score - a.metrics.cost_performance_score;
    }
    if (a.price_tax_included !== b.price_tax_included) {
      return a.price_tax_included - b.price_tax_included;
    }
    return a.metrics.duration_minutes - b.metrics.duration_minutes;
  });

  return uniqueFlights;
}

async function captureScreenshots(topRows, shotDir, routeContext) {
  const shots = [];
  await fs.mkdir(shotDir, { recursive: true });

  for (let i = 0; i < topRows.length; i += 1) {
    const row = topRows[i];
    const shotFile = `${String(i + 1).padStart(2, '0')}-${safeToken(row.platform)}-${safeToken(row.flight_no)}-${safeToken(row.departure_time)}.png`;
    const shotPath = path.join(shotDir, shotFile);

    const argsCommon = [
      'flight', 'shot',
      '--platform', row.platform,
      '--flight-no', row.flight_no,
      '--from', routeContext.from,
      '--to', routeContext.to,
      '--date', routeContext.date,
      '--output', shotPath,
      '--wait-ms', '1200'
    ];

    try {
      const data = await runBrowserCli(['-t', '120000', ...argsCommon], 200000);
      shots.push({
        ok: true,
        retry: false,
        screenshot_path: data?.screenshot?.path || shotPath,
        locate: data?.locate || null,
        page: data?.page || null,
        warnings: data?.warnings || []
      });
      continue;
    } catch (firstError) {
      try {
        const data = await runBrowserCli([
          '-t', '140000',
          ...argsCommon,
          '--full-page',
          '--max-scrolls', '32',
          '--scroll-step', '1200'
        ], 240000);
        shots.push({
          ok: true,
          retry: true,
          screenshot_path: data?.screenshot?.path || shotPath,
          locate: data?.locate || null,
          page: data?.page || null,
          warnings: ['first attempt failed, succeeded with full-page retry', ...(data?.warnings || [])]
        });
      } catch (secondError) {
        shots.push({
          ok: false,
          retry: true,
          screenshot_path: shotPath,
          error: `${firstError instanceof Error ? firstError.message : String(firstError)} | retry: ${
            secondError instanceof Error ? secondError.message : String(secondError)
          }`
        });
      }
    }
  }

  return shots;
}

function renderHtmlReport({
  outputHtmlPath,
  route,
  generatedAt,
  sourcePath,
  sourceMtime,
  rawCount,
  uniqueCount,
  topRows,
  queryData,
  warnings
}) {
  const topTableRows = topRows
    .map((row, index) => `<tr>
      <td>${index + 1}</td>
      <td>${htmlEscape(row.platform_name)}</td>
      <td>${htmlEscape(row.airline)}</td>
      <td>${htmlEscape(row.flight_no)}</td>
      <td>${htmlEscape(row.departure_time)} - ${htmlEscape(row.arrival_time)}</td>
      <td>${formatDuration(row.metrics.duration_minutes)}</td>
      <td>${formatPrice(row.price_tax_included)}</td>
      <td>${htmlEscape(row.metrics.airline_tier)}</td>
      <td>${row.metrics.cost_performance_score}</td>
      <td>${row.price_advantage > 0 ? `便宜 ${formatPrice(row.price_advantage)}` : '-'}</td>
    </tr>`)
    .join('\n');

  const platformRows = Object.entries(queryData.platform_status || {})
    .map(([platform, status]) => {
      const platformName = PLATFORM_NAME[platform] || platform;
      const url = queryData.platform_result_urls?.[platform] || status.last_url || '';
      return `<tr>
        <td>${htmlEscape(platformName)}</td>
        <td>${status.success ? '<span class="badge ok">成功</span>' : '<span class="badge fail">失败</span>'}</td>
        <td>${status.parsed_flights ?? 0}</td>
        <td>${status.qualified_flights ?? 0}</td>
        <td>${htmlEscape(status.error || '-')}</td>
        <td class="mono">${url ? `<a href="${htmlEscape(url)}" target="_blank">${htmlEscape(url)}</a>` : '-'}</td>
      </tr>`;
    })
    .join('\n');

  const cards = topRows
    .map((row, index) => {
      const shot = row.screenshot || {};
      const shotRel = shot.ok ? relativePath(outputHtmlPath, shot.screenshot_path) : '';
      const offerLines = row.offers
        .map((offer) => `<li>${htmlEscape(offer.platform_name)}：${formatPrice(offer.price_tax_included)}</li>`)
        .join('');
      return `<div class="card">
        <h3>Top ${index + 1}: ${htmlEscape(row.flight_no)} ${htmlEscape(row.airline)}</h3>
        <p>${htmlEscape(row.departure_time)} - ${htmlEscape(row.arrival_time)}，${formatDuration(row.metrics.duration_minutes)}，${htmlEscape(row.platform_name)} ${formatPrice(row.price_tax_included)}，评分 <strong>${row.metrics.cost_performance_score}</strong></p>
        ${shot.ok
          ? `<img class="shot" src="${htmlEscape(shotRel)}" alt="${htmlEscape(row.flight_no)} 截图" />`
          : `<p class="shot-fail">截图失败：${htmlEscape(shot.error || '未知错误')}</p>`}
        <p class="mono">截图文件：${htmlEscape(shot.screenshot_path || '-')}</p>
        <p class="mono">页面：${htmlEscape(shot?.page?.url || '-')}</p>
        <p>全平台价格：</p>
        <ul>${offerLines}</ul>
      </div>`;
    })
    .join('\n');

  const warningRows = warnings.length
    ? `<ul>${warnings.map((item) => `<li>${htmlEscape(item)}</li>`).join('\n')}</ul>`
    : '<p>无</p>';

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>杭州-北京 2026-02-21 Top10 机票性价比报告</title>
  <style>
    :root {
      --bg: #f4f7fb;
      --card: #ffffff;
      --text: #14202b;
      --muted: #5f6f80;
      --line: #d8e1ea;
      --ok: #0f7b43;
      --fail: #b42318;
      --blue: #0a66c2;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      color: var(--text);
      background: linear-gradient(180deg, #e8f2ff 0%, var(--bg) 260px);
      font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
    }
    .wrap { max-width: 1320px; margin: 0 auto; padding: 24px 20px 56px; }
    h1 { margin: 0 0 8px; font-size: 30px; }
    h2 { margin: 26px 0 12px; font-size: 20px; }
    p { margin: 8px 0; color: var(--muted); }
    a { color: var(--blue); text-decoration: none; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px;
      margin-top: 14px;
    }
    .kpi {
      border: 1px solid var(--line);
      background: var(--card);
      border-radius: 12px;
      padding: 12px 14px;
    }
    .kpi .k { color: var(--muted); font-size: 13px; }
    .kpi .v { font-size: 24px; font-weight: 700; margin-top: 6px; }
    .badge {
      display: inline-block;
      border-radius: 999px;
      padding: 2px 8px;
      font-size: 12px;
      font-weight: 600;
    }
    .ok { color: var(--ok); background: #e8f7ef; }
    .fail { color: var(--fail); background: #fdeceb; }
    table {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid var(--line);
      background: var(--card);
      border-radius: 10px;
      overflow: hidden;
    }
    th, td {
      border-bottom: 1px solid var(--line);
      padding: 10px;
      text-align: left;
      vertical-align: top;
      font-size: 14px;
    }
    th { background: #f2f6fb; }
    tr:last-child td { border-bottom: none; }
    .mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      word-break: break-all;
    }
    .cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(360px, 1fr));
      gap: 12px;
    }
    .card {
      border: 1px solid var(--line);
      background: var(--card);
      border-radius: 12px;
      padding: 12px;
    }
    .card h3 { margin: 0 0 8px; font-size: 16px; }
    .shot {
      display: block;
      width: 100%;
      height: auto;
      border: 1px solid var(--line);
      border-radius: 8px;
      margin: 8px 0;
    }
    .shot-fail { color: var(--fail); }
    .hint {
      border: 1px solid #e3d3a2;
      background: #fff9eb;
      border-radius: 10px;
      padding: 10px 12px;
      color: #7a5311;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>杭州 → 北京 机票 Top10 性价比报告</h1>
    <p>日期：<strong>${htmlEscape(route.date)}</strong>，航线：<strong>${htmlEscape(route.from)} → ${htmlEscape(route.to)}</strong>（全平台 flight query 聚合后计算）。</p>
    <p>评分公式：<strong>价格 40%</strong> + <strong>时长 20%</strong> + <strong>起飞时间 15%</strong> + <strong>航司规模 25%</strong>。同一航班仅保留全平台最低价版本。</p>

    <div class="grid">
      <div class="kpi"><div class="k">原始候选报价数</div><div class="v">${rawCount}</div></div>
      <div class="kpi"><div class="k">去重后航班数</div><div class="v">${uniqueCount}</div></div>
      <div class="kpi"><div class="k">最终 Top10</div><div class="v">${topRows.length}</div></div>
      <div class="kpi"><div class="k">最低价（Top10 内）</div><div class="v">${formatPrice(Math.min(...topRows.map((item) => item.price_tax_included)))}</div></div>
    </div>

    <h2>Top10 总表</h2>
    <table>
      <thead>
        <tr>
          <th>排名</th>
          <th>平台</th>
          <th>航司</th>
          <th>航班号</th>
          <th>时刻</th>
          <th>时长</th>
          <th>价格</th>
          <th>航司规模</th>
          <th>综合分</th>
          <th>相对次低价优势</th>
        </tr>
      </thead>
      <tbody>${topTableRows}</tbody>
    </table>

    <h2>平台抓取状态</h2>
    <table>
      <thead>
        <tr>
          <th>平台</th>
          <th>状态</th>
          <th>解析条数</th>
          <th>过滤后条数</th>
          <th>错误信息</th>
          <th>结果页 URL</th>
        </tr>
      </thead>
      <tbody>${platformRows}</tbody>
    </table>

    <h2>告警与异常</h2>
    <div class="hint">${warningRows}</div>

    <h2>Top10 航班截图（逐条）</h2>
    <div class="cards">
      ${cards}
    </div>

    <h2>采集元数据</h2>
    <p class="mono">数据文件：${htmlEscape(sourcePath)}</p>
    <p class="mono">数据文件时间：${htmlEscape(sourceMtime.toISOString())}</p>
    <p class="mono">报告生成时间：${htmlEscape(generatedAt.toISOString())}</p>
  </div>
</body>
</html>`;
}

async function main() {
  const inputPath = path.resolve(getArg('--input', DEFAULT_INPUT));
  const outputDir = path.resolve(getArg('--output-dir', DEFAULT_OUTPUT_DIR));
  const topN = Number.parseInt(getArg('--top', '10'), 10);

  const rawText = await fs.readFile(inputPath, 'utf8');
  const rawJson = JSON.parse(rawText);
  if (!rawJson?.success || !rawJson?.data) {
    throw new Error(`Input file is not a successful flight query JSON: ${inputPath}`);
  }

  const queryData = rawJson.data;
  const route = {
    from: String(getArg('--from', queryData?.query?.from_iata || 'HGH')).toUpperCase(),
    to: String(getArg('--to', queryData?.query?.to_iata || 'BJS')).toUpperCase(),
    date: String(getArg('--date', queryData?.query?.date || '2026-02-21'))
  };

  const allResults = Array.isArray(queryData.results) ? queryData.results : [];
  if (!allResults.length) {
    throw new Error('No flight results found in input JSON.');
  }

  const ranked = buildTopCandidates(allResults);
  const topRows = ranked.slice(0, Math.max(1, topN));

  const shotDir = path.join(outputDir, 'screenshots');
  const shots = await captureScreenshots(topRows, shotDir, route);

  for (let i = 0; i < topRows.length; i += 1) {
    topRows[i].rank = i + 1;
    topRows[i].screenshot = shots[i];
  }

  const generatedAt = new Date();
  const sourceStat = await fs.stat(inputPath);

  await fs.mkdir(outputDir, { recursive: true });
  const outputJsonPath = path.join(outputDir, `${safeToken(route.from.toLowerCase())}-${safeToken(route.to.toLowerCase())}-${route.date}-top${topRows.length}.json`);
  const outputHtmlPath = path.join(outputDir, `${safeToken(route.from.toLowerCase())}-${safeToken(route.to.toLowerCase())}-${route.date}-top${topRows.length}-report.html`);

  const resultPayload = {
    generated_at: generatedAt.toISOString(),
    route,
    scoring: {
      note: 'score = 0.4*price + 0.2*duration + 0.15*departure_time + 0.25*airline_size',
      weights: SCORE_WEIGHTS
    },
    source_query_file: inputPath,
    source_query_time: sourceStat.mtime.toISOString(),
    raw_offer_count: allResults.length,
    unique_flight_count: ranked.length,
    top_count: topRows.length,
    platform_status: queryData.platform_status || {},
    platform_result_urls: queryData.platform_result_urls || {},
    warnings: queryData.warnings || [],
    top_flights: topRows
  };

  await fs.writeFile(outputJsonPath, `${JSON.stringify(resultPayload, null, 2)}\n`, 'utf8');

  const html = renderHtmlReport({
    outputHtmlPath,
    route,
    generatedAt,
    sourcePath: inputPath,
    sourceMtime: sourceStat.mtime,
    rawCount: allResults.length,
    uniqueCount: ranked.length,
    topRows,
    queryData,
    warnings: queryData.warnings || []
  });
  await fs.writeFile(outputHtmlPath, html, 'utf8');

  const summary = {
    input: inputPath,
    output_json: outputJsonPath,
    output_html: outputHtmlPath,
    top_count: topRows.length,
    screenshot_ok_count: shots.filter((item) => item.ok).length,
    screenshot_fail_count: shots.filter((item) => !item.ok).length
  };
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
