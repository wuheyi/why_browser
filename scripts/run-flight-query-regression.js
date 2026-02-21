#!/usr/bin/env node

const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

const WORKDIR = path.resolve(__dirname, '..');
const ARTIFACT_ROOT = path.join(WORKDIR, 'artifacts', 'flight-regression');
const CLI_BIN = process.env.BROWSER_CLI_BIN || 'browser-cli';

const RUN_LABEL = sanitizeLabel(getArg('--label', 'baseline'));
const CLI_TIMEOUT_MS = parsePositiveInt(getArg('--cli-timeout', '120000'), 120000);
const PROCESS_TIMEOUT_MS = parsePositiveInt(getArg('--process-timeout', '360000'), 360000);

const CASES = [
  { from: 'HGH', to: 'BJS', date: '2026-02-24', start: '06:00', end: '23:00', top: 8, directOnly: false },
  { from: 'BJS', to: 'HGH', date: '2026-02-25', start: '07:00', end: '22:00', top: 10, directOnly: true },
  { from: 'SHA', to: 'CAN', date: '2026-02-26', start: '06:30', end: '21:30', top: 12, directOnly: false },
  { from: 'CAN', to: 'SHA', date: '2026-02-27', start: '08:00', end: '23:30', top: 9, directOnly: true },
  { from: 'SZX', to: 'CTU', date: '2026-02-28', start: '05:30', end: '20:30', top: 15, directOnly: false },
  { from: 'CTU', to: 'SZX', date: '2026-03-01', start: '09:00', end: '23:00', top: 10, directOnly: true },
  { from: 'NKG', to: 'KMG', date: '2026-03-02', start: '06:00', end: '18:30', top: 7, directOnly: false },
  { from: 'KMG', to: 'NKG', date: '2026-03-03', start: '10:00', end: '23:00', top: 11, directOnly: true },
  { from: 'XIY', to: 'PVG', date: '2026-03-04', start: '06:00', end: '22:00', top: 10, directOnly: false },
  { from: 'PVG', to: 'XIY', date: '2026-03-05', start: '07:30', end: '21:30', top: 10, directOnly: true },
  { from: 'TSN', to: 'SZX', date: '2026-03-06', start: '06:00', end: '23:00', top: 8, directOnly: false },
  { from: 'SZX', to: 'TSN', date: '2026-03-07', start: '12:00', end: '23:00', top: 13, directOnly: true },
  { from: 'WUH', to: 'BJS', date: '2026-03-08', start: '06:30', end: '19:30', top: 10, directOnly: false },
  { from: 'BJS', to: 'WUH', date: '2026-03-09', start: '08:30', end: '23:00', top: 10, directOnly: true },
  { from: 'XMN', to: 'HAK', date: '2026-03-10', start: '07:00', end: '20:00', top: 6, directOnly: false },
  { from: 'HAK', to: 'XMN', date: '2026-03-11', start: '09:00', end: '22:00', top: 6, directOnly: true },
  { from: 'CKG', to: 'SHE', date: '2026-03-12', start: '05:00', end: '23:00', top: 8, directOnly: false },
  { from: 'SHE', to: 'CKG', date: '2026-03-13', start: '08:00', end: '21:00', top: 8, directOnly: true },
  { from: 'CGO', to: 'SZX', date: '2026-03-14', start: '06:00', end: '23:00', top: 9, directOnly: false },
  { from: 'SZX', to: 'CGO', date: '2026-03-15', start: '11:00', end: '23:00', top: 9, directOnly: true }
];

const PLATFORM_ORDER = ['qunar', 'jd', 'ctrip', 'tongcheng', 'fliggy'];

function getArg(name, fallback) {
  const idx = process.argv.indexOf(name);
  if (idx < 0) return fallback;
  const value = process.argv[idx + 1];
  if (!value || value.startsWith('--')) return fallback;
  return value;
}

function parsePositiveInt(value, fallback) {
  const n = Number.parseInt(String(value), 10);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return n;
}

function sanitizeLabel(label) {
  return String(label || 'run').trim().replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'run';
}

function parseLastJsonLine(outputText) {
  const lines = String(outputText || '').split('\n').map((line) => line.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    try {
      return JSON.parse(lines[i]);
    } catch {
      // Keep scanning upward.
    }
  }
  return null;
}

function ensureCaseDiversity(cases) {
  const seen = new Set();
  for (const item of cases) {
    const key = `${item.from}-${item.to}-${item.date}-${item.start}-${item.end}-${item.top}-${item.directOnly ? 1 : 0}`;
    if (seen.has(key)) {
      throw new Error(`Duplicated case config: ${key}`);
    }
    seen.add(key);
  }
}

async function runCommand(args) {
  const startedAt = Date.now();
  try {
    const { stdout, stderr } = await execFileAsync(CLI_BIN, args, {
      cwd: WORKDIR,
      timeout: PROCESS_TIMEOUT_MS,
      maxBuffer: 50 * 1024 * 1024
    });
    const parsed = parseLastJsonLine(stdout);
    return {
      ok: Boolean(parsed && parsed.success),
      duration_ms: Date.now() - startedAt,
      stdout: String(stdout || ''),
      stderr: String(stderr || ''),
      parsed
    };
  } catch (error) {
    const stdout = String(error?.stdout || '');
    const stderr = String(error?.stderr || '');
    const parsed = parseLastJsonLine(stdout);
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: Boolean(parsed && parsed.success),
      duration_ms: Date.now() - startedAt,
      stdout,
      stderr,
      parsed,
      error: message
    };
  }
}

function buildRoundFileName(index, testCase) {
  const prefix = String(index + 1).padStart(2, '0');
  return `${prefix}-${testCase.from}-${testCase.to}-${testCase.date}.json`;
}

function pickPlatformDigest(platformStatus, platform) {
  const status = platformStatus?.[platform];
  if (!status) {
    return {
      platform,
      success: false,
      attempts: 0,
      parsed_flights: 0,
      qualified_flights: 0,
      error: 'Missing platform status'
    };
  }
  return {
    platform,
    success: Boolean(status.success),
    attempts: Number(status.attempts || 0),
    parsed_flights: Number(status.parsed_flights || 0),
    qualified_flights: Number(status.qualified_flights || 0),
    error: status.error || null
  };
}

function buildPlatformSummary(rounds) {
  const summary = {};
  for (const platform of PLATFORM_ORDER) {
    summary[platform] = {
      rounds: 0,
      success_rounds: 0,
      failed_rounds: 0,
      total_parsed_flights: 0,
      total_qualified_flights: 0,
      failed_case_indexes: []
    };
  }

  for (const round of rounds) {
    for (const platform of PLATFORM_ORDER) {
      const digest = round.platform_digest.find((item) => item.platform === platform);
      if (!digest) continue;
      const item = summary[platform];
      item.rounds += 1;
      item.total_parsed_flights += digest.parsed_flights;
      item.total_qualified_flights += digest.qualified_flights;
      if (digest.success) {
        item.success_rounds += 1;
      } else {
        item.failed_rounds += 1;
        item.failed_case_indexes.push(round.index + 1);
      }
    }
  }

  return summary;
}

function buildMarkdownReport(runInfo) {
  const lines = [];
  lines.push(`# Flight Regression (${runInfo.label})`);
  lines.push('');
  lines.push(`- Generated at: ${runInfo.generated_at}`);
  lines.push(`- CLI timeout: ${runInfo.cli_timeout_ms} ms`);
  lines.push(`- Process timeout: ${runInfo.process_timeout_ms} ms`);
  lines.push(`- Cases: ${runInfo.case_count}`);
  lines.push('');
  lines.push('## Platform Summary');
  lines.push('');
  lines.push('| Platform | Rounds | Success | Failed | Parsed Flights | Qualified Flights |');
  lines.push('| --- | ---: | ---: | ---: | ---: | ---: |');
  for (const platform of PLATFORM_ORDER) {
    const item = runInfo.platform_summary[platform];
    lines.push(
      `| ${platform} | ${item.rounds} | ${item.success_rounds} | ${item.failed_rounds} | ${item.total_parsed_flights} | ${item.total_qualified_flights} |`
    );
  }
  lines.push('');
  lines.push('## Round Results');
  lines.push('');
  lines.push('| # | Route | Date | Window | Direct | Top | Results | Duration(ms) |');
  lines.push('| ---: | --- | --- | --- | --- | ---: | ---: | ---: |');
  for (const item of runInfo.rounds) {
    lines.push(
      `| ${item.index + 1} | ${item.case.from}->${item.case.to} | ${item.case.date} | ${item.case.start}-${item.case.end} | ${item.case.directOnly ? 'Y' : 'N'} | ${item.case.top} | ${item.result_count} | ${item.duration_ms} |`
    );
  }
  lines.push('');
  return lines.join('\n');
}

async function main() {
  ensureCaseDiversity(CASES);

  const runDir = path.join(ARTIFACT_ROOT, RUN_LABEL);
  await fs.mkdir(runDir, { recursive: true });

  const rounds = [];
  for (let index = 0; index < CASES.length; index += 1) {
    const testCase = CASES[index];
    const args = [
      '-t', String(CLI_TIMEOUT_MS),
      'flight', 'query',
      '--platform', 'all',
      '--from', testCase.from,
      '--to', testCase.to,
      '--date', testCase.date,
      '--start', testCase.start,
      '--end', testCase.end,
      '--top', String(testCase.top),
      '--sort', 'total_price_asc',
      '--output', 'json',
      '--continue-on-error'
    ];
    if (testCase.directOnly) {
      args.push('--direct-only');
    }

    console.log(`[${index + 1}/${CASES.length}] ${testCase.from}->${testCase.to} ${testCase.date} ${testCase.start}-${testCase.end} direct=${testCase.directOnly ? 'Y' : 'N'} top=${testCase.top}`);
    const result = await runCommand(args);

    const parsedData = result.parsed?.data || null;
    const platformDigest = PLATFORM_ORDER.map((platform) => pickPlatformDigest(parsedData?.platform_status, platform));
    const roundRecord = {
      index,
      case: testCase,
      ok: result.ok,
      duration_ms: result.duration_ms,
      result_count: Array.isArray(parsedData?.results) ? parsedData.results.length : 0,
      warnings: Array.isArray(parsedData?.warnings) ? parsedData.warnings : [],
      platform_digest: platformDigest,
      error: result.error || (!result.ok ? (result.parsed?.error || 'Unknown failure') : null),
      output_path: path.join(runDir, buildRoundFileName(index, testCase))
    };

    await fs.writeFile(
      roundRecord.output_path,
      JSON.stringify(
        {
          label: RUN_LABEL,
          command: [CLI_BIN, ...args].join(' '),
          round: roundRecord,
          parsed: result.parsed,
          stderr: result.stderr
        },
        null,
        2
      )
    );

    rounds.push(roundRecord);
  }

  const summary = {
    label: RUN_LABEL,
    generated_at: new Date().toISOString(),
    cli_bin: CLI_BIN,
    cli_timeout_ms: CLI_TIMEOUT_MS,
    process_timeout_ms: PROCESS_TIMEOUT_MS,
    case_count: CASES.length,
    rounds,
    platform_summary: buildPlatformSummary(rounds)
  };

  const summaryJsonPath = path.join(runDir, `summary-${RUN_LABEL}.json`);
  const summaryMdPath = path.join(runDir, `summary-${RUN_LABEL}.md`);
  await fs.writeFile(summaryJsonPath, JSON.stringify(summary, null, 2));
  await fs.writeFile(summaryMdPath, buildMarkdownReport(summary));

  console.log(`Summary JSON: ${summaryJsonPath}`);
  console.log(`Summary MD: ${summaryMdPath}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : String(error));
  process.exit(1);
});
