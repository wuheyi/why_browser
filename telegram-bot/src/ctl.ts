#!/usr/bin/env node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(moduleDir, '..');
const mainEntry = path.join(projectRoot, 'dist', 'main.js');
const runtimeDir = process.env.TELEGRAM_BOT_RUNTIME_DIR
  ? path.resolve(process.env.TELEGRAM_BOT_RUNTIME_DIR)
  : path.join(os.homedir(), '.telegram-flight-bot');
const pidFile = path.join(runtimeDir, 'telegram-bot.pid');
const logFile = path.join(runtimeDir, 'bot.out');

function printUsage(): void {
  console.log(`Usage: telegram-flight-bot <command>

Commands:
  start    Start bot in background
  restart  Restart bot
  stop     Stop running bot
  status   Show bot status`);
}

function ensureParentDir(filePath: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === 'ESRCH') {
      return false;
    }
    if (err.code === 'EPERM') {
      return true;
    }
    throw error;
  }
}

function readPidFile(): number | null {
  if (!fs.existsSync(pidFile)) {
    return null;
  }

  const raw = fs.readFileSync(pidFile, 'utf8').trim();
  const pid = Number.parseInt(raw, 10);
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new Error(`Invalid pid file: ${pidFile}`);
  }
  return pid;
}

function removePidFile(): void {
  fs.rmSync(pidFile, { force: true });
}

function signalProcessGroup(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-pid, signal);
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === 'ESRCH') {
      return;
    }
    if (err.code === 'EPERM') {
      process.kill(pid, signal);
      return;
    }
    throw error;
  }
}

async function startBot(): Promise<void> {
  if (!fs.existsSync(mainEntry)) {
    throw new Error(`Missing build output: ${mainEntry}. Run "npm run build" first.`);
  }

  const existingPid = readPidFile();
  if (existingPid !== null && isRunning(existingPid)) {
    console.log(`running (pid ${existingPid})`);
    return;
  }
  if (existingPid !== null) {
    removePidFile();
  }

  ensureParentDir(pidFile);
  ensureParentDir(logFile);
  const logFd = fs.openSync(logFile, 'a');

  const child = spawn(process.execPath, [mainEntry], {
    cwd: projectRoot,
    env: process.env,
    detached: true,
    stdio: ['ignore', logFd, logFd]
  });
  child.unref();
  fs.closeSync(logFd);

  if (!child.pid) {
    throw new Error('Bot failed to start');
  }

  fs.writeFileSync(pidFile, `${child.pid}\n`, 'utf8');

  await delay(400);
  if (!isRunning(child.pid)) {
    removePidFile();
    throw new Error(`Bot exited immediately. Check log: ${logFile}`);
  }

  console.log(`started (pid ${child.pid})`);
}

async function stopBot(): Promise<void> {
  const pid = readPidFile();
  if (pid === null) {
    console.log('not running');
    return;
  }

  if (!isRunning(pid)) {
    removePidFile();
    console.log('not running (stale pid file removed)');
    return;
  }

  signalProcessGroup(pid, 'SIGTERM');
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (!isRunning(pid)) {
      removePidFile();
      console.log(`stopped (pid ${pid})`);
      return;
    }
    await delay(250);
  }

  signalProcessGroup(pid, 'SIGKILL');
  removePidFile();
  console.log(`killed (pid ${pid})`);
}

async function restartBot(): Promise<void> {
  await stopBot();
  await startBot();
}

function showStatus(): void {
  const pid = readPidFile();
  if (pid === null) {
    console.log('stopped');
    return;
  }

  if (!isRunning(pid)) {
    removePidFile();
    console.log('stopped (stale pid file removed)');
    return;
  }

  console.log(`running (pid ${pid})`);
}

async function main(): Promise<void> {
  const command = process.argv[2];
  if (!command || command === '-h' || command === '--help') {
    printUsage();
    process.exit(command ? 0 : 1);
  }

  if (command === 'start') {
    await startBot();
    return;
  }
  if (command === 'restart') {
    await restartBot();
    return;
  }
  if (command === 'stop') {
    await stopBot();
    return;
  }
  if (command === 'status') {
    showStatus();
    return;
  }

  printUsage();
  process.exit(1);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`error: ${message}`);
  process.exit(1);
});
