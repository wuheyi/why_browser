const { spawnSync } = require('node:child_process');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..', '..');
const cli = path.join(repoRoot, 'cli-tools', 'bin', 'browser-cli.js');

function run(args, timeout = 30000) {
  const result = spawnSync('node', [cli, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    timeout
  });
  const output = `${result.stdout || ''}${result.stderr || ''}`.trim();
  if (result.status !== 0) {
    throw new Error(`browser-cli ${args.join(' ')} failed:\n${output}`);
  }
  const line = output.split('\n').filter(Boolean).at(-1);
  if (!line) return {};
  return JSON.parse(line);
}

try {
  run(['agent', 'start', '--profile', 'smoke', '--url', 'https://example.com'], 45000);
  run(['wait', '--ms', '800']);
  const snapshot = run(['snapshot']);
  if (snapshot.success !== true) throw new Error('snapshot did not succeed');
  const title = run(['get-title']);
  if (title.success !== true) throw new Error('get-title did not succeed');
  run(['agent', 'stop']);
  console.log(JSON.stringify({ success: true, title: title.data?.title || null }));
} catch (error) {
  try {
    run(['agent', 'stop']);
  } catch {
    // ignore cleanup errors
  }
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
