const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SKILL_NAME = 'browser-cli';
const CLI_NAME = 'browser-cli';
const CLI_RESOURCE_NAME = 'cli-tools';
const CLI_DEPENDENCIES = ['commander', 'ws'];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function sourceExists(sourcePath) {
  try {
    return fs.statSync(path.join(sourcePath, 'SKILL.md')).isFile();
  } catch {
    return false;
  }
}

function cliSourceExists(sourcePath) {
  try {
    return fs.statSync(path.join(sourcePath, 'bin', 'browser-cli.js')).isFile()
      && fs.statSync(path.join(sourcePath, 'dist', 'browser-cli', 'index.js')).isFile()
      && fs.statSync(path.join(sourcePath, 'package.json')).isFile();
  } catch {
    return false;
  }
}

function bundledSkillSource({ app }) {
  const resourcesPath = process.resourcesPath || '';
  const packagedSource = path.join(resourcesPath, 'skills', SKILL_NAME);
  if (app.isPackaged && sourceExists(packagedSource)) return packagedSource;

  const devSource = path.resolve(__dirname, '..', '..', '..', SKILL_NAME);
  if (sourceExists(devSource)) return devSource;

  return packagedSource;
}

function bundledCliSource({ app }) {
  const resourcesPath = process.resourcesPath || '';
  const packagedSource = path.join(resourcesPath, CLI_RESOURCE_NAME);
  if (app.isPackaged && cliSourceExists(packagedSource)) return packagedSource;

  const devSource = path.resolve(__dirname, '..', '..', '..', CLI_RESOURCE_NAME);
  if (cliSourceExists(devSource)) return devSource;

  return packagedSource;
}

function copySkillDirectory(sourcePath, targetPath) {
  fs.cpSync(sourcePath, targetPath, {
    recursive: true,
    force: true,
    filter: (entry) => path.basename(entry) !== '.DS_Store'
  });
}

function copyPath(sourcePath, targetPath) {
  fs.rmSync(targetPath, { recursive: true, force: true });
  fs.cpSync(sourcePath, targetPath, {
    recursive: true,
    force: true,
    filter: (entry) => path.basename(entry) !== '.DS_Store'
  });
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

function writeCliShim({ binPath, targetPath }) {
  const cliEntry = path.join(targetPath, 'bin', 'browser-cli.js');
  const content = [
    '#!/bin/sh',
    `exec node ${shellQuote(cliEntry)} "$@"`,
    ''
  ].join('\n');
  fs.writeFileSync(binPath, content, { mode: 0o755 });
  fs.chmodSync(binPath, 0o755);
}

function copyCliDirectory(sourcePath, targetPath) {
  ensureDir(targetPath);
  copyPath(path.join(sourcePath, 'bin'), path.join(targetPath, 'bin'));
  copyPath(path.join(sourcePath, 'dist'), path.join(targetPath, 'dist'));
  fs.copyFileSync(path.join(sourcePath, 'package.json'), path.join(targetPath, 'package.json'));

  const nodeModulesTarget = path.join(targetPath, 'node_modules');
  ensureDir(nodeModulesTarget);
  for (const dependency of CLI_DEPENDENCIES) {
    const dependencySource = path.join(sourcePath, 'node_modules', dependency);
    if (!fs.existsSync(dependencySource)) {
      throw new Error(`Bundled CLI dependency is missing: ${dependencySource}`);
    }
    copyPath(dependencySource, path.join(nodeModulesTarget, dependency));
  }
}

function installBundledSkill({ app, homeDir = os.homedir(), sourcePath: explicitSourcePath } = {}) {
  const sourcePath = explicitSourcePath || bundledSkillSource({ app });
  const skillsRoot = path.join(homeDir, '.browser-use-cli', 'skills');
  const targetPath = path.join(skillsRoot, SKILL_NAME);
  const instruction = `帮我安装 ${targetPath} 目录的这个 skill`;

  const result = {
    name: SKILL_NAME,
    sourcePath,
    path: targetPath,
    instruction,
    installed: false,
    error: null
  };

  try {
    if (!sourceExists(sourcePath)) {
      throw new Error(`Bundled skill source is missing: ${sourcePath}`);
    }
    ensureDir(skillsRoot);
    copySkillDirectory(sourcePath, targetPath);
    result.installed = true;
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
  }

  return result;
}

function installBundledCli({ app, homeDir = os.homedir(), sourcePath: explicitSourcePath } = {}) {
  const sourcePath = explicitSourcePath || bundledCliSource({ app });
  const cliRoot = path.join(homeDir, '.browser-use-cli', 'cli-tools');
  const binRoot = path.join(homeDir, '.browser-use-cli', 'bin');
  const binPath = path.join(binRoot, CLI_NAME);

  const result = {
    name: CLI_NAME,
    sourcePath,
    path: cliRoot,
    binPath,
    installed: false,
    error: null
  };

  try {
    if (!cliSourceExists(sourcePath)) {
      throw new Error(`Bundled CLI source is missing: ${sourcePath}`);
    }
    ensureDir(binRoot);
    copyCliDirectory(sourcePath, cliRoot);
    writeCliShim({ binPath, targetPath: cliRoot });
    result.installed = true;
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
  }

  return result;
}

module.exports = {
  installBundledCli,
  installBundledSkill
};
