## [LRN-20260508-001] correction

**Logged**: 2026-05-08T11:34:41+08:00
**Priority**: high
**Status**: resolved
**Area**: backend

### Summary
Domestic core website automation should run an explicit login-state precheck before relying on public page extraction.

### Details
The flight query workflow parsed public Ctrip/Fliggy result pages and reported prices without recognizing that the user was not logged in. The user clarified this should not be Ctrip-specific: sites such as Xiaohongshu and Bilibili also need a general login judgment step before scraping, searching, booking, posting, or reading personalized content.

### Suggested Action
Use `browser-cli login check` or `browser-cli login require` before automating login-preferred domestic sites; trigger user takeover when login is required or the state is unknown for those sites.

### Metadata
- Source: user_feedback
- Related Files: cli-tools/src/browser-cli/commands/login.ts, cli-tools/src/browser-cli/commands/login/rules.ts, browser-cli/SKILL.md
- Tags: browser-cli, login-detection, user-takeover, domestic-sites

### Resolution
- **Resolved**: 2026-05-08T11:34:41+08:00
- **Notes**: Added `browser-cli login` subcommands and updated the browser-cli skill guidance.

---
