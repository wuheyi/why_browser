import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AGENT_BROWSER_PORT,
  defaultDaemonOptions,
  normalizeBackendName
} from '../dist/browser-cli/server/backends/index.js';
import { isCleanAgentBrowserExit } from '../dist/browser-cli/server/backends/agentBrowser.js';

test('normalizeBackendName defaults to agent-browser', () => {
  assert.equal(normalizeBackendName(undefined), 'agent-browser');
  assert.equal(normalizeBackendName('agent-browser'), 'agent-browser');
  assert.equal(normalizeBackendName('anything-else'), 'agent-browser');
});

test('normalizeBackendName preserves extension backend', () => {
  assert.equal(normalizeBackendName('extension'), 'extension');
});

test('agent browser control port is stable', () => {
  assert.equal(AGENT_BROWSER_PORT, 19224);
});

test('default daemon options preserve agent-browser supervisor env', () => {
  const previousBackend = process.env.BROWSER_CLI_BACKEND;
  const previousToken = process.env.BROWSER_CLI_AGENT_CONTROL_TOKEN;
  process.env.BROWSER_CLI_BACKEND = 'agent-browser';
  process.env.BROWSER_CLI_AGENT_CONTROL_TOKEN = 'test-token';
  try {
    const options = defaultDaemonOptions();
    assert.equal(options.backend, 'agent-browser');
    assert.equal(options.agent.controlToken, 'test-token');
  } finally {
    if (previousBackend === undefined) delete process.env.BROWSER_CLI_BACKEND;
    else process.env.BROWSER_CLI_BACKEND = previousBackend;
    if (previousToken === undefined) delete process.env.BROWSER_CLI_AGENT_CONTROL_TOKEN;
    else process.env.BROWSER_CLI_AGENT_CONTROL_TOKEN = previousToken;
  }
});

test('agent browser clean exit is treated as user close only', () => {
  assert.equal(isCleanAgentBrowserExit(0, null), true);
  assert.equal(isCleanAgentBrowserExit(1, null), false);
  assert.equal(isCleanAgentBrowserExit(null, 'SIGTERM'), false);
});
