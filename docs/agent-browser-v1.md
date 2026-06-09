# Agent Browser V1

## Purpose

Agent Browser is the default browser runtime for `browser-cli`. It removes the
Chrome extension install step by launching a standalone Electron Chromium shell
that the agent can control while the user watches the page change.

## Architecture

```text
browser-cli -> daemon HTTP:19223 -> agent-browser HTTP:19224 -> Electron WebContentsView
```

The legacy extension path remains available:

```bash
browser-cli server start --backend extension
```

## CLI

```bash
browser-cli agent start --url https://example.com
browser-cli agent status
browser-cli snapshot
browser-cli click e1
browser-cli agent pause
browser-cli agent resume
browser-cli agent stop
```

Advanced daemon entrypoint:

```bash
browser-cli server start --backend agent-browser
browser-cli server start --backend extension
```

## Runtime Defaults

- Profiles live under `~/.browser-use-cli/agent-browser/profiles/<profile>`.
- The default profile is `agent-default` and is persistent.
- `--ephemeral` creates a temporary Electron user data directory.
- The browser window has a compact light toolbar, low-height tabs, status
  drawer, pause/stop controls, and a virtual cursor overlay.
- Page content is owned by the Electron main process through `WebContentsView`;
  the renderer only owns shell UI. This removes the previous `<webview>` tab
  management layer.
- During agent actions, an overlay view blocks physical pointer input over the
  page. Keyboard input into the active page is also blocked while the agent is
  dispatching commands.
- All browser actions run through a serial queue, so overlapping CLI commands do
  not interleave page input.
- The daemon supervises the Electron runtime with heartbeat checks and restarts
  it when the control port disconnects or the browser process exits.
- Action traces are written as JSONL under
  `~/.browser-use-cli/agent-browser/traces`.

## V2 CLI Additions

```bash
browser-cli agent restart
browser-cli agent logs
browser-cli agent profiles
browser-cli agent clean --profile <name>
browser-cli trace list
browser-cli trace show latest
browser-cli trace open latest
```

`browser-cli agent status` includes runtime diagnostics such as `browserPid`,
`controlPort`, `lastHeartbeatAt`, `restartCount`, `activeTab`, `queue`, and
`lastAction`.

## Supported V1 Commands

V1 supports the common command surface:

- navigation: `navigate`, `back`, `forward`, `reload`, `wait`
- tabs: `tabs`, `tab`, `new-tab`, `close-tab`
- snapshots: `snapshot`, including `snapshotVersion` and URL-bound ref metadata
- pointer/input: `click`, `dblclick`, `hover`, `drag`, `fill`, `type`,
  `input-text`, `focus`, `select`, `check`, `uncheck`, `press`
- scrolling and info: `scroll`, `scroll-into-view`, `get-title`, `get-url`,
  `get-text`, `get-value`, `get-html`, `get-attr`, `get-count`, `get-box`,
  `is-visible`
- screenshots: `screenshot`, including full-page CDP screenshot

The following extension-era commands are intentionally disabled or unsupported
until they get explicit safety/UI handling: `eval`, `download-image`, `upload`,
`pdf`, and `shadow-input`.
