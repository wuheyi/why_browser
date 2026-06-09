class ActionQueue {
  constructor({ run, onChange }) {
    this.run = run;
    this.onChange = onChange || (() => {});
    this.queue = [];
    this.running = false;
    this.current = null;
    this.lastAction = null;
    this.cancelled = false;
    this.seq = 0;
  }

  enqueue(action, params = {}) {
    const item = {
      id: `act-${Date.now()}-${++this.seq}`,
      action,
      params,
      enqueuedAt: Date.now()
    };

    return new Promise((resolve, reject) => {
      this.queue.push({ ...item, resolve, reject });
      this.onChange(this.status());
      this.drain();
    });
  }

  clearPending(reason = 'Queue cancelled') {
    const pending = this.queue.splice(0);
    for (const item of pending) item.reject(new Error(reason));
    this.cancelled = true;
    this.onChange(this.status());
  }

  async drain() {
    if (this.running) return;
    const item = this.queue.shift();
    if (!item) {
      this.onChange(this.status());
      return;
    }

    this.running = true;
    this.cancelled = false;
    this.current = {
      id: item.id,
      action: item.action,
      enqueuedAt: item.enqueuedAt,
      startedAt: Date.now()
    };
    this.onChange(this.status());

    try {
      const result = await this.run(item.action, item.params, this.current);
      this.lastAction = {
        id: item.id,
        action: item.action,
        ok: result?.success !== false,
        durationMs: Date.now() - this.current.startedAt,
        completedAt: new Date().toISOString()
      };
      item.resolve(result);
    } catch (error) {
      this.lastAction = {
        id: item.id,
        action: item.action,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        durationMs: Date.now() - this.current.startedAt,
        completedAt: new Date().toISOString()
      };
      item.reject(error);
    } finally {
      this.running = false;
      this.current = null;
      this.onChange(this.status());
      this.drain();
    }
  }

  status() {
    return {
      running: this.running,
      current: this.current,
      pending: this.queue.map((item) => ({
        id: item.id,
        action: item.action,
        enqueuedAt: item.enqueuedAt
      })),
      length: this.queue.length + (this.running ? 1 : 0),
      lastAction: this.lastAction
    };
  }
}

module.exports = { ActionQueue };
