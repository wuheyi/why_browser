const fs = require('node:fs');
const path = require('node:path');

function timestampForFile(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-');
}

class TraceRecorder {
  constructor({ tracesDir }) {
    this.tracesDir = tracesDir;
    fs.mkdirSync(this.tracesDir, { recursive: true });
    this.traceId = `trace-${timestampForFile()}`;
    this.traceFile = path.join(this.tracesDir, `${this.traceId}.jsonl`);
    this.recent = [];
  }

  record(event) {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      at: new Date().toISOString(),
      ...event
    };
    this.recent.unshift(entry);
    this.recent = this.recent.slice(0, 80);
    fs.appendFileSync(this.traceFile, `${JSON.stringify(entry)}\n`);
    return entry;
  }

  status() {
    return {
      traceId: this.traceId,
      traceFile: this.traceFile,
      recent: this.recent.slice(0, 12)
    };
  }

  static list(tracesDir) {
    if (!fs.existsSync(tracesDir)) return [];
    return fs.readdirSync(tracesDir)
      .filter((name) => name.endsWith('.jsonl'))
      .sort()
      .reverse()
      .map((name) => {
        const file = path.join(tracesDir, name);
        const stat = fs.statSync(file);
        return {
          id: name.replace(/\.jsonl$/, ''),
          file,
          bytes: stat.size,
          updatedAt: stat.mtime.toISOString()
        };
      });
  }
}

module.exports = { TraceRecorder };
