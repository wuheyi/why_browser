#!/usr/bin/env node
/**
 * browser-cli - Browser DOM automation CLI tool
 *
 * Uses a daemon server architecture:
 * - `browser-cli server start` - Start daemon (WebSocket for Extension, HTTP for CLI)
 * - Other commands connect to daemon via HTTP
 */
import { Command } from 'commander';
import { setClientConfig } from './websocket/client.js';
import { registerServerCommands } from './commands/server.js';
import { registerSnapshotCommand } from './commands/snapshot.js';
import { registerElementCommands } from './commands/element.js';
import { registerKeyCommands } from './commands/keys.js';
import { registerScrollCommands } from './commands/scroll.js';
import { registerNavigateCommands } from './commands/navigate.js';
import { registerTabCommands } from './commands/tabs.js';
import { registerInfoCommands } from './commands/info.js';
import { registerFlightCommands } from './commands/flight.js';
import { registerScreenshotCommand } from './commands/screenshot.js';
const program = new Command();
const HELP_TEXT = `
Browser DOM automation CLI tool via Chrome Extension.

Architecture:
  CLI ──HTTP──> Daemon Server ──WebSocket──> Chrome Extension ──> Browser

Quick Start:
  1. Install Chrome Extension (connects to WebSocket port 19222)
  2. browser-cli server start     # Start daemon server
  3. browser-cli snapshot         # Capture page DOM
  4. browser-cli click <ref>      # Interact with elements

Commands by Category:

  Server Management:
    server start [-f]             Start daemon (use -f for foreground/debug)
    server stop                   Stop daemon
    server status                 Check daemon and extension connection
    server restart                Restart daemon

  Navigation:
    navigate <url>                Navigate to URL
    back                          Go back in history
    forward                       Go forward in history
    reload                        Reload current page
    wait [options]                Wait for condition (--ms, --text, --selector)

  Tab Management:
    tabs                          List all open tabs
    tab <index>                   Switch to tab by index (0-based)
    new-tab [url]                 Open new tab (optionally with URL)
    close-tab [index]             Close tab (current if no index)

  Page Snapshot:
    snapshot [options]            Capture DOM snapshot
                                  --no-interactive   Include non-interactive nodes
                                  --no-compact       Keep structural branches
                                  --depth <n>        Maximum tree depth (default: 6)
                                  --selector <css>   Scope snapshot to selector
                                  --max-refs <n>     Limit refs (default: 80)
                                  --max-chars <n>    Limit snapshot chars (default: 12000)
                                  --cursor           Include cursor-interactive elements
                                  --full-page        Include offscreen nodes

  Screenshots:
    screenshot [options]          Capture screenshot of current page
                                  --full-page        Capture full-page long screenshot
                                  --scroll           Alias of --full-page (scrolling screenshot)
                                  --output <path>    Save PNG file to local path

  Element Interaction:
    click <ref>                   Click element
    dblclick <ref>                Double-click element
    hover <ref>                   Hover over element
    focus <ref>                   Focus element
    fill <ref> <text>             Clear input and fill with text
    type <ref> <text>             Type text into element (append)
    select <ref> <value>          Select dropdown option
    check <ref>                   Check checkbox
    uncheck <ref>                 Uncheck checkbox
    drag <source> <target>        Drag element to target
    upload <ref>                  Trigger file upload

  Keyboard:
    press <key>                   Press key (e.g., Enter, Control+a, Shift+Tab)
    keydown <key>                 Hold down key
    keyup <key>                   Release key

  Scrolling:
    scroll <direction>            Scroll page (up/down/left/right)
                                  --amount <px>  Pixels to scroll (default: 500)
    scroll-into-view <ref>        Scroll element into viewport

  Information:
    get-title                     Get page title
    get-url                       Get current URL
    get-text <ref>                Get element text content
    get-value <ref>               Get input element value
    get-html <ref>                Get element HTML (--outer for outer HTML)
    get-attr <ref> <attr>         Get element attribute
    get-count <selector>          Count matching elements
    get-box <ref>                 Get element bounding box
    is-visible <ref>              Check element visibility

  Flight Helpers:
    flight code --city <name>     Lookup city IATA code by city alias
    flight code --iata <code>     Reverse lookup city by IATA
    flight url --platform <p> ... Build result URL for one platform
    flight shot --platform ...     Locate one flight row then screenshot it
    flight query --platform all ... Query/aggregate flights in JSON

Element Reference (<ref>):
  Use element references from 'snapshot' output, e.g., "@e1", "e1", "e2", etc.
  Or use CSS selectors directly, e.g., "#submit-btn", ".nav-link"

Examples:
  browser-cli server start                    # Start daemon
  browser-cli navigate https://example.com    # Open website
  browser-cli snapshot                        # Get page DOM with refs
  browser-cli click e5                        # Click element ref "e5"
  browser-cli fill e3 "hello@example.com"     # Fill input field
  browser-cli press Enter                     # Press Enter key
  browser-cli scroll down --amount 1000       # Scroll down 1000px
  browser-cli wait --selector ".loaded"       # Wait for element
  browser-cli tabs                            # List all tabs
  browser-cli get-text e10                    # Get text of element
  browser-cli flight code --city 杭州          # City alias -> IATA
  browser-cli flight url --platform ctrip --from HGH --to INC --date 2026-02-21
  browser-cli flight shot --platform fliggy --flight-no 3U6354 --from INC --to HGH --date 2026-02-20

Output:
  All commands output JSON for easy parsing:
  {"success": true, "data": {...}}
  {"success": false, "error": "..."}
`;
program
    .name('browser-cli')
    .description('Browser DOM automation CLI tool via Chrome Extension')
    .version('1.0.0')
    .option('-t, --timeout <ms>', 'Command timeout in milliseconds', '30000')
    .addHelpText('after', HELP_TEXT)
    .hook('preAction', (thisCommand) => {
    const opts = thisCommand.opts();
    setClientConfig(undefined, parseInt(opts.timeout, 10));
});
// Register server management commands first
registerServerCommands(program);
// Register all browser commands
registerSnapshotCommand(program);
registerElementCommands(program);
registerKeyCommands(program);
registerScrollCommands(program);
registerNavigateCommands(program);
registerTabCommands(program);
registerInfoCommands(program);
registerScreenshotCommand(program);
registerFlightCommands(program);
program.parse();
//# sourceMappingURL=index.js.map