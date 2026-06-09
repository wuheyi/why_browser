# browser-cli Maintenance Reference

## Code Layout

Core CLI:

```text
cli-tools/src/browser-cli/
├── commands/
│   ├── flight.ts                 # compatibility re-export
│   └── flight/                   # flight feature modules
├── server/daemon.ts              # HTTP and WebSocket bridge
├── websocket/client.ts           # HTTP client for CLI -> daemon
└── utils/output.ts               # JSON CLI output helpers
```

Flight modules:

```text
commands/flight/
├── browserActions.ts             # typed wrappers around browser extension actions
├── city.ts                       # city/IATA dataset lookup
├── domFlows.ts                   # site-specific DOM workflows
├── fetchers.ts                   # platform fetch orchestration
├── index.ts                      # Commander command registration
├── jdDate.ts                     # JD selected-date validation
├── parsers.ts                    # platform result parsers
├── platformUrls.ts               # URL building and route validation
├── rowLocators.ts                # flight-row location for screenshots
├── siteConfig.ts                 # named selectors, waits, retry counts, snapshot presets
├── snapshotRefs.ts               # snapshot ref parsing helpers
├── types.ts                      # shared contracts/constants
└── utils.ts                      # pure validation and normalization helpers
```

Chrome extension:

```text
plugins/chrome/
├── manifest.json
├── background.js                 # importScripts entrypoint
└── src/                          # service-worker modules
```

When plugin code is split, put authored modules under `plugins/chrome/src/` and keep a reviewable build/assembly path for the service worker.

## Verification

After CLI edits:

```bash
cd /Users/wuheyi/Documents/code/browser-use-cli/cli-tools
npm run build
npm install -g /Users/wuheyi/Documents/code/browser-use-cli/cli-tools
browser-cli --version
browser-cli flight code --city 杭州
browser-cli server status
browser-cli eval "document.title"
```

After plugin edits:

1. Stop after code changes.
2. Ask the user to reload or reinstall the unpacked Chrome extension at `plugins/chrome`.
3. Continue only after the user confirms reload. If the user explicitly asks Codex to reload via Computer Use, reload the extension in `chrome://extensions`, open a fresh page such as `https://www.baidu.com/`, then continue.
4. Verify with:

```bash
browser-cli server status
browser-cli navigate https://example.com
browser-cli snapshot
browser-cli eval "document.title"
```

## Quality Bar

- Keep new modules under about 700 lines unless there is a strong reason.
- Keep parsing logic pure and testable where possible.
- Do not scatter site selectors, waits, retry counts, fallback refs, or snapshot sizes through orchestration code. Put named values in `siteConfig.ts` unless they are one-off parser-local regex details.
- Keep browser side effects in `browserActions.ts`, `domFlows.ts`, or fetcher orchestration.
- Keep `eval` implemented through the Chrome Debugger Protocol where possible. MV3 service workers cannot rely on string `eval` because extension/page CSP can block it.
- For JD, validate both route and the selected date before parsing results. The `flightList` URL is stateful and can show stale/default dates.
- For JD city panels, refresh refs after every navigation/rerender and fill the city search via the stable `input` selector; the textbox ref can be invalidated immediately after focus. On the home page, do not drop `[nth]` city refs before the date field because departure and arrival can temporarily have the same city text.
- Opening a JD city panel is not complete until the city search textbox is visible. Retry with synthetic touch/click if the first click is acknowledged but the panel does not open.
- Do not use direct `https://jipiao.m.jd.com/flightList` as a JD recovery path. It is stateful and can expose a stale route/date from a previous query.
- Use synthetic touch/click for JD date picker controls. The JD mobile date UI can acknowledge CDP trusted clicks without changing route state.
- Poll JD route/date validation generously after date selection; on empty result pages the top strip selected styling can appear more than 15 seconds after navigation. Treat `未获取到航班信息` as an empty JD result, not a date-selection failure.
- For Fliggy, dismiss the "出行提醒" popup before evidence capture or row interaction. The popup can cover the result list even when the list is already in the DOM.
- Keep Fliggy parsing tolerant of extra attributes on `J_FlightItem`, `J_line J_TestFlight`, and `J_FlightListPrice`. Current pages expose prices as `J_FlightListPrice` spans with attributes such as `aria-label="票价340元"` rather than the older bare class form.
- For Fliggy times, prefer `aria-label="起飞时间HH:mm"` / `aria-label="到达时间HH:mm"` over generic time scanning. Generic scanning sees both aria labels and visible text and can otherwise duplicate the departure time.
- Do not mix generated output, build output, logs, or local artifacts into authored source changes.
- Preserve the JSON output contract for existing CLI commands unless explicitly changing a public interface.
