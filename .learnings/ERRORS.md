# Error Log

## [ERR-20260507-001] rsync

**Logged**: 2026-05-07T00:00:00+08:00
**Priority**: low
**Status**: pending
**Area**: tooling

### Summary
`rsync -a --delete` can fail in this Codex desktop environment with `setpgid: Operation not permitted`.

### Details
While syncing the `browser-cli` skill into `/Users/wuheyi/.codex/skills/browser-cli`, `rsync` exited with code 14 before copying files. A plain `rm -rf` plus `cp -R` completed the same local sync successfully.

### Suggested Action
Prefer `cp -R` for local skill directory syncs in this environment when `rsync` is not required.

### Metadata
- Source: error
- Related Files: browser-cli/SKILL.md
- Tags: codex-desktop, skills, filesystem

---

## [ERR-20260508-001] computer-use/get_app_state

**Logged**: 2026-05-08T11:45:00+08:00
**Priority**: low
**Status**: pending
**Area**: tooling

### Summary
Computer Use timed out when targeting the Electron app by name during Why Browser visual verification.

### Error
```text
tool call failed for `computer-use/get_app_state`
Caused by: timed out awaiting tools/call after 120s
```

### Context
- Attempted to inspect the running Why Browser window after adding a login-required border highlight.
- `list_apps` showed the app as `Electron — com.github.Electron [running]`, but `get_app_state` with `Electron` timed out.
- A fallback `screencapture` produced a black image in this environment, so visual verification relied on runtime state and code inspection.

### Suggested Fix
Prefer app-specific bundle IDs or browser-native screenshots when possible; if Electron window capture remains unreliable, add a lightweight renderer/preload DOM smoke check instead of relying on desktop screenshots.

### Metadata
- Reproducible: unknown
- Related Files: agent-browser/src/pagePreload.js

---
