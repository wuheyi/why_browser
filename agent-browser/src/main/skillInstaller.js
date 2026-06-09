const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SKILL_NAME = 'browser-cli';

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

function bundledSkillSource({ app }) {
  const packagedSource = path.join(process.resourcesPath, 'skills', SKILL_NAME);
  if (app.isPackaged && sourceExists(packagedSource)) return packagedSource;

  const devSource = path.resolve(__dirname, '..', '..', '..', SKILL_NAME);
  if (sourceExists(devSource)) return devSource;

  return packagedSource;
}

function copySkillDirectory(sourcePath, targetPath) {
  fs.cpSync(sourcePath, targetPath, {
    recursive: true,
    force: true,
    filter: (entry) => path.basename(entry) !== '.DS_Store'
  });
}

function installBundledSkill({ app }) {
  const sourcePath = bundledSkillSource({ app });
  const skillsRoot = path.join(os.homedir(), '.browser-use-cli', 'skills');
  const targetPath = path.join(skillsRoot, SKILL_NAME);
  const instruction = `将 ${targetPath} 目录的这个 skill 安装到 Codex 或者 Claude Code 之类的智能体工具中。`;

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

module.exports = {
  installBundledSkill
};
