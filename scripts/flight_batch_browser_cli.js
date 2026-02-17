#!/usr/bin/env node

const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const OUTPUT_DIR = path.join(process.cwd(), "artifacts", "flight_tasks");
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

const CITY_META = {
  杭州: { iata: "HGH", qunar: "杭州" },
  南京: { iata: "NKG", qunar: "南京" },
  上海: { iata: "SHA", qunar: "上海" },
  武汉: { iata: "WUH", qunar: "武汉" },
  西安: { iata: "XIY", qunar: "西安", fliggy: "SIA" },
  成都: { iata: "CTU", qunar: "成都" },
  重庆: { iata: "CKG", qunar: "重庆" },
  广州: { iata: "CAN", qunar: "广州" },
  北京: { iata: "BJS", qunar: "北京" },
  深圳: { iata: "SZX", qunar: "深圳" },
  银川: { iata: "INC", qunar: "银川" },
};

const TASKS = [
  { id: 1, from: "杭州", to: "银川", date: "2026-02-21", timeStart: "06:00", timeEnd: "09:00" },
  { id: 2, from: "南京", to: "银川", date: "2026-02-23", timeStart: "07:00", timeEnd: "11:00" },
  { id: 3, from: "上海", to: "银川", date: "2026-02-25", timeStart: "08:00", timeEnd: "12:00" },
  { id: 4, from: "武汉", to: "银川", date: "2026-02-27", timeStart: "09:00", timeEnd: "13:00" },
  { id: 5, from: "西安", to: "银川", date: "2026-03-01", timeStart: "10:00", timeEnd: "14:00" },
  { id: 6, from: "成都", to: "银川", date: "2026-03-04", timeStart: "11:00", timeEnd: "15:00" },
  { id: 7, from: "重庆", to: "银川", date: "2026-03-07", timeStart: "12:00", timeEnd: "16:00" },
  { id: 8, from: "广州", to: "银川", date: "2026-03-10", timeStart: "13:00", timeEnd: "17:00" },
  { id: 9, from: "北京", to: "银川", date: "2026-03-13", timeStart: "14:00", timeEnd: "18:00" },
  { id: 10, from: "深圳", to: "银川", date: "2026-03-16", timeStart: "15:00", timeEnd: "19:00" },
];

function runBrowserCli(args, timeout = 120000) {
  const out = execFileSync("browser-cli", args, {
    encoding: "utf8",
    maxBuffer: 100 * 1024 * 1024,
    timeout,
  });
  const lines = out
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  const last = lines[lines.length - 1];
  let parsed;
  try {
    parsed = JSON.parse(last);
  } catch (e) {
    throw new Error(`Invalid JSON for browser-cli ${args.join(" ")}: ${last.slice(0, 200)}`);
  }
  if (!parsed.success) {
    throw new Error(parsed.error || `browser-cli failed: ${args.join(" ")}`);
  }
  return parsed.data;
}

function navigate(url) {
  return runBrowserCli(["navigate", url], 120000);
}

function waitMs(ms) {
  return runBrowserCli(["wait", "--ms", String(ms)], Math.max(60000, ms + 5000));
}

function snapshot(opts = {}) {
  const args = ["snapshot"];
  if (opts.fullPage) args.push("--full-page");
  if (opts.noInteractive) args.push("--no-interactive");
  if (opts.noCompact) args.push("--no-compact");
  if (opts.maxChars) args.push("--max-chars", String(opts.maxChars));
  if (opts.maxRefs) args.push("--max-refs", String(opts.maxRefs));
  if (opts.selector) args.push("--selector", opts.selector);
  return runBrowserCli(args, 120000);
}

function click(refOrSelector) {
  return runBrowserCli(["click", refOrSelector], 120000);
}

function fill(refOrSelector, text) {
  return runBrowserCli(["fill", refOrSelector, text], 120000);
}

function getUrl() {
  return runBrowserCli(["get-url"]).url;
}

function getTitle() {
  return runBrowserCli(["get-title"]).title;
}

function getCount(selector) {
  return runBrowserCli(["get-count", selector]).count || 0;
}

function getHtml(selector, outer = true) {
  const args = ["get-html", selector];
  if (outer) args.push("--outer");
  return runBrowserCli(args, 120000).html || "";
}

function getText(selector) {
  return runBrowserCli(["get-text", selector], 120000).text || "";
}

function toMinutes(hhmm) {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return -1;
  return Number(m[1]) * 60 + Number(m[2]);
}

function inWindow(hhmm, start, end) {
  const t = toMinutes(hhmm);
  return t >= toMinutes(start) && t <= toMinutes(end);
}

function stripTags(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function sliceByToken(input, token) {
  const positions = [];
  let idx = input.indexOf(token);
  while (idx !== -1) {
    positions.push(idx);
    idx = input.indexOf(token, idx + token.length);
  }
  return positions.map((start, i) => {
    const end = i + 1 < positions.length ? positions[i + 1] : input.length;
    return input.slice(start, end);
  });
}

function uniqBy(flights) {
  const map = new Map();
  for (const f of flights) {
    const key = `${f.platform}|${f.flightNo}|${f.depTime}|${f.arrTime}`;
    if (!map.has(key) || map.get(key).price > f.price) map.set(key, f);
  }
  return [...map.values()];
}

function parseCtrip(html) {
  const rows = [];
  const segs = sliceByToken(html, '<div class="flight-item domestic');
  for (const seg of segs) {
    const flightNo = (seg.match(/\b([A-Z]{2}\d{3,4})\b/) || [])[1];
    const times = [...seg.matchAll(/<div class="time">(\d{2}:\d{2})/g)].map((m) => m[1]);
    const price = Number((seg.match(/<dfn>¥<\/dfn>(\d+)/) || [])[1]);
    const airline =
      (seg.match(/airlineName[^>]*>([^<]+)/) || [])[1] ||
      (seg.match(/alt="([^"]+)"/) || [])[1] ||
      "";
    const segText = stripTags(seg);
    const direct = !/(arrow-transfer|transfer-duration|transfer-city|经停|中转|通程)/i.test(
      seg + segText
    );
    if (flightNo && times.length >= 2 && Number.isFinite(price)) {
      rows.push({
        platform: "携程",
        airline: airline.trim(),
        flightNo,
        depTime: times[0],
        arrTime: times[1],
        price,
        direct,
      });
    }
  }
  return uniqBy(rows);
}

function parseLy(html) {
  const rows = [];
  const segs = sliceByToken(html, 'class="flight-item"');
  for (const seg of segs) {
    if (!seg.includes("flight-item-name")) continue;
    const flightTitle =
      (seg.match(/class="flight-item-name"[^>]*>([^<]+)/) || [])[1] || "";
    const flightNo = (flightTitle.match(/\b([A-Z]{2}\d{3,4})\b/) || [])[1];
    const times = [...seg.matchAll(/<strong[^>]*>(\d{2}:\d{2})<\/strong>/g)].map((m) => m[1]);
    const price = Number((seg.match(/¥\s*(\d+)/) || [])[1]);
    const direct = !/(经停|中转|转机)/.test(stripTags(seg));
    if (flightNo && times.length >= 2 && Number.isFinite(price)) {
      rows.push({
        platform: "同程",
        airline: flightTitle.replace(flightNo, "").trim(),
        flightNo,
        depTime: times[0],
        arrTime: times[1],
        price,
        direct,
      });
    }
  }
  return uniqBy(rows);
}

function parseFliggy(html) {
  const rows = [];
  const segs = sliceByToken(html, '<div class="flight-list-item clearfix J_FlightItem');
  for (const seg of segs) {
    const flightNo = (seg.match(/\b([A-Z]{2}\d{3,4})\b/) || [])[1];
    const times = [...seg.matchAll(/\b(\d{2}:\d{2})\b/g)].map((m) => m[1]);
    const price = Number((seg.match(/class="J_FlightListPrice">(\d+)</) || [])[1]);
    const airlineText = (seg.match(/class="J_line J_TestFlight">([^<]+)</) || [])[1] || "";
    const segText = stripTags(seg);
    const direct = !/(transferItem|经停|中转|转机|中转组合)/.test(seg + segText);
    if (flightNo && times.length >= 2 && Number.isFinite(price)) {
      rows.push({
        platform: "飞猪",
        airline: airlineText.replace(flightNo, "").trim(),
        flightNo,
        depTime: times[0],
        arrTime: times[1],
        price,
        direct,
      });
    }
  }
  return uniqBy(rows);
}

function parseQunar(html) {
  const rows = [];
  const segs = sliceByToken(html, '<div class="b-airfly"');
  for (const seg of segs) {
    const flightNo =
      (seg.match(/<span class="n"[^>]*>([A-Z]{2}\d{3,4})<\/span>/) || [])[1] ||
      (seg.match(/\b([A-Z]{2}\d{3,4})\b/) || [])[1];
    const times = [...seg.matchAll(/<h2[^>]*>(\d{2}:\d{2})<\/h2>/g)].map((m) => m[1]);
    const price =
      Number((seg.match(/aria-label="报价：(\d+)元/) || [])[1]) ||
      Number((seg.match(/class="fix_price" title="(\d+)"/) || [])[1]);
    const airline = (seg.match(/class="air-logo"[^>]*title="([^"]+)"/) || [])[1] || "";
    const segText = stripTags(seg);
    const direct = !/(经停|中转|转机|转\s*[A-Za-z\u4e00-\u9fa5]{1,8}|停留\d+小时|转机时间)/.test(
      segText
    );
    if (flightNo && times.length >= 2 && Number.isFinite(price)) {
      rows.push({
        platform: "去哪儿",
        airline: airline.trim(),
        flightNo,
        depTime: times[0],
        arrTime: times[1],
        price,
        direct,
      });
    }
  }
  return uniqBy(rows);
}

function parseJdFromSnapshot(snapshotText) {
  const rows = [];
  const lines = snapshotText.split("\n");
  for (const line of lines) {
    const m = line.match(/- generic "([^"]+)" \[ref=@e\d+\]/);
    if (!m) continue;
    const text = m[1];
    if (!/[A-Z]{2}\d{3,4}/.test(text)) continue;
    const times = [...text.matchAll(/\b(\d{2}:\d{2})\b/g)].map((x) => x[1]);
    if (times.length < 2) continue;
    const flightNo = (text.match(/\b([A-Z]{2}\d{3,4})\b/) || [])[1];
    if (!flightNo) continue;
    const prices = [...text.matchAll(/¥\s*(\d+)/g)].map((x) => Number(x[1]));
    if (!prices.length) continue;
    const price = prices[prices.length - 1];
    const direct = !/(经停|中转|转机)/.test(text);
    const airlineMatch = text.match(/已省\s*\d+\s*([^\s]+?)([A-Z]{2}\d{3,4})/);
    const airline = airlineMatch ? airlineMatch[1] : "";
    rows.push({
      platform: "京东",
      airline: airline.trim(),
      flightNo,
      depTime: times[0],
      arrTime: times[1],
      price,
      direct,
    });
  }
  return uniqBy(rows);
}

function findRefFromSnapshot(snapshotText, predicate) {
  const lines = snapshotText.split("\n");
  for (const line of lines) {
    if (!line.includes("[ref=@")) continue;
    if (!predicate(line)) continue;
    const ref = (line.match(/\[ref=@(e\d+)\]/) || [])[1];
    if (ref) return ref;
  }
  return null;
}

function findRefByGenericText(snapshotText, textMatcher) {
  return findRefFromSnapshot(snapshotText, (line) => {
    const m = line.match(/- generic "([^"]+)" \[ref=@e\d+\]/);
    if (!m) return false;
    return textMatcher(m[1], line);
  });
}

function pickJdDateRef(date, snapshotText) {
  const targetTextByDate = {
    "2026-02-21": "休 21",
    "2026-02-23": "休 23",
    "2026-02-25": "25",
    "2026-02-27": "27",
    "2026-03-01": "1",
    "2026-03-04": "4",
    "2026-03-07": "7",
    "2026-03-10": "10",
    "2026-03-13": "13",
    "2026-03-16": "16",
  };
  const token = targetTextByDate[date];
  if (!token) return null;
  const lines = snapshotText.split("\n");
  for (const line of lines) {
    const m = line.match(/- generic "([^"]+)" \[ref=@(e\d+)\]/);
    if (!m) continue;
    const text = m[1];
    const isNth = line.includes("[nth=");
    if (isNth) continue;
    if (token.startsWith("休 ")) {
      if (text.includes(token)) return m[2];
      continue;
    }
    if (text === token) return m[2];
    if (text.endsWith(` ${token}`)) return m[2];
  }
  return null;
}

function attemptWithRetries(name, attemptFns) {
  const attemptLogs = [];
  for (let i = 0; i < attemptFns.length; i += 1) {
    const attemptNo = i + 1;
    try {
      const result = attemptFns[i]();
      const flights = uniqBy(result.flights || []);
      attemptLogs.push({
        attempt: attemptNo,
        ok: true,
        method: result.method,
        url: result.url || "",
        title: result.title || "",
        flights: flights.length,
      });
      if (flights.length > 0) {
        return { ok: true, flights, logs: attemptLogs };
      }
      attemptLogs[attemptLogs.length - 1].ok = false;
      attemptLogs[attemptLogs.length - 1].error = "No flights parsed";
    } catch (e) {
      attemptLogs.push({
        attempt: attemptNo,
        ok: false,
        error: e.message,
      });
    }
  }
  return { ok: false, flights: [], logs: attemptLogs };
}

function fetchCtrip(task) {
  const from = CITY_META[task.from].iata.toLowerCase();
  const to = CITY_META[task.to].iata.toLowerCase();
  const url = `https://flights.ctrip.com/online/list/oneway-${from}-${to}?depdate=${task.date}`;
  return attemptWithRetries("携程", [
    () => {
      navigate(url);
      waitMs(6500);
      let html = "";
      try {
        html = getHtml(".flight-list", true);
      } catch (_) {
        html = getHtml("body", true);
      }
      return {
        method: "result-url + .flight-list",
        url: getUrl(),
        title: getTitle(),
        flights: parseCtrip(html),
      };
    },
    () => {
      navigate(url);
      waitMs(3000);
      snapshot({ fullPage: true, maxChars: 120000, maxRefs: 400, noInteractive: true, noCompact: true });
      const html = getHtml("body", true);
      return {
        method: "retry1 body-wide",
        url: getUrl(),
        title: getTitle(),
        flights: parseCtrip(html),
      };
    },
    () => {
      navigate(url);
      waitMs(5000);
      const bodyText = getText("body");
      let html = "";
      try {
        html = getHtml(".flight-list", true);
      } catch (_) {
        html = getHtml("body", true);
      }
      const flights = parseCtrip(html).filter((f) => bodyText.includes(f.flightNo));
      return {
        method: "retry2 reload+body",
        url: getUrl(),
        title: getTitle(),
        flights,
      };
    },
  ]);
}

function fetchLy(task) {
  const from = CITY_META[task.from].iata;
  const to = CITY_META[task.to].iata;
  const url = `https://www.ly.com/flights/itinerary/oneway/${from}-${to}?date=${task.date}`;
  return attemptWithRetries("同程", [
    () => {
      navigate(url);
      waitMs(6500);
      const html = getHtml(".dataListContainer", true);
      return {
        method: "result-url + .dataListContainer",
        url: getUrl(),
        title: getTitle(),
        flights: parseLy(html),
      };
    },
    () => {
      waitMs(3000);
      snapshot({ fullPage: true, maxChars: 120000, maxRefs: 400, noInteractive: true, noCompact: true });
      const html = getHtml("body", true);
      return {
        method: "retry1 body-wide",
        url: getUrl(),
        title: getTitle(),
        flights: parseLy(html),
      };
    },
    () => {
      navigate(url);
      waitMs(5000);
      const html = getHtml("body", true);
      return {
        method: "retry2 reload+body",
        url: getUrl(),
        title: getTitle(),
        flights: parseLy(html),
      };
    },
  ]);
}

function fetchFliggy(task) {
  const from = CITY_META[task.from].fliggy || CITY_META[task.from].iata;
  const to = CITY_META[task.to].iata;
  const depName = encodeURIComponent(task.from);
  const arrName = encodeURIComponent(task.to);
  const url = `https://sjipiao.fliggy.com/flight_search_result.htm?tripType=0&depCity=${from}&arrCity=${to}&depDate=${task.date}&depCityName=${depName}&arrCityName=${arrName}`;
  return attemptWithRetries("飞猪", [
    () => {
      navigate(url);
      waitMs(7000);
      const html = getHtml("body", true);
      return {
        method: "result-url + body parse",
        url: getUrl(),
        title: getTitle(),
        flights: parseFliggy(html),
      };
    },
    () => {
      waitMs(3000);
      snapshot({ fullPage: true, maxChars: 120000, maxRefs: 400, noInteractive: true, noCompact: true });
      const html = getHtml("body", true);
      return {
        method: "retry1 body-wide",
        url: getUrl(),
        title: getTitle(),
        flights: parseFliggy(html),
      };
    },
    () => {
      navigate("https://www.fliggy.com/?tab=flight&_er_static=true");
      waitMs(5000);
      navigate(url);
      waitMs(7000);
      const html = getHtml("body", true);
      return {
        method: "retry2 home->result-url",
        url: getUrl(),
        title: getTitle(),
        flights: parseFliggy(html),
      };
    },
  ]);
}

function fetchQunar(task) {
  const dep = encodeURIComponent(CITY_META[task.from].qunar);
  const arr = encodeURIComponent(CITY_META[task.to].qunar);
  const url = `https://flight.qunar.com/site/oneway_list.htm?searchDepartureAirport=${dep}&searchArrivalAirport=${arr}&searchDepartureTime=${task.date}&startSearch=true`;
  return attemptWithRetries("去哪儿", [
    () => {
      navigate(url);
      waitMs(7000);
      let html = getHtml(".m-airfly-lst", true);
      let flights = parseQunar(html);
      const hasPage2 = getCount('a[data-pager-pageno="2"]') > 0;
      if (hasPage2) {
        click('a[data-pager-pageno="2"]');
        waitMs(2500);
        html = getHtml(".m-airfly-lst", true);
        flights = flights.concat(parseQunar(html));
      }
      return {
        method: "result-url + m-airfly-lst (+pager)",
        url: getUrl(),
        title: getTitle(),
        flights,
      };
    },
    () => {
      waitMs(3000);
      snapshot({ fullPage: true, maxChars: 120000, maxRefs: 400, noInteractive: true, noCompact: true });
      const html = getHtml("body", true);
      return {
        method: "retry1 body-wide",
        url: getUrl(),
        title: getTitle(),
        flights: parseQunar(html),
      };
    },
    () => {
      navigate(url);
      waitMs(5000);
      const html = getHtml("body", true);
      return {
        method: "retry2 reload+body",
        url: getUrl(),
        title: getTitle(),
        flights: parseQunar(html),
      };
    },
  ]);
}

function pickCityResultRef(snapshotText, cityName) {
  return findRefByGenericText(snapshotText, (text, line) => {
    if (!line.includes(`城市 ${cityName}`) && !text.includes(cityName)) return false;
    return true;
  });
}

function fetchJD(task) {
  return attemptWithRetries("京东", [
    () => {
      navigate("https://jipiao.m.jd.com/");
      waitMs(6000);

      let snap = snapshot({ fullPage: true, maxChars: 30000 });
      let depRef = findRefByGenericText(snap.snapshot, (text) => text === task.from);
      if (!depRef) depRef = "e2";
      click(depRef);
      waitMs(1800);

      fill("input[placeholder='城市/机场/中英文或拼音']", task.from);
      waitMs(1400);
      snap = snapshot({ fullPage: true, maxChars: 32000 });
      const depSelect = pickCityResultRef(snap.snapshot, task.from);
      if (!depSelect) throw new Error(`JD departure city row not found: ${task.from}`);
      click(depSelect);
      waitMs(2200);

      snap = snapshot({ fullPage: true, maxChars: 30000 });
      let arrRef = findRefByGenericText(snap.snapshot, (text) => text === task.to);
      if (!arrRef) arrRef = "e4";
      click(arrRef);
      waitMs(1800);

      fill("input[placeholder='城市/机场/中英文或拼音']", task.to);
      waitMs(1400);
      snap = snapshot({ fullPage: true, maxChars: 32000 });
      const arrSelect = pickCityResultRef(snap.snapshot, task.to);
      if (!arrSelect) throw new Error(`JD arrival city row not found: ${task.to}`);
      click(arrSelect);
      waitMs(2200);

      snap = snapshot({ fullPage: true, maxChars: 30000 });
      const searchRef =
        findRefFromSnapshot(snap.snapshot, (line) => line.includes('button "飞机票查询"')) || "e10";
      click(searchRef);
      waitMs(8500);

      snap = snapshot({ fullPage: true, maxChars: 36000 });
      const moreDateRef = findRefByGenericText(snap.snapshot, (text) => text.includes("更多 日期"));
      if (!moreDateRef) throw new Error("JD list more-date entry not found");
      click(moreDateRef);
      waitMs(2300);

      snap = snapshot({ fullPage: true, maxChars: 52000 });
      const dateRef = pickJdDateRef(task.date, snap.snapshot);
      if (!dateRef) throw new Error(`JD date ref not found in popup: ${task.date}`);
      click(dateRef);
      waitMs(8500);

      snap = snapshot({ fullPage: true, maxChars: 38000 });
      return {
        method: "home city popup + flightList more-date",
        url: getUrl(),
        title: getTitle(),
        flights: parseJdFromSnapshot(snap.snapshot),
      };
    },
    () => {
      waitMs(2500);
      const snap = snapshot({ fullPage: true, maxChars: 120000, maxRefs: 400, noInteractive: true, noCompact: true });
      return {
        method: "retry1 broad snapshot",
        url: getUrl(),
        title: getTitle(),
        flights: parseJdFromSnapshot(snap.snapshot),
      };
    },
    () => {
      navigate("https://jipiao.m.jd.com/flightList");
      waitMs(7000);
      const snap = snapshot({ fullPage: true, maxChars: 38000 });
      return {
        method: "retry2 direct flightList parse",
        url: getUrl(),
        title: getTitle(),
        flights: parseJdFromSnapshot(snap.snapshot),
      };
    },
  ]);
}

function taskFilterAndRank(task, flights) {
  const filtered = flights.filter(
    (f) =>
      f.direct &&
      f.depTime &&
      inWindow(f.depTime, task.timeStart, task.timeEnd) &&
      Number.isFinite(f.price)
  );
  return filtered.sort((a, b) => a.price - b.price).slice(0, 10);
}

function runTask(task) {
  const runAt = new Date().toISOString();
  const platforms = {
    去哪儿: fetchQunar(task),
    京东: fetchJD(task),
    携程: fetchCtrip(task),
    同程: fetchLy(task),
    飞猪: fetchFliggy(task),
  };
  const allFlights = Object.values(platforms).flatMap((p) => p.flights || []);
  const top10 = taskFilterAndRank(task, allFlights);
  const platformStats = {};
  for (const [name, info] of Object.entries(platforms)) {
    platformStats[name] = {
      parsedFlights: (info.flights || []).length,
      attempts: info.logs || [],
      ok: info.ok,
      qualifiedFlights: (info.flights || []).filter(
        (f) => f.direct && inWindow(f.depTime, task.timeStart, task.timeEnd)
      ).length,
    };
  }
  return {
    task,
    runAt,
    platformStats,
    top10,
  };
}

function main() {
  const onlyTask = process.argv.includes("--task")
    ? Number(process.argv[process.argv.indexOf("--task") + 1])
    : null;

  const selected = onlyTask ? TASKS.filter((t) => t.id === onlyTask) : TASKS;
  if (!selected.length) {
    throw new Error("No tasks selected.");
  }

  const results = [];
  for (const task of selected) {
    console.error(
      `[RUN] Task ${task.id}: ${task.from}->${task.to} ${task.date} ${task.timeStart}-${task.timeEnd}`
    );
    const res = runTask(task);
    results.push(res);
    const outFile = path.join(OUTPUT_DIR, `task-${task.id}.json`);
    fs.writeFileSync(outFile, JSON.stringify(res, null, 2));
    console.error(`[DONE] Task ${task.id} -> ${outFile}`);
  }

  const finalPath = path.join(OUTPUT_DIR, onlyTask ? `task-${onlyTask}-summary.json` : "all-tasks-summary.json");
  fs.writeFileSync(finalPath, JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));
  console.log(finalPath);
}

main();
