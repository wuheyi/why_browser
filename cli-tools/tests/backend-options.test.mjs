import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  AGENT_BROWSER_PORT,
  defaultDaemonOptions,
  normalizeBackendName
} from '../dist/browser-cli/server/backends/index.js';
import {
  isCleanAgentBrowserExit,
  isControlPortBlockedResponse,
  resolveAgentControlToken,
  resolveAgentBrowserLaunchTarget
} from '../dist/browser-cli/server/backends/agentBrowser.js';

function withCleanBrowserEnv(fn) {
  const previousApp = process.env.BROWSER_CLI_AGENT_BROWSER_APP;
  const previousDir = process.env.BROWSER_CLI_AGENT_BROWSER_DIR;
  delete process.env.BROWSER_CLI_AGENT_BROWSER_APP;
  delete process.env.BROWSER_CLI_AGENT_BROWSER_DIR;
  try {
    return fn();
  } finally {
    if (previousApp === undefined) delete process.env.BROWSER_CLI_AGENT_BROWSER_APP;
    else process.env.BROWSER_CLI_AGENT_BROWSER_APP = previousApp;
    if (previousDir === undefined) delete process.env.BROWSER_CLI_AGENT_BROWSER_DIR;
    else process.env.BROWSER_CLI_AGENT_BROWSER_DIR = previousDir;
  }
}

function makeInstalledApp(root) {
  const appPath = path.join(root, 'Why Browser.app');
  const executable = path.join(appPath, 'Contents', 'MacOS', 'Why Browser');
  fs.mkdirSync(path.dirname(executable), { recursive: true });
  fs.writeFileSync(executable, '#!/bin/sh\n');
  fs.chmodSync(executable, 0o755);
  return { appPath, executable };
}

function makeDevDir(root) {
  const appDir = path.join(root, 'agent-browser');
  fs.mkdirSync(path.join(appDir, 'node_modules', '.bin'), { recursive: true });
  fs.writeFileSync(path.join(appDir, 'package.json'), '{}');
  fs.writeFileSync(path.join(appDir, 'node_modules', '.bin', 'electron'), '');
  return appDir;
}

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

test('agent browser control token persists per profile and port', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-cli-token-'));
  try {
    const first = resolveAgentControlToken({
      profile: 'agent-default',
      controlPort: 19224,
      rootDir: root
    });
    const second = resolveAgentControlToken({
      profile: 'agent-default',
      controlPort: 19224,
      rootDir: root
    });
    const otherProfile = resolveAgentControlToken({
      profile: 'other',
      controlPort: 19224,
      rootDir: root
    });

    assert.equal(first, second);
    assert.notEqual(first, otherProfile);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('explicit agent browser control token wins over persisted token', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-cli-token-explicit-'));
  try {
    assert.equal(resolveAgentControlToken({
      explicitToken: 'provided-token',
      profile: 'agent-default',
      controlPort: 19224,
      rootDir: root
    }), 'provided-token');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('agent browser occupied control port blocks another launch', () => {
  assert.equal(isControlPortBlockedResponse({
    success: false,
    error: 'Invalid Why Browser control token',
    statusCode: 401
  }), true);
  assert.equal(isControlPortBlockedResponse({
    success: false,
    error: 'Not found',
    statusCode: 404
  }), true);
  assert.equal(isControlPortBlockedResponse({
    success: false,
    error: 'ECONNREFUSED'
  }), false);
});

test('agent browser launch target prefers installed Why Browser app', () => withCleanBrowserEnv(() => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-cli-target-'));
  try {
    const app = makeInstalledApp(root);
    const devDir = makeDevDir(root);
    const target = resolveAgentBrowserLaunchTarget({
      installedAppPaths: [app.appPath],
      devDir,
      platform: 'darwin'
    });
    assert.equal(target.kind, 'installed-app');
    assert.equal(target.executable, app.executable);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}));

test('agent browser launch target allows explicit development dir', () => withCleanBrowserEnv(() => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-cli-dev-target-'));
  try {
    const app = makeInstalledApp(root);
    const devDir = makeDevDir(root);
    const target = resolveAgentBrowserLaunchTarget({
      agentBrowserDir: devDir,
      installedAppPaths: [app.appPath],
      platform: 'darwin'
    });
    assert.equal(target.kind, 'dev-dir');
    assert.equal(target.appDir, devDir);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}));
