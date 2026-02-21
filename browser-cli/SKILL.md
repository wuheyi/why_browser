---
name: browser-cli
description: Automate browser interactions via CLI commands including navigation, element clicking, form filling, keyboard input, scrolling, DOM snapshots, Shadow DOM input, image downloading, and flight helpers (`flight code/url/query`). Use when the user wants to control Chrome browser, automate web tasks, scrape data, fill forms, query/aggregate flight results, interact with rich text editors, or work with Shadow DOM elements.
---

# browser-cli

Browser DOM automation CLI tool via Chrome Extension.

## Architecture

```
CLI ──HTTP:19223──> Daemon Server ──WebSocket:19222──> Chrome Extension ──> Browser
```

## Quick Start

```bash
# 1. Start daemon
browser-cli server start

# 2. Verify extension connected
browser-cli server status

# 3. Navigate and interact
browser-cli navigate https://example.com
browser-cli snapshot
browser-cli click e1
```

## Screenshot Policy (Default Off)

- Do not run screenshot actions by default.
- Only run screenshot commands when the user explicitly asks for screenshots, visual proof, or evidence deliverables.
- For flight tasks, do not use `flight shot` and do not add `--evidence-dir` unless explicitly requested.
- Default extraction/reporting should rely on structured text data (`snapshot`, `get-text`, `get-html`, `flight query` JSON).

## CLI/Plugin Maintenance Rules

- If CLI source changes, rebuild and reinstall globally before verification:
  - `cd cli-tools`
  - `sudo npm run build`
  - `sudo npm install -g /path/to/cli-tools`
- If npm operations require root in current environment, run via `sudo` and do not persist passwords in scripts/docs.
- If `plugins/chrome/*` changes, reload extension via `gui-vision-automation` on `chrome://extensions/`.
- Before using `gui-vision-automation`, ensure API key is exported in shell:
  - `export GUI_VISION_API_KEY=<your_key>`
- After plugin reload, always verify with `browser-cli server status`.

## Command Reference

### Server Management

| Command | Description |
|---------|-------------|
| `server start` | Start daemon (background) |
| `server start -f` | Start foreground (debug) |
| `server stop` | Stop daemon |
| `server status` | Check status |
| `server restart` | Restart daemon |

### Navigation

| Command | Description |
|---------|-------------|
| `navigate <url>` | Go to URL |
| `back` / `forward` | History navigation |
| `reload` | Refresh page |
| `wait --ms <n>` | Wait milliseconds |
| `wait --text <t>` | Wait for text |
| `wait --selector <s>` | Wait for element |

### Tabs

| Command | Description |
|---------|-------------|
| `tabs` | List all tabs |
| `tab <index>` | Switch to tab (0-based) |
| `new-tab [url]` | Open new tab |
| `close-tab [index]` | Close tab |

### DOM Snapshot

| Command | Description |
|---------|-------------|
| `snapshot` | Capture DOM with element refs |
| `snapshot --no-interactive` | Include non-interactive nodes |
| `snapshot --no-compact` | Keep structural branches |
| `snapshot --depth <n>` | Limit snapshot depth (default: 6) |
| `snapshot --selector <css>` | Scope snapshot to CSS selector |
| `snapshot --max-refs <n>` | Limit refs (default: 80) |
| `snapshot --max-chars <n>` | Limit snapshot chars (default: 12000) |
| `snapshot --cursor` | Include cursor-interactive elements |
| `snapshot --full-page` | Include offscreen nodes |

### Element Interaction

| Command | Description |
|---------|-------------|
| `click <ref>` | Click element |
| `dblclick <ref>` | Double-click |
| `hover <ref>` | Hover over element |
| `focus <ref>` | Focus element |
| `fill <ref> <text>` | Clear and fill input |
| `type <ref> <text>` | Append text to element |
| `select <ref> <value>` | Select dropdown option |
| `check <ref>` | Check checkbox |
| `uncheck <ref>` | Uncheck checkbox |
| `drag <src> <tgt>` | Drag and drop |
| `upload <ref>` | Trigger file upload |

### Advanced Text Input

For rich text editors, Shadow DOM elements, and contentEditable areas where standard `fill`/`type` commands don't work.

| Command | Description |
|---------|-------------|
| `input-text <ref> <text>` | **Keyboard simulation input** for rich text editors |
| `input-text <ref> <text> --clear` | Clear existing content before input |
| `input-text <ref> <text> --delay <ms>` | Character delay (default: 10ms) |
| `shadow-input <text>` | **Shadow DOM input** (Gemini, Notion, etc.) |
| `shadow-input <text> --submit` | Input and press Enter to submit |
| `shadow-input <text> --clear` | Clear before input |
| `shadow-input <text> --selector <s>` | Custom CSS selector in Shadow DOM |
| `shadow-input <text> --submit-mode <mode>` | Submit mode: `auto`, `enter`, `ctrl-enter` |
| `shadow-input <text> --retry <n>` | Retry input target lookup (default: 2) |

**When to use which command:**
- `fill` / `type`: Standard input fields (`<input>`, `<textarea>`)
- `input-text`: Rich text editors with `contentEditable` (Xiaohongshu, Notion visible editors)
- `shadow-input`: Elements inside Shadow DOM where `snapshot` can't see (Gemini, Google Apps)

### Keyboard

| Command | Description |
|---------|-------------|
| `press <key>` | Press key (e.g., `Enter`, `Control+a`) |
| `keydown <key>` | Hold key down |
| `keyup <key>` | Release key |

### Scrolling

| Command | Description |
|---------|-------------|
| `scroll <dir>` | Scroll (up/down/left/right) |
| `scroll <dir> --amount <px>` | Scroll specific pixels |
| `scroll-into-view <ref>` | Scroll element into view |

### Information

| Command | Description |
|---------|-------------|
| `get-title` | Page title |
| `get-url` | Current URL |
| `get-text <ref>` | Element text |
| `get-value <ref>` | Input value |
| `get-html <ref>` | Inner HTML |
| `get-html <ref> --outer` | Outer HTML |
| `get-attr <ref> <attr>` | Attribute value |
| `get-count <selector>` | Count matching elements |
| `get-box <ref>` | Bounding box |
| `is-visible <ref>` | Check visibility |

### Eval Scripts (Predefined Actions)

Execute predefined scripts for common tasks (limited by CSP, no arbitrary code execution).

| Action | Description |
|--------|-------------|
| `eval findImages` | Find all images on page with dimensions |
| `eval downloadLargestImage` | Download the largest image on page |
| `eval downloadImage:<url>` | Download specific image by URL |

### Image Download

| Command | Description |
|---------|-------------|
| `download-image --url <url>` | Download image by URL |
| `download-image --largest` | Download largest image on page |
| `download-image --filename <name>` | Specify download filename |

### Flight Helpers

| Command | Description |
|---------|-------------|
| `flight code --city <name>` | Lookup city IATA by Chinese/English alias |
| `flight code --iata <code>` | Reverse lookup city by IATA |
| `flight url --platform <p> --from <IATA> --to <IATA> --date <YYYY-MM-DD>` | Build result URL for one platform |
| `flight shot --platform <p> --flight-no <NO> [--from ... --to ... --date ...]` | Locate a target flight row (snapshot-first) and screenshot it (only when explicitly requested) |
| `flight query --platform <p\\|all> --from <IATA> --to <IATA> --date <YYYY-MM-DD> ...` | Query one/all platforms and return structured JSON |

#### Flight Query Options

- `--platform`: `qunar|jd|ctrip|tongcheng|fliggy|all` (default `all`)
- `--from` / `--to`: IATA code, e.g. `HGH`, `INC`
- `--date`: `YYYY-MM-DD`
- `--start` / `--end`: departure time window, `HH:mm`
- `--adults` / `--children` / `--infants`: passenger mix (default `1/0/0`, i.e. one adult when omitted)
- `--direct-only`: keep only direct flights
- `--top`: output top N after sorting/filtering
- `--sort`: currently fixed to `total_price_asc`
- `--output`: currently fixed to `json`
- `--evidence-dir`: optional screenshot evidence directory; use only when user explicitly asks for screenshots/proof
- `--continue-on-error`: continue when one platform fails and report warning/status

#### Flight Shot Options

- `--platform`: `qunar|jd|ctrip|tongcheng|fliggy`
- `--flight-no`: target flight number, e.g. `3U6354`
- `--from` / `--to` / `--date`: optional route/date to auto-open result page before locating
- `--output`: optional PNG output path
- `--full-page`: capture full-page screenshot (default viewport screenshot)
- `--wait-ms`: wait after scroll and before screenshot
- `--max-scrolls`: fallback viewport scan rounds when full snapshot cannot locate ref
- `--scroll-step`: fallback scroll pixels per round

Behavior notes:
- Locator is **snapshot-first**: it scans selector-scoped/full snapshots to find a nearby `ref` for the target flight number, then `scrollIntoView` and screenshots.
- If snapshot cannot return a usable ref, it falls back to HTML row selectors (`ctrip/qunar/tongcheng/fliggy`) and retries scroll+shot.
- For **Fliggy**, the notify popup (`我知道了`) is auto-dismissed before locating and again before screenshot.
- `flight shot` is not part of default flow for ranking/reporting; use it only for explicit screenshot requests.

#### Flight Query Output Contract

`flight query` returns a JSON object with these top-level fields:
- `query`: normalized input parameters
- `results`: merged and sorted flights (by passenger-mix `estimated_total_price_tax_included` asc)
  each row includes `passenger_pricing` and `estimated_total_price_tax_included`
- `platform_result_urls`: direct result-page URL hints for each queried platform
- `platform_status`: per-platform attempts, parse count, qualified count, last url/title
- `evidence` (optional): screenshot path/error and final page metadata per platform when `--evidence-dir` is set
- `warnings`: non-fatal issues (stateful pages, platform failures, alias fallbacks)

Recommended sequence:
1. `flight code` to normalize city -> IATA.
2. `flight url` to verify each platform result URL.
3. `flight query` for single/all-platform extraction and ranking.

#### Multi-day Query Execution Rule

- For date ranges, execute one day per command (`--date` is always a single date).
- Set an explicit per-day timeout with global `-t` (recommended `90000-120000` ms).
- In batch mode, always use `--continue-on-error` so one platform/day failure does not block others.
- Save one JSON file per day first, then merge/sort in post-processing.

Example:

```bash
for d in 2026-02-21 2026-02-22 2026-02-23; do
  browser-cli -t 120000 flight query \
    --platform all \
    --from INC --to HGH \
    --date "$d" \
    --start 06:00 --end 18:00 \
    --direct-only \
    --sort total_price_asc \
    --top 10 \
    --output json \
    --continue-on-error \
    > "artifacts/flight_tasks/inc-hgh-$d.json"
done
```

#### Round-trip Planning Rule (All Platforms)

When users ask for a full trip plan (outbound + return), run **two one-way queries** and rank after merge:

1. Outbound: `{FROM_IATA} -> {TO_IATA}` on `{out_date}`
2. Return: `{TO_IATA} -> {FROM_IATA}` on `{ret_date}`
3. Keep constraints aligned across both legs (`--start/--end`, `--direct-only`, `--continue-on-error`)
4. Save each leg to its own JSON file, then compute:
   - Best cross-platform round-trip total
   - Best single-platform round-trip total (same app for both legs)

Example:

```bash
mkdir -p artifacts/flight_tasks

browser-cli -t 180000 flight query \
  --platform all \
  --from {FROM_IATA} --to {TO_IATA} --date {out_date} \
  --start 06:00 --end 18:00 \
  --direct-only \
  --top 30 \
  --sort total_price_asc \
  --output json \
  --continue-on-error \
  > "artifacts/flight_tasks/{FROM_IATA}-{TO_IATA}-{out_date}.json"

browser-cli -t 180000 flight query \
  --platform all \
  --from {TO_IATA} --to {FROM_IATA} --date {ret_date} \
  --start 06:00 --end 18:00 \
  --direct-only \
  --top 30 \
  --sort total_price_asc \
  --output json \
  --continue-on-error \
  > "artifacts/flight_tasks/{TO_IATA}-{FROM_IATA}-{ret_date}.json"
```

Only when user explicitly asks for screenshots/evidence:

```bash
browser-cli -t 180000 flight query \
  --platform all \
  --from {FROM_IATA} --to {TO_IATA} --date {out_date} \
  --output json \
  --evidence-dir "artifacts/flight_tasks/evidence" \
  --continue-on-error
```

Quality gate before final recommendation:
- Check `platform_status` for each leg; report failed/partial platforms explicitly.
- Include `platform_result_urls` in final user-facing output.
- Include `evidence.*.screenshot_path` only when `--evidence-dir` is explicitly enabled by user request.
- If obvious anomaly prices appear (for example unrealistic outliers like tax-only values), filter them out before ranking and mark this assumption in output.
- Always present at least two recommendation styles when possible:
  - Cheapest total (may be cross-platform)
  - Lowest-cost same-platform plan (better booking convenience)

### City Code References

- Human-readable reference: `browser-cli/references/city-codes.cn.md`
- Machine-readable source: `browser-cli/references/city-codes.cn.json`
- CLI runtime copy: `cli-tools/src/browser-cli/data/city-codes.cn.json`
- Default matching strategy: `aliases -> city_zh/city_en -> iata`

## Element Reference (`<ref>`)

Two formats supported:

1. **Snapshot refs**: `e1`, `e2`, `e3` (from `snapshot` output)
   Also supports `@e1` format.
2. **CSS selectors**: `#id`, `.class`, `input[name="email"]`

## Output Format

All commands output JSON:

```json
{"success": true, "data": {...}}
{"success": false, "error": "..."}
```

## Common Workflows

### Snapshot-First Extraction (Default)

For scraping tasks, default to a **single full snapshot first** to avoid too many low-value retries.

```bash
# 1) First pass: capture as much as possible in one shot
browser-cli snapshot --full-page --max-chars 20000 > snap.json

# 2) Check whether this snapshot is already usable
jq '.data.stats' snap.json
jq -r '.data.snapshot' snap.json

# 3) Only if too long/noisy/truncated, switch to scoped extraction
browser-cli snapshot --selector ".result-list" --full-page --max-chars 12000
browser-cli get-html ".result-list" --outer
browser-cli get-text ".result-list"
```

Practical rules:
- First extraction attempt should be one full snapshot; do not start with many `get-count` probes.
- For flight sites with stable result URLs, prefer **direct result-page navigation first** (skip homepage form interactions).
- If `data.stats.truncated=false` and key rows/prices are already present, use it directly.
- If `truncated=true`, content is noisy, or key fields are missing, then move to selector-based snapshot and `get-html` parsing.
- `truncated=false` does not guarantee useful content: virtualization/lazy render can still hide key rows.
- Prefer one clear fallback path over repeated blind retries.

### Platform Failure Recovery (Required)

When any platform extraction fails once, do not stop immediately. Run **2 retries with different methods** before concluding failure.

Failure signals:
- Key list selector count is `0` (or only header/footer content is captured)
- `Element not found` / stale ref errors keep appearing
- Page URL/title is correct but no parseable rows (`time + price + flight no`) are available
- Only shell/loading DOM is returned

Mandatory policy:
- Total attempts per platform: `3` (`initial + retry-1 + retry-2`)
- `retry-1` must broaden capture scope (not just repeat the same command)
- `retry-2` must switch interaction strategy (URL/form, selector/ref, or desktop/mobile variant)
- After each attempt, record `url`, `title`, one evidence snapshot (`snapshot` or `get-text/get-html body`)

Retry-1 (generic broad capture):
```bash
browser-cli wait --ms 3000
browser-cli snapshot --full-page --max-chars 120000 --max-refs 400 --no-interactive --no-compact
browser-cli get-text "body"
browser-cli get-html "body" --outer
```

Retry-2 (generic strategy switch, choose one or more):
```bash
# A) direct result URL <-> homepage form flow switch
# B) snapshot refs click <-> CSS selector click switch
# C) selector-scoped extraction <-> full body extraction switch
# D) desktop result URL <-> mobile result URL switch (if desktop keeps returning shell)
browser-cli tabs
browser-cli get-url
browser-cli get-title
```

Only mark a platform as failed after these retries are exhausted with evidence.

Placeholder conventions (flight examples):
- Always use placeholders in this skill; do not hardcode specific routes or dates in reusable instructions.
- `{from_iata_lc}` / `{to_iata_lc}`: lower-case 3-letter IATA codes.
- `{FROM_IATA}` / `{TO_IATA}`: upper-case 3-letter IATA codes.
- `{dep_date}`: departure date in `YYYY-MM-DD`.
- `{dep_city_zh}` / `{arr_city_zh}`: Chinese city names for URL params that require city text.

### Result-URL First (Flights)

When route/date are already known, use `flight url` to generate platform URLs first, then navigate directly before trying form operations.

```bash
browser-cli flight url --platform ctrip --from {FROM_IATA} --to {TO_IATA} --date {dep_date}
browser-cli flight url --platform qunar --from {FROM_IATA} --to {TO_IATA} --date {dep_date}
browser-cli flight url --platform tongcheng --from {FROM_IATA} --to {TO_IATA} --date {dep_date}
browser-cli flight url --platform fliggy --from {FROM_IATA} --to {TO_IATA} --date {dep_date}
browser-cli flight url --platform jd --from {FROM_IATA} --to {TO_IATA} --date {dep_date}
```

Then, if needed, use explicit navigation URLs:

```bash
# Ctrip
browser-cli navigate "https://flights.ctrip.com/online/list/oneway-{from_iata_lc}-{to_iata_lc}?depdate={dep_date}"

# Qunar
browser-cli navigate "https://flight.qunar.com/site/oneway_list.htm?searchDepartureAirport={dep_city_zh}&searchArrivalAirport={arr_city_zh}&searchDepartureTime={dep_date}&startSearch=true"

# Tongcheng (LY)
browser-cli navigate "https://www.ly.com/flights/itinerary/oneway/{FROM_IATA}-{TO_IATA}?date={dep_date}"

# JD (stateful result page, usually entered after click-search)
browser-cli navigate "https://jipiao.m.jd.com/flightList"
```

Practical notes:
- Direct URLs reduce invalid clicks, popup interference, and input-method issues on homepage forms.
- After direct navigation, still run `snapshot/get-text/get-html` checks to confirm actual list/no-data status.
- In this workflow, **Qunar + JD are login-first sites**. If not logged in, pause extraction.
- If login is required, ask user: `跳过该站点` or `先登录后继续` before further actions.
- JD `/flightList` is strongly state-dependent; URL params are often ignored. Prefer home popup workflow (select dep/arr/date, then click search).
- If redirected to `plogin.m.jd.com`, complete login first, then resume extraction.

### Form Automation

```bash
browser-cli navigate https://example.com/form
browser-cli wait --selector "#email"
browser-cli fill "#email" "user@example.com"
browser-cli fill "#password" "secret123"
browser-cli click "#submit"
```

### Rich Text Editor Input (Xiaohongshu, Notion visible editors)

```bash
# Use input-text for contentEditable rich text editors
browser-cli navigate https://editor.example.com
browser-cli snapshot
browser-cli click e5                         # Click to focus editor area
browser-cli input-text e5 "Hello World"      # Type with keyboard simulation
browser-cli input-text e5 "New content" --clear  # Clear and type
```

### Shadow DOM Input (Gemini, Google Apps, sites using Web Components)

```bash
# Use shadow-input when snapshot can't see elements (Shadow DOM encapsulation)
browser-cli navigate https://gemini.google.com
browser-cli shadow-input "画一只可爱的猫" --submit    # Type and press Enter
browser-cli shadow-input "Hello" --clear --submit    # Clear, type, and submit
browser-cli shadow-input "text" --selector "textarea"  # Custom selector
browser-cli shadow-input "message" --submit --submit-mode auto --retry 3
```

### Image Extraction & Download

```bash
# Find all images on page
browser-cli eval findImages

# Download the largest image
browser-cli eval downloadLargestImage

# Download specific image
browser-cli eval "downloadImage:https://example.com/image.jpg"
```

### Data Extraction

```bash
browser-cli snapshot > page.json
browser-cli get-text ".product-title"
browser-cli get-attr ".product-image" "src"
browser-cli get-count "a[href]"
```

### Flight Search Experience (Ctrip)

For Ctrip flight result pages, prefer **snapshot-first + lazy-load completion + container parsing**.

```bash
# 1) Navigate and wait for async render
browser-cli navigate "https://flights.ctrip.com/online/list/oneway-{from_iata_lc}-{to_iata_lc}?depdate={dep_date}"
browser-cli wait --ms 5000

# 2) First pass: full snapshot
browser-cli snapshot --full-page --max-chars 20000

# 3) If key rows/prices are missing, switch to list container
browser-cli get-count ".flight-list"
browser-cli get-text ".flight-list"
browser-cli get-html ".flight-list" --outer

# 4) Trigger lazy loading (repeat scroll+count until count is stable)
browser-cli get-count ".flight-item"
browser-cli scroll down --amount 3000
browser-cli wait --ms 2000
browser-cli get-count ".flight-item"

# 5) Export after final load state
browser-cli get-text ".flight-list"
browser-cli get-html ".flight-list" --outer
```

Practical notes:
- Ctrip supports direct one-way result URL: `/online/list/oneway-{from}-{to}?depdate=YYYY-MM-DD`.
- In multi-platform loops, retries should re-open the Ctrip result URL first; avoid reusing a page state left by another platform.
- Top-level `snapshot` may show mostly header/footer even when `truncated=false`; do not assume data is complete.
- `.flight-list` snapshot can contain mostly "订票" buttons; use `get-text`/`get-html` for actual rows.
- If first attempt returns no rows, wait and retry (`wait --ms 2000`) because Ctrip is async-heavy.
- `get-count ".flight-item"` is a load-progress signal, not final truth (may include hidden/expanded rows).
- In practice `get-count ".flight-item"` can jump after lazy loading (for example `8 -> 20 -> 31 -> 51`); run scroll+wait+count loops until count is stable for at least 2 rounds.
- Do not use a single capture as final source. Export multiple `.flight-list` HTML snapshots and pick the one with the largest `<div class="flight-item domestic">` row count for parsing.
- It is normal that `get-count ".flight-item"` is higher than parsed flight rows (expanded fare blocks / hidden nodes). Final sample size should be based on parsed row count from HTML.
- Prefer final row count from exported HTML (`<div class=\"flight-item domestic\">` count) or `get-text` "订票" count.
- Parse price from structured HTML fields like `<dfn>¥</dfn>123`; avoid relying only on visual animated digits.
- A practical route-type heuristic:
  - `arrow-transfer` / `transfer-duration` => 中转
  - contains `经停` => 经停
  - contains `通程` => 通程
  - otherwise => 直飞

### Flight Search Experience (Fliggy)

For Fliggy (`https://www.fliggy.com/?tab=flight&_er_static=true`), use **staged extraction** because the page is SPA-style and often renders asynchronously.

```bash
# 1) Navigate and give first paint time
browser-cli navigate "https://www.fliggy.com/?tab=flight&_er_static=true"
browser-cli wait --ms 4000

# 2) First pass: full snapshot
browser-cli snapshot --full-page --max-chars 20000

# 3) If full snapshot is too long/noisy, switch to scoped snapshot
browser-cli get-count ".m-airfly-lst"
browser-cli snapshot --selector ".m-airfly-lst" --full-page --max-chars 8000

# 4) Pull stable text/html for parsing
browser-cli get-text ".m-airfly-lst"
browser-cli get-html ".m-airfly-lst"
```

Practical notes:
- Prefer container-scoped snapshots on Fliggy result pages to avoid noisy header/footer refs.
- For Xi'an routes on Fliggy result URLs, `depCity` usually needs city code `SIA` (airport code `XIY` may return empty lists).
- If selector count is `0`, retry after `wait --ms 2000` and run `snapshot` again to rediscover updated refs.
- For automated parsing, extract flight rows from scoped HTML rather than relying only on visual text.
- If a visible button click does not trigger SPA behavior, reload the Chrome extension after updates so the latest full mouse-event click strategy is active.
- Prefer price fields in HTML (e.g., `data-price`, JSON price fields, or explicit `¥1234` in row HTML).
- Newer extension builds use trusted click first; if trusted click is unavailable (for example debugger is occupied), rerun after closing DevTools and retry.

### Flight Search Experience (Qunar)

For Qunar (`https://flight.qunar.com/`), treat result extraction as a **paginated task** and always verify whether page 2+ exists.

```bash
# 1) Attempt A: direct result page
browser-cli navigate "https://flight.qunar.com/site/oneway_list.htm?searchDepartureAirport={dep_city_zh}&searchArrivalAirport={arr_city_zh}&searchDepartureTime={dep_date}&startSearch=true"
browser-cli wait --ms 4000

# 2) First pass: normal extraction
browser-cli snapshot --full-page --max-chars 24000
browser-cli get-count ".b-airfly"
browser-cli get-count ".m-page"
browser-cli get-html ".m-airfly-lst" --outer

# 3) Retry-1 fallback: body-level extraction (for shell/selector-miss pages)
browser-cli snapshot --full-page --max-chars 120000 --max-refs 400 --no-interactive --no-compact
browser-cli get-text "body"
browser-cli get-html "body" --outer

# 4) Pagination is mandatory when page links exist
browser-cli click "a[data-pager-pageno=\"2\"]"
browser-cli wait --ms 2000
browser-cli get-text "body"
browser-cli get-html "body" --outer

browser-cli click "a[data-pager-pageno=\"3\"]"
browser-cli wait --ms 2000
browser-cli get-text "body"
browser-cli get-html "body" --outer
```

Practical notes:
- In this workflow, Qunar should be treated as login-required before extraction.
- If not logged in (for example redirected to passport/login page), ask user whether to skip Qunar or login first.
- Qunar supports direct one-way result URL with query params; prefer direct open when route/date is known.
- `.m-airfly-lst` can be empty on some renders while flight rows still exist in `div.b-airfly`; use body HTML fallback.
- Header-heavy pages can make interactive snapshot look empty. In that case, force `--no-interactive --no-compact` and parse from `body`.
- Always check pager (`.m-page`); if `2` / `3` / `下一页` exists, those pages are mandatory.
- Prefer pager click by CSS selector (`a[data-pager-pageno="2"]`) rather than stale `e*` refs.
- Prefer parsing price from `p.prc[aria-label="报价：xxxx元"]` or `.fix_price[title]`; avoid animated digit fragments.
- Transfer routes can be detected from transfer text like `转{中转城市}`; direct routes usually have no transfer block.
- Also treat `停留X小时` and `转机时间` markers as non-direct (these commonly appear in multi-leg rows).
- Keep output structured by page (`page=1/2/3`) first, then merge/sort by price.

### Flight Search Experience (Tongcheng / LY)

For Tongcheng (`https://www.ly.com/flights/home`), direct result URLs are stable and should be preferred.

```bash
# 1) Direct navigation to one-way result page
browser-cli navigate "https://www.ly.com/flights/itinerary/oneway/{FROM_IATA}-{TO_IATA}?date={dep_date}"
browser-cli wait --ms 6000

# 2) First pass: full snapshot
browser-cli snapshot --full-page --max-chars 22000

# 3) Pull list container text/html
browser-cli get-text ".dataListContainer"
browser-cli get-html ".dataListContainer" --outer

# 4) Check no-data vs list rows
browser-cli get-count ".flight-no-data"
browser-cli get-count ".flight-item"
```

Practical notes:
- Tongcheng no-data state is explicit (`.flight-no-data` and text like `没有对应航班`).
- A valid list usually appears in `.dataListContainer .flight-item` with visible `¥xxx起` price blocks.
- When parsing HTML, prefer tolerant selectors/regex like `class="flight-item-name"[^>]*>` because attributes are often reordered/injected.
- For zero-result routes, verify both DOM text and embedded state data (`book1.flightLists: []`) when needed.
- Date text in list header (for example `{MM}月{DD}日`) should match requested date before reporting results.

### Flight Search Experience (JD / 京东机票)

For JD flight (`https://jipiao.m.jd.com/`), use **home popup-search setup** (dep/arr/date must be selected from popups).

```bash
# 1) Open home and wait render
browser-cli navigate "https://jipiao.m.jd.com/"
browser-cli wait --ms 6000
browser-cli snapshot --full-page --max-chars 24000

# 2) Click departure field (index=2) -> city popup
browser-cli click e2
browser-cli wait --ms 2000
browser-cli snapshot --full-page --max-chars 24000

# 3) In popup, fill search input and click result row (must click row, not only fill)
browser-cli fill e0 "{dep_city_zh}"
browser-cli wait --ms 1200
browser-cli snapshot --full-page --max-chars 24000
browser-cli click e3            # example matched row like "城市 {dep_city_zh} {FROM_IATA} 中国"
browser-cli wait --ms 2500

# 4) Click arrival field (index=4) -> popup -> fill/select
browser-cli click e4
browser-cli wait --ms 2000
browser-cli snapshot --full-page --max-chars 24000
browser-cli fill e0 "{arr_city_zh}"
browser-cli wait --ms 1200
browser-cli snapshot --full-page --max-chars 24000
browser-cli click e3            # example matched row
browser-cli wait --ms 2500

# 5) Click date field (index=5) -> date popup -> click target date cell
browser-cli click e5
browser-cli wait --ms 2000
browser-cli snapshot --full-page --max-chars 26000
browser-cli click e5            # example target cell for {dep_date}
browser-cli wait --ms 2500

# 6) Click search
browser-cli click e10
browser-cli wait --ms 8000
browser-cli get-url             # expected: .../flightList
browser-cli snapshot --full-page --max-chars 32000
```

Practical notes:
- In this workflow, JD should be treated as login-required before extraction.
- If redirected to login, ask user whether to skip JD or login first, then continue.
- JD may redirect to login (`plogin.m.jd.com/login?...returnurl=...`); login first, then continue.
- JD city/date pickers are popup-based. `fill` alone is not enough; you must click a matched popup row to apply selection.
- Popup result rows are often composite labels (for example `城市 {city_zh} {IATA} 中国`), not pure city text.
- Re-run `snapshot` before every click in popup; refs are short-lived and easy to become stale.
- A robust pattern is: `snapshot -> resolve ref -> click -> wait -> snapshot` for each field.
- If home-page date click is unstable, switch to `flightList -> 更多日期` calendar flow, select target day there, then parse list.
- If first search click stays on home page, click `飞机票查询` one more time and verify URL becomes `/flightList`.
- If result page shows `未获取到航班信息，请稍后重试`, click `重新搜索` once before concluding no data.
- Recent JD failures are mostly popup city/date selection state issues, not hard command timeouts.
- Verify home summary line and date text are correct before search (route `{dep_city_zh} -> {arr_city_zh}`, date `{dep_date}`).
- Flight row text often includes two prices like `¥460 ¥429 已省31`; use the latter as current displayed adult price.
- Labels like `含共享` indicate codeshare flights; keep this flag in structured output when needed.

### Page Scrolling

```bash
browser-cli scroll down --amount 2000
browser-cli scroll-into-view "#footer"
```

## Global Options

| Option | Description | Default |
|--------|-------------|---------|
| `-t, --timeout <ms>` | Command timeout | 30000 |

## Troubleshooting

| Issue | Solution |
|-------|----------|
| Daemon won't start | Check ports 19222/19223: `lsof -i :19222` |
| Extension not connected | Reload extension, check status |
| Command timeout | Increase timeout: `-t 120000` (especially for flight pages) |
| Element not found | Run `snapshot` first, use `wait --selector` |
| Redirected to login page | Complete login manually, then continue from result page/home and rerun `snapshot` |
| Qunar/JD not logged in | Ask user `skip` or `login first`, then continue only after user choice |
| Any platform extraction failed once | Run mandatory retries: retry-1 broad capture (`snapshot --no-interactive` + `get-text/get-html body`), retry-2 switch method (URL/form, selector/ref, desktop/mobile) |
| Qunar selector returns 0 but route URL is correct | Use `get-text/get-html body`, parse `div.b-airfly`, and read price from `aria-label` / `.fix_price[title]` |
| JD city/date not applied | In popup: fill search input, then click matched row/date cell to commit selection |
| JD search click has no navigation | Click `飞机票查询` again and verify URL is `/flightList` |
| JD shows `未获取到航班信息` | Click `重新搜索` once, then re-check list before concluding no flights |
| Rich text editor not working | Try `input-text` instead of `fill` |
| Shadow DOM elements invisible | Use `shadow-input` command |
| Image download fails | Check if URL is accessible, try `eval findImages` first |
