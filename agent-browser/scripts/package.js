const { spawnSync } = require('node:child_process');
const path = require('node:path');

const appRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(appRoot, '..');
const cliRoot = path.join(repoRoot, 'cli-tools');
const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const builderBin = path.join(
  appRoot,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'electron-builder.cmd' : 'electron-builder'
);

function defaultBuilderArgs() {
  if (process.platform === 'darwin') {
    return ['--mac', 'dmg', 'zip', process.arch === 'arm64' ? '--arm64' : '--x64'];
  }
  if (process.platform === 'win32') {
    return ['--win', 'nsis', 'zip'];
  }
  return ['--linux', 'AppImage', 'tar.gz'];
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: appRoot,
    stdio: 'inherit',
    ...options
  });
  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
}

const builderArgs = process.argv.slice(2);
const finalArgs = builderArgs.length > 0 ? builderArgs : defaultBuilderArgs();
if (!finalArgs.includes('--publish')) {
  finalArgs.push('--publish', 'never');
}

if (process.platform === 'darwin' && finalArgs.some((arg) => arg === '--mac' || arg.startsWith('--mac='))) {
  run(process.execPath, [path.join(appRoot, 'scripts', 'build-icons.js')]);
}

run(npmBin, ['run', 'build'], { cwd: cliRoot });

run(builderBin, finalArgs, {
  env: {
    ...process.env,
    CSC_IDENTITY_AUTO_DISCOVERY: 'false'
  }
});
