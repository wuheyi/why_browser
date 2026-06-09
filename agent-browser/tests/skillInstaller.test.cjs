const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { installBundledCli } = require('../src/main/skillInstaller');

function writeFile(file, content = '') {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function makeCliSource(root) {
  const source = path.join(root, 'cli-tools-source');
  writeFile(path.join(source, 'package.json'), '{"type":"module"}\n');
  writeFile(path.join(source, 'bin', 'browser-cli.js'), '#!/usr/bin/env node\nimport "../dist/browser-cli/index.js";\n');
  writeFile(path.join(source, 'dist', 'browser-cli', 'index.js'), 'console.log("browser-cli test");\n');
  writeFile(path.join(source, 'node_modules', 'commander', 'index.js'));
  writeFile(path.join(source, 'node_modules', 'ws', 'index.js'));
  writeFile(path.join(source, 'node_modules', 'typescript', 'index.js'));
  return source;
}

test('installBundledCli installs the user CLI and shim', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'why-browser-cli-install-'));
  try {
    const sourcePath = makeCliSource(root);
    const homeDir = path.join(root, 'home');
    const result = installBundledCli({
      app: { isPackaged: false },
      homeDir,
      sourcePath
    });

    assert.equal(result.installed, true);
    assert.equal(result.error, null);
    assert.equal(result.path, path.join(homeDir, '.browser-use-cli', 'cli-tools'));
    assert.equal(result.binPath, path.join(homeDir, '.browser-use-cli', 'bin', 'browser-cli'));
    assert.equal(fs.existsSync(path.join(result.path, 'bin', 'browser-cli.js')), true);
    assert.equal(fs.existsSync(path.join(result.path, 'dist', 'browser-cli', 'index.js')), true);
    assert.equal(fs.existsSync(path.join(result.path, 'node_modules', 'commander', 'index.js')), true);
    assert.equal(fs.existsSync(path.join(result.path, 'node_modules', 'ws', 'index.js')), true);
    assert.equal(fs.existsSync(path.join(result.path, 'node_modules', 'typescript', 'index.js')), false);
    assert.match(fs.readFileSync(result.binPath, 'utf8'), /exec node .*browser-cli\.js/);
    assert.equal((fs.statSync(result.binPath).mode & 0o111) !== 0, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
