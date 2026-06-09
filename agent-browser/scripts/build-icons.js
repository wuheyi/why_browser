const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const appRoot = path.resolve(__dirname, '..');
const sourceSvg = path.join(appRoot, 'src', 'renderer', 'assets', 'app-icon.svg');
const buildDir = path.join(appRoot, 'build');
const iconsetDir = path.join(buildDir, 'icon.iconset');
const iconPath = path.join(buildDir, 'icon.icns');

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: appRoot,
    encoding: 'utf8',
    ...options
  });
  if (result.status !== 0) {
    const output = `${result.stdout || ''}${result.stderr || ''}`.trim();
    throw new Error(`${command} ${args.join(' ')} failed${output ? `:\n${output}` : ''}`);
  }
  return result;
}

function requireMacTool(name) {
  const result = spawnSync('which', [name], { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`Missing required macOS tool: ${name}`);
  }
}

function renderSvgToPng() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'why-browser-icon-'));
  try {
    run('qlmanage', ['-t', '-s', '1024', '-o', tempDir, sourceSvg], { stdio: 'ignore' });
    const rendered = fs.readdirSync(tempDir).find((file) => file.endsWith('.png'));
    if (!rendered) {
      throw new Error('Quick Look did not produce a PNG for the app icon');
    }
    const renderedPath = path.join(tempDir, rendered);
    const sourcePng = path.join(buildDir, 'icon-1024.png');
    fs.copyFileSync(renderedPath, sourcePng);
    return sourcePng;
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

function writeIconset(sourcePng) {
  fs.rmSync(iconsetDir, { recursive: true, force: true });
  fs.mkdirSync(iconsetDir, { recursive: true });

  const entries = [
    ['icon_16x16.png', 16],
    ['icon_16x16@2x.png', 32],
    ['icon_32x32.png', 32],
    ['icon_32x32@2x.png', 64],
    ['icon_128x128.png', 128],
    ['icon_128x128@2x.png', 256],
    ['icon_256x256.png', 256],
    ['icon_256x256@2x.png', 512],
    ['icon_512x512.png', 512],
    ['icon_512x512@2x.png', 1024]
  ];

  for (const [filename, size] of entries) {
    run('sips', ['-z', String(size), String(size), sourcePng, '--out', path.join(iconsetDir, filename)], {
      stdio: 'ignore'
    });
  }

  fs.rmSync(iconPath, { force: true });
  run('iconutil', ['-c', 'icns', iconsetDir, '-o', iconPath], { stdio: 'ignore' });
}

function main() {
  if (process.platform !== 'darwin') {
    console.log('Skipping macOS icon generation on non-macOS host.');
    return;
  }
  if (!fs.existsSync(sourceSvg)) {
    throw new Error(`App icon source not found: ${sourceSvg}`);
  }
  requireMacTool('qlmanage');
  requireMacTool('sips');
  requireMacTool('iconutil');
  fs.mkdirSync(buildDir, { recursive: true });
  const sourcePng = renderSvgToPng();
  writeIconset(sourcePng);
  fs.rmSync(sourcePng, { force: true });
  fs.rmSync(iconsetDir, { recursive: true, force: true });
  console.log(`Wrote ${iconPath}`);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
