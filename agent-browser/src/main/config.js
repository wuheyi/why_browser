const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DEFAULT_CONTROL_PORT = 19224;

function normalizeUrl(input) {
  const value = String(input || 'about:blank').trim();
  if (!value) return 'about:blank';
  if (/^about:/i.test(value)) return value;
  if (/^https?:/i.test(value)) return value;
  if (/^file:/i.test(value)) return value;
  return `https://${value}`;
}

function safeProfileName(value) {
  return String(value || 'agent-default').replace(/[^a-zA-Z0-9._-]/g, '-');
}

function parseArgs(argv) {
  const parsed = {
    controlPort: DEFAULT_CONTROL_PORT,
    profile: 'agent-default',
    url: 'about:blank',
    ephemeral: false,
    controlToken: process.env.BROWSER_CLI_AGENT_CONTROL_TOKEN || ''
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--control-port') parsed.controlPort = Number.parseInt(argv[++i] || String(DEFAULT_CONTROL_PORT), 10);
    else if (arg === '--profile') parsed.profile = argv[++i] || parsed.profile;
    else if (arg === '--url') parsed.url = argv[++i] || parsed.url;
    else if (arg === '--ephemeral') parsed.ephemeral = true;
    else if (arg === '--control-token') parsed.controlToken = argv[++i] || parsed.controlToken;
  }

  if (!Number.isFinite(parsed.controlPort) || parsed.controlPort <= 0) {
    parsed.controlPort = DEFAULT_CONTROL_PORT;
  }

  parsed.profile = safeProfileName(parsed.profile);
  parsed.url = normalizeUrl(parsed.url);
  if (!parsed.controlToken) parsed.controlToken = crypto.randomBytes(18).toString('hex');
  return parsed;
}

function buildPaths(config) {
  const appRoot = path.join(os.homedir(), '.browser-use-cli', 'agent-browser');
  const profileRoot = config.ephemeral
    ? fs.mkdtempSync(path.join(os.tmpdir(), 'browser-use-agent-'))
    : path.join(appRoot, 'profiles', config.profile);
  const logsDir = path.join(appRoot, 'logs');
  const tracesDir = path.join(appRoot, 'traces');
  fs.mkdirSync(profileRoot, { recursive: true });
  fs.mkdirSync(logsDir, { recursive: true });
  fs.mkdirSync(tracesDir, { recursive: true });
  return {
    appRoot,
    profileRoot,
    logsDir,
    tracesDir,
    logFile: path.join(logsDir, 'agent-browser.log')
  };
}

module.exports = {
  DEFAULT_CONTROL_PORT,
  buildPaths,
  normalizeUrl,
  parseArgs,
  safeProfileName
};
