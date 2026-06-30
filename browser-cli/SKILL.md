---
name: browser-cli
description: Automate and maintain the local Why Browser/browser automation stack via `browser-cli`. Use whenever the user wants browser navigation, DOM snapshots, element interaction, rich text or Shadow DOM input, screenshots, image download, flight price querying, or code maintenance for this repo's CLI/Chrome-extension/browser automation tooling.
---

# browser-cli

Use this skill for the local browser automation stack:

```text
~/.browser-use-cli/bin/browser-cli -> daemon HTTP:19223 -> Why Browser control API
```

## Operating Rules

- Use the bundled user CLI at `~/.browser-use-cli/bin/browser-cli` when it exists. In command examples below, `browser-cli` means that path first, with PATH `browser-cli` only as a fallback.
- Never start multiple Why Browser instances. If Why Browser is already running, reuse it with the existing daemon/control port; if the daemon cannot control it, ask the user to quit that instance or stop the matching daemon before starting another.
- Prefer structured browser data over screenshots. Use `snapshot`, `get-text`, `get-html`, or `flight query` unless the user explicitly asks for visual proof.
- Keep command output machine-readable. `browser-cli` commands return one JSON object per command.
- Treat `snapshot` refs such as `@e1` / `e1` as short-lived. Refresh the snapshot after navigation, reload, major DOM updates, or failed ref actions.
- For multi-platform flight work, run one date per command and use `--continue-on-error` for batch jobs.
- For JD flight results, treat route and selected date as mandatory validations; never trust the stateful `flightList` URL alone.
- For rich editors, use `input-text`; for Shadow DOM input targets, use `shadow-input`.
- For repeated, clearly connected browser actions, prefer one `sequence` command instead of asking for confirmation after every click. Good fits include answering several visible choices, filling a small form then submitting, clicking through pagination until the known last page, or running a short click/wait/click flow.
- Keep `sequence` steps structured and bounded. Refresh `snapshot` first, use current refs/selectors, and set `--continue-on-error` only when later steps are still useful after one failed action.

## Maintenance Rules

- If CLI source under `cli-tools/src` changes, rebuild and refresh the user-local CLI before verification:

```bash
cd /Users/wuheyi/Documents/code/browser-use-cli
npm --prefix cli-tools run build
node -e "const { installBundledCli } = require('./agent-browser/src/main/skillInstaller'); console.log(JSON.stringify(installBundledCli({ app: { isPackaged: false } })));"
~/.browser-use-cli/bin/browser-cli --version
```

- If `plugins/chrome/*` changes, stop after code changes and tell the user to reinstall or reload the unpacked Chrome extension from:

```text
/Users/wuheyi/Documents/code/browser-use-cli/plugins/chrome
```

Do not continue browser-level verification until the user confirms the extension has been reloaded, unless the user explicitly asks Codex to reload the extension via Computer Use. In that case, reload it in `chrome://extensions`, open a fresh page such as `https://www.baidu.com/`, and then continue verification.

- Keep large implementation files split by responsibility. In this repo, prefer:
  - CLI command shell in `cli-tools/src/browser-cli/commands/*.ts`
  - flight modules under `cli-tools/src/browser-cli/commands/flight/`
  - Chrome extension modules under `plugins/chrome/src/` when touching plugin code
  - generated or bundled output separate from authored source

## Quick Start

`browser-cli agent start` 默认打开系统里已安装的 Why Browser（macOS: `/Applications/Why Browser.app` 或 `~/Applications/Why Browser.app`）。只有维护本仓库开发版时，才设置 `BROWSER_CLI_AGENT_BROWSER_DIR=/Users/wuheyi/Documents/code/browser-use-cli/agent-browser`。
如果 Why Browser 已经启动，先用 `agent status` / `tabs` / `navigate` 复用当前实例；不要再执行会拉起第二个浏览器实例的启动流程。

```bash
BROWSER_CLI="${HOME}/.browser-use-cli/bin/browser-cli"
"$BROWSER_CLI" agent start
"$BROWSER_CLI" agent status
"$BROWSER_CLI" navigate https://example.com
"$BROWSER_CLI" snapshot
"$BROWSER_CLI" click e1
"$BROWSER_CLI" sequence '[{"action":"click","ref":"e1"},{"action":"click","ref":"e2"}]'
```

## Common Commands

Navigation:

```bash
browser-cli navigate <url>
browser-cli back
browser-cli forward
browser-cli reload
browser-cli wait --ms 1000
browser-cli wait --selector ".loaded"
browser-cli wait --text "Done"
```

Snapshots and element refs:

```bash
browser-cli snapshot
browser-cli snapshot --selector ".main" --max-refs 120 --max-chars 20000
browser-cli snapshot --no-interactive --no-compact --full-page
```

Element actions:

```bash
browser-cli click e5
browser-cli fill "input[name=email]" "user@example.com"
browser-cli input-text e3 "rich editor text" --clear
browser-cli shadow-input "message" --submit
browser-cli press Enter
browser-cli scroll down --amount 1000
```

Continuous action sequences:

```bash
browser-cli sequence '[
  {"action":"click","ref":"e5","label":"choice A"},
  {"action":"click","ref":"e9","label":"choice B"},
  {"action":"click","ref":"button[type=submit]","label":"submit"}
]'

browser-cli sequence --delay 250 --file actions.json
browser-cli sequence --continue-on-error '[{"action":"click","ref":"e1"},{"action":"click","ref":"e2"}]'
```

Sequence step format:

```json
{"action":"click","ref":"e5","label":"optional note"}
{"action":"fill","ref":"input[name=email]","text":"user@example.com"}
{"action":"wait","params":{"selector":".loaded"}}
{"action":"scroll","params":{"direction":"down","amount":800}}
```

Information:

```bash
browser-cli get-title
browser-cli get-url
browser-cli get-text e10
browser-cli get-html ".result" --outer
browser-cli get-count "a[href]"
browser-cli is-visible ".modal"
```

User handoff:

```bash
browser-cli agent notify \
  --type user_action_required \
  --title "需要用户处理" \
  --message "请在 Why Browser 当前页面完成操作，完成后点击继续"

browser-cli agent takeover-status
browser-cli agent handoff
```

During takeover, Why Browser records non-sensitive user operation summaries such as click, input, navigation, submit, key, and scroll. Read `userControl.latestEvent`, `userControl.recentEvents`, and `userControl.lastResult` from `agent takeover-status` or `agent status` to understand what changed before retrying the browser action.

Screenshots, only when explicitly requested:

```bash
browser-cli screenshot --output artifacts/snap.png
browser-cli screenshot --full-page --scale 2 --output artifacts/full.png
```

## Flight Workflow

Normalize cities first:

```bash
browser-cli flight code --city 杭州
browser-cli flight code --iata HGH
```

Check URL generation:

```bash
browser-cli flight url --platform ctrip --from HGH --to BJS --date 2026-06-01
```

Query results:

```bash
browser-cli -t 120000 flight query \
  --platform all \
  --from HGH --to BJS \
  --date 2026-06-01 \
  --start 06:00 --end 18:00 \
  --direct-only \
  --top 10 \
  --sort total_price_asc \
  --output json \
  --continue-on-error
```

Only capture flight evidence when explicitly requested:

```bash
browser-cli flight shot \
  --platform fliggy \
  --flight-no 3U6354 \
  --from INC --to HGH \
  --date 2026-06-01 \
  --output artifacts/evidence/fliggy-3U6354.png
```

## References

- Use `examples.md` for longer command examples.
- Use `references/city-codes.cn.md` for city-code dataset notes.
- Use `references/maintenance.md` for repo-specific maintenance and verification details.
