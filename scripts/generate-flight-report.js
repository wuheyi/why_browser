#!/usr/bin/env node

const fs = require('node:fs/promises');
const path = require('node:path');

const WORKDIR = '/Users/aisha/Documents/code/browser-use-cli';
const ARTIFACT_DIR = path.join(WORKDIR, 'artifacts', 'flight_tasks');

const INPUTS = {
  outboundMain: path.join(ARTIFACT_DIR, 'hgh-bjs-2026-02-21.json'),
  outboundJdSupplement: path.join(ARTIFACT_DIR, 'hgh-bjs-2026-02-21-jd-only.json'),
  returnMain: path.join(ARTIFACT_DIR, 'bjs-hgh-2026-02-24.json')
};

const OUTPUT = path.join(
  ARTIFACT_DIR,
  'flight-price-analysis-hgh-bjs-2026-02-21_to_2026-02-24.html'
);

const PLATFORM_ORDER = ['ctrip', 'tongcheng', 'fliggy', 'qunar', 'jd'];
const PLATFORM_NAME = {
  ctrip: '携程',
  tongcheng: '同程',
  fliggy: '飞猪',
  qunar: '去哪儿',
  jd: '京东'
};

const MIN_REASONABLE_PRICE = 200;
const MAX_REASONABLE_PRICE = 4000;

function htmlEscape(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function flightKey(row) {
  return [
    row.platform,
    row.flight_no,
    row.departure_time,
    row.arrival_time,
    row.price_tax_included
  ].join('|');
}

function normalizeFlights(rows, legTag, sourceTag) {
  return rows.map((row) => ({
    leg: legTag,
    source: sourceTag,
    platform: row.platform,
    platform_name: row.platform_name || PLATFORM_NAME[row.platform] || row.platform,
    airline: row.airline || '',
    flight_no: row.flight_no,
    departure_time: row.departure_time,
    arrival_time: row.arrival_time,
    price: Number(row.price_tax_included),
    currency: row.currency || 'CNY',
    direct: Boolean(row.direct)
  }));
}

function dedupeFlights(rows) {
  const map = new Map();
  for (const row of rows) {
    map.set(flightKey(row), row);
  }
  return [...map.values()];
}

function isPriceReasonable(row) {
  return row.price >= MIN_REASONABLE_PRICE && row.price <= MAX_REASONABLE_PRICE;
}

function pickCheapestByPlatform(rows) {
  const grouped = new Map();
  for (const row of rows) {
    const list = grouped.get(row.platform) || [];
    list.push(row);
    grouped.set(row.platform, list);
  }
  const picked = [];
  for (const [platform, list] of grouped.entries()) {
    list.sort((a, b) => a.price - b.price || a.departure_time.localeCompare(b.departure_time));
    picked.push({ platform, flight: list[0] });
  }
  return picked.sort((a, b) => a.flight.price - b.flight.price);
}

function formatPrice(price) {
  return `¥${Number(price).toLocaleString('zh-CN')}`;
}

function formatFlight(row) {
  return `${htmlEscape(row.airline)} ${htmlEscape(row.flight_no)} ${htmlEscape(row.departure_time)}-${htmlEscape(row.arrival_time)} (${formatPrice(row.price)})`;
}

function statusBadge(ok) {
  return ok
    ? '<span class="badge badge-ok">成功</span>'
    : '<span class="badge badge-fail">失败</span>';
}

function toRowsHtml(rows) {
  return rows
    .map(
      (row) => `
      <tr>
        <td>${htmlEscape(row.platform_name)}</td>
        <td>${htmlEscape(row.airline)}</td>
        <td>${htmlEscape(row.flight_no)}</td>
        <td>${htmlEscape(row.departure_time)}</td>
        <td>${htmlEscape(row.arrival_time)}</td>
        <td>${formatPrice(row.price)}</td>
      </tr>`
    )
    .join('\n');
}

async function readJson(filePath) {
  const text = await fs.readFile(filePath, 'utf8');
  return JSON.parse(text);
}

async function fileMtime(filePath) {
  const stat = await fs.stat(filePath);
  return stat.mtime;
}

function relPath(targetPath) {
  return path.relative(path.dirname(OUTPUT), targetPath).split(path.sep).join('/');
}

function getEvidencePath(evidenceMap, platform, fallbackDate, from, to) {
  const entry = evidenceMap?.[platform];
  if (entry?.screenshot_path) return entry.screenshot_path;
  return path.join(ARTIFACT_DIR, 'evidence', `${from}-${to}-${fallbackDate}-${platform}-result.png`);
}

function getPlatformStatus(mainStatus, platform, supplementStatus) {
  if (platform === 'jd' && supplementStatus?.success) {
    return {
      ...supplementStatus,
      supplemented: true
    };
  }
  return {
    ...(mainStatus?.[platform] || {}),
    supplemented: false
  };
}

async function run() {
  const [outboundMain, outboundJdSupplement, returnMain] = await Promise.all([
    readJson(INPUTS.outboundMain),
    readJson(INPUTS.outboundJdSupplement),
    readJson(INPUTS.returnMain)
  ]);

  const [outboundMtime, outboundJdMtime, returnMtime] = await Promise.all([
    fileMtime(INPUTS.outboundMain),
    fileMtime(INPUTS.outboundJdSupplement),
    fileMtime(INPUTS.returnMain)
  ]);

  const outboundMainRows = normalizeFlights(outboundMain?.data?.results || [], '去程', '去程全平台');
  const outboundJdRows = normalizeFlights(outboundJdSupplement?.data?.results || [], '去程', '去程京东补抓')
    .filter((row) => row.platform === 'jd');
  const returnRows = normalizeFlights(returnMain?.data?.results || [], '返程', '返程全平台');

  const outboundAll = dedupeFlights([...outboundMainRows, ...outboundJdRows]).sort(
    (a, b) => a.price - b.price || a.departure_time.localeCompare(b.departure_time)
  );
  const returnAll = dedupeFlights(returnRows).sort(
    (a, b) => a.price - b.price || a.departure_time.localeCompare(b.departure_time)
  );

  const outboundAnomaly = outboundAll.filter((row) => !isPriceReasonable(row));
  const returnAnomaly = returnAll.filter((row) => !isPriceReasonable(row));
  const outboundFiltered = outboundAll.filter(isPriceReasonable);
  const returnFiltered = returnAll.filter(isPriceReasonable);

  if (!outboundFiltered.length || !returnFiltered.length) {
    throw new Error('Filtered result is empty. Cannot build recommendation.');
  }

  const bestOutbound = outboundFiltered[0];
  const bestReturn = returnFiltered[0];
  const cheapestCross = {
    out: bestOutbound,
    back: bestReturn,
    total: bestOutbound.price + bestReturn.price
  };

  const outboundByPlatform = pickCheapestByPlatform(outboundFiltered);
  const returnByPlatform = pickCheapestByPlatform(returnFiltered);
  const returnMap = new Map(returnByPlatform.map((item) => [item.platform, item.flight]));

  const samePlatformPlans = outboundByPlatform
    .map((item) => {
      const back = returnMap.get(item.platform);
      if (!back) return null;
      return {
        platform: item.platform,
        platform_name: item.flight.platform_name,
        out: item.flight,
        back,
        total: item.flight.price + back.price
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.total - b.total);

  const cheapestSame = samePlatformPlans[0];

  const allPlatformTotals = PLATFORM_ORDER.map((platform) => {
    const out = outboundByPlatform.find((item) => item.platform === platform)?.flight;
    const back = returnByPlatform.find((item) => item.platform === platform)?.flight;
    return {
      platform,
      platform_name: PLATFORM_NAME[platform] || platform,
      out,
      back,
      total: out && back ? out.price + back.price : null
    };
  });

  const outboundStatusMain = outboundMain?.data?.platform_status || {};
  const outboundStatusJd = outboundJdSupplement?.data?.platform_status?.jd;
  const returnStatusMain = returnMain?.data?.platform_status || {};

  const outboundUrls = outboundMain?.data?.platform_result_urls || {};
  const returnUrls = returnMain?.data?.platform_result_urls || {};

  const outboundEvidence = outboundMain?.data?.evidence || {};
  const outboundJdEvidence = outboundJdSupplement?.data?.evidence || {};
  const returnEvidence = returnMain?.data?.evidence || {};

  const evidenceCards = [];
  for (const platform of PLATFORM_ORDER) {
    const outPath =
      platform === 'jd'
        ? getEvidencePath(outboundJdEvidence, platform, '2026-02-21', 'HGH', 'BJS')
        : getEvidencePath(outboundEvidence, platform, '2026-02-21', 'HGH', 'BJS');
    const retPath = getEvidencePath(returnEvidence, platform, '2026-02-24', 'BJS', 'HGH');
    evidenceCards.push({
      platform,
      platform_name: PLATFORM_NAME[platform] || platform,
      outbound: outPath,
      return: retPath
    });
  }

  const outboundTopRows = outboundFiltered.slice(0, 12);
  const returnTopRows = returnFiltered.slice(0, 12);

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>杭州-北京往返机票比价报告 (2026-02-21 ~ 2026-02-24)</title>
  <style>
    :root {
      --bg: #f7f8fa;
      --card: #ffffff;
      --text: #17212b;
      --muted: #5b6b7a;
      --border: #dfe5eb;
      --primary: #0a66c2;
      --success: #146c43;
      --danger: #b42318;
      --warn: #a15c00;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
      color: var(--text);
      background: linear-gradient(180deg, #eef5ff 0%, var(--bg) 280px);
    }
    .wrap { max-width: 1280px; margin: 0 auto; padding: 28px 20px 56px; }
    h1 { margin: 0 0 8px; font-size: 30px; line-height: 1.2; }
    h2 { margin: 26px 0 12px; font-size: 20px; }
    p { margin: 8px 0; color: var(--muted); }
    a { color: var(--primary); text-decoration: none; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 12px;
    }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px 16px;
    }
    .k { color: var(--muted); font-size: 13px; margin-bottom: 6px; }
    .v { font-size: 20px; font-weight: 700; }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
    }
    .badge-ok { color: var(--success); background: #e8f7ef; }
    .badge-fail { color: var(--danger); background: #fdeceb; }
    .badge-warn { color: var(--warn); background: #fff4e5; }
    table {
      width: 100%;
      border-collapse: collapse;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 10px;
      overflow: hidden;
    }
    th, td {
      border-bottom: 1px solid var(--border);
      padding: 10px 10px;
      text-align: left;
      vertical-align: top;
      font-size: 14px;
    }
    th { background: #f5f7fa; color: #2d3a49; font-weight: 600; }
    tr:last-child td { border-bottom: none; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 12px; }
    .note {
      background: #fff9f0;
      border: 1px solid #f2d7a5;
      border-radius: 10px;
      padding: 10px 12px;
      color: #7a4b06;
      font-size: 13px;
    }
    .evidence-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
      gap: 12px;
    }
    .evidence-item {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 10px;
    }
    .evidence-item h3 { margin: 0 0 8px; font-size: 16px; }
    .shot { width: 100%; height: auto; border: 1px solid var(--border); border-radius: 8px; }
    .paths { margin-top: 8px; color: var(--muted); font-size: 12px; }
    .summary-list { margin: 0; padding-left: 18px; }
    .summary-list li { margin: 6px 0; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>杭州 ⇄ 北京 往返机票比价分析</h1>
    <p>行程: <strong>2026-02-21 去程（HGH→BJS）</strong>，<strong>2026-02-24 返程（BJS→HGH）</strong>；筛选条件: 直飞、非夜间（06:00-18:00）。</p>
    <p>数据来源: browser-cli flight query（全平台 + 京东去程补抓）。</p>

    <div class="grid">
      <div class="card">
        <div class="k">跨平台最低总价</div>
        <div class="v">${formatPrice(cheapestCross.total)}</div>
        <p>${formatFlight(cheapestCross.out)} + ${formatFlight(cheapestCross.back)}</p>
      </div>
      <div class="card">
        <div class="k">同平台最低总价</div>
        <div class="v">${formatPrice(cheapestSame.total)}</div>
        <p>${htmlEscape(cheapestSame.platform_name)}: ${formatFlight(cheapestSame.out)} + ${formatFlight(cheapestSame.back)}</p>
      </div>
      <div class="card">
        <div class="k">去程可用航班数（过滤后）</div>
        <div class="v">${outboundFiltered.length}</div>
        <p>原始 ${outboundAll.length}，异常价剔除 ${outboundAnomaly.length}</p>
      </div>
      <div class="card">
        <div class="k">返程可用航班数（过滤后）</div>
        <div class="v">${returnFiltered.length}</div>
        <p>原始 ${returnAll.length}，异常价剔除 ${returnAnomaly.length}</p>
      </div>
    </div>

    <h2>最佳方案结论</h2>
    <ul class="summary-list">
      <li><strong>方案 A（总价最低）</strong>: 去程 ${formatFlight(cheapestCross.out)}，返程 ${formatFlight(cheapestCross.back)}，总价 <strong>${formatPrice(cheapestCross.total)}</strong>。</li>
      <li><strong>方案 B（同平台最低）</strong>: ${htmlEscape(cheapestSame.platform_name)} 去返组合，总价 <strong>${formatPrice(cheapestSame.total)}</strong>。</li>
      <li>本次报告将 <strong>低于 ${formatPrice(MIN_REASONABLE_PRICE)}</strong> 的报价视为明显异常（采集页结构导致的误解析风险）并排除。</li>
    </ul>

    <h2>同平台总价对比</h2>
    <table>
      <thead>
        <tr>
          <th>平台</th>
          <th>去程最低</th>
          <th>返程最低</th>
          <th>往返总价</th>
        </tr>
      </thead>
      <tbody>
        ${allPlatformTotals.map((item) => {
          const total = item.total == null ? 'N/A' : formatPrice(item.total);
          return `<tr>
            <td>${htmlEscape(item.platform_name)}</td>
            <td>${item.out ? formatFlight(item.out) : '<span class="badge badge-fail">无有效数据</span>'}</td>
            <td>${item.back ? formatFlight(item.back) : '<span class="badge badge-fail">无有效数据</span>'}</td>
            <td>${total}</td>
          </tr>`;
        }).join('\n')}
      </tbody>
    </table>

    <h2>平台抓取状态与结果页</h2>
    <table>
      <thead>
        <tr>
          <th>平台</th>
          <th>去程状态</th>
          <th>返程状态</th>
          <th>去程结果页</th>
          <th>返程结果页</th>
        </tr>
      </thead>
      <tbody>
        ${PLATFORM_ORDER.map((platform) => {
          const outStatus = getPlatformStatus(outboundStatusMain, platform, outboundStatusJd);
          const retStatus = returnStatusMain[platform] || {};
          const outOk = Boolean(outStatus.success);
          const retOk = Boolean(retStatus.success);
          const outLabel = outStatus.supplemented
            ? `${statusBadge(outOk)} <span class="badge badge-warn">京东去程补抓</span>`
            : statusBadge(outOk);
          const retLabel = statusBadge(retOk);
          const outUrl = outboundUrls[platform] || outStatus.last_url || '';
          const retUrl = returnUrls[platform] || retStatus.last_url || '';
          return `<tr>
            <td>${htmlEscape(PLATFORM_NAME[platform] || platform)}</td>
            <td>${outLabel}</td>
            <td>${retLabel}</td>
            <td class="mono">${outUrl ? `<a href="${htmlEscape(outUrl)}" target="_blank">${htmlEscape(outUrl)}</a>` : '-'}</td>
            <td class="mono">${retUrl ? `<a href="${htmlEscape(retUrl)}" target="_blank">${htmlEscape(retUrl)}</a>` : '-'}</td>
          </tr>`;
        }).join('\n')}
      </tbody>
    </table>

    <h2>去程 Top 12（过滤后）</h2>
    <table>
      <thead>
        <tr>
          <th>平台</th>
          <th>航司</th>
          <th>航班号</th>
          <th>起飞</th>
          <th>到达</th>
          <th>价格</th>
        </tr>
      </thead>
      <tbody>${toRowsHtml(outboundTopRows)}</tbody>
    </table>

    <h2>返程 Top 12（过滤后）</h2>
    <table>
      <thead>
        <tr>
          <th>平台</th>
          <th>航司</th>
          <th>航班号</th>
          <th>起飞</th>
          <th>到达</th>
          <th>价格</th>
        </tr>
      </thead>
      <tbody>${toRowsHtml(returnTopRows)}</tbody>
    </table>

    <h2>证据截图（每平台去返程）</h2>
    <div class="evidence-grid">
      ${evidenceCards
        .map((item) => {
          const outRel = relPath(item.outbound);
          const retRel = relPath(item.return);
          return `<div class="evidence-item">
            <h3>${htmlEscape(item.platform_name)}</h3>
            <p>去程 (HGH→BJS)</p>
            <img class="shot" src="${htmlEscape(outRel)}" alt="${htmlEscape(item.platform_name)} 去程截图" />
            <p>返程 (BJS→HGH)</p>
            <img class="shot" src="${htmlEscape(retRel)}" alt="${htmlEscape(item.platform_name)} 返程截图" />
            <div class="paths mono">
              去程文件: ${htmlEscape(item.outbound)}<br/>
              返程文件: ${htmlEscape(item.return)}
            </div>
          </div>`;
        })
        .join('\n')}
    </div>

    <h2>采集文件</h2>
    <div class="note">
      去程全平台: <span class="mono">${htmlEscape(INPUTS.outboundMain)}</span>（${htmlEscape(outboundMtime.toISOString())}）<br/>
      去程京东补抓: <span class="mono">${htmlEscape(INPUTS.outboundJdSupplement)}</span>（${htmlEscape(outboundJdMtime.toISOString())}）<br/>
      返程全平台: <span class="mono">${htmlEscape(INPUTS.returnMain)}</span>（${htmlEscape(returnMtime.toISOString())}）<br/>
      报告生成时间: <span class="mono">${htmlEscape(new Date().toISOString())}</span>
    </div>
  </div>
</body>
</html>`;

  await fs.writeFile(OUTPUT, html, 'utf8');

  const summary = {
    output: OUTPUT,
    cheapest_cross_total: cheapestCross.total,
    cheapest_cross_plan: {
      outbound: {
        platform: cheapestCross.out.platform_name,
        flight_no: cheapestCross.out.flight_no,
        departure_time: cheapestCross.out.departure_time,
        arrival_time: cheapestCross.out.arrival_time,
        price: cheapestCross.out.price
      },
      return: {
        platform: cheapestCross.back.platform_name,
        flight_no: cheapestCross.back.flight_no,
        departure_time: cheapestCross.back.departure_time,
        arrival_time: cheapestCross.back.arrival_time,
        price: cheapestCross.back.price
      }
    },
    cheapest_same_platform_total: cheapestSame.total,
    cheapest_same_platform: cheapestSame.platform_name
  };

  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

run().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
