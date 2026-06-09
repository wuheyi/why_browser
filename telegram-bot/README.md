# Telegram Flight Bot (Codex App Server)

Telegram bot for flight price assistant using local `codex app-server` and your existing `browser-cli` stack.

## Features

- Long polling Telegram bot
- Optional private access via user-id allowlist
- Multi-session conversation control
  - `/new [name]`
  - `/sessions`
  - `/use <conversation_id>`
  - `/status`
  - `/cancel`
  - `/help`
- Asynchronous queue with global concurrency = 1
- Final-only output mode: one reply is sent after turn completion (no streaming deltas)
- Raw passthrough output: final Codex output is delivered without rewriting (split into Telegram-safe chunks)
- Preflight health check before each user turn:
  - `browser-cli server status`

## Environment

Copy `.env.example` and set values:

- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_ALLOWED_USER_IDS` (optional; empty or `*` = allow all users, otherwise comma-separated integers)
- `CODEX_APP_SERVER_CMD` (default: `codex app-server`)
- `CODEX_APP_SERVER_CWD` (your repo root)
- `STATE_FILE`
- `QUEUE_LIMIT`
- `MAX_TELEGRAM_MSG_LEN`
- `APP_SERVER_REQUEST_TIMEOUT_MS`
- `TURN_TIMEOUT_MS`
  - inactivity timeout for one turn (default `1800000`)
- `BROWSER_CLI_HEALTHCHECK_CMD`
- `BROWSER_HEALTHCHECK_TIMEOUT_MS`
- Optional: `CODEX_HOME`

## Run

```bash
cd /Users/wuheyi/Documents/code/browser-use-cli/telegram-bot
npm install
npm run build
npm run start
```

## Global CLI Install

```bash
cd /Users/wuheyi/Documents/code/browser-use-cli/telegram-bot
npm install
npm run build
npm link
```

After that, you can manage the bot with:

```bash
telegram-flight-bot start
telegram-flight-bot restart
telegram-flight-bot stop
telegram-flight-bot status
```

Notes:

- `start` runs in background and writes logs to `~/.telegram-flight-bot/bot.out`
- PID file is `~/.telegram-flight-bot/telegram-bot.pid`
- `stop` first sends `SIGTERM`, then `SIGKILL` if still alive after 10s
- `restart` runs `stop` then `start`
- `status` reports `running (pid ...)` or `stopped`
- Bot replies now use Telegram `HTML` rendering first, then automatically fall back to plain text if Telegram rejects a chunk.
- Markdown tables are auto-converted to fenced code blocks for better Telegram readability.
- Web page preview is disabled to avoid large link cards interrupting result readability.
- HTML-like model output is normalized before sending (unsupported tags are converted), and fallback text strips tags to avoid raw `<...>` leaking to users.
- While a job is running, the bot shows Telegram native "typing..." status instead of verbose acceptance text with job IDs.

## Notes

- The bot auto-denies approval requests (`execCommandApproval` / `applyPatchApproval`) and returns an approval-required message.
- If your global Codex config is invalid for app-server startup, use a clean `CODEX_HOME` for this bot process.
- App-server protocol naming in current Codex builds uses methods like `newConversation`, `listConversations`, `sendUserMessage`, `interruptConversation`; wrappers are provided in code to match the initial plan vocabulary.
