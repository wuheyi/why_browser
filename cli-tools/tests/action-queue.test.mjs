import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { ActionQueue } = require('../../agent-browser/src/main/actionQueue.js');

test('ActionQueue runs browser actions serially', async () => {
  const order = [];
  const queue = new ActionQueue({
    run: async (action) => {
      order.push(`start:${action}`);
      await new Promise((resolve) => setTimeout(resolve, action === 'first' ? 30 : 1));
      order.push(`end:${action}`);
      return { success: true, action };
    }
  });

  const first = queue.enqueue('first');
  const second = queue.enqueue('second');
  assert.equal(queue.status().length, 2);

  await Promise.all([first, second]);
  assert.deepEqual(order, ['start:first', 'end:first', 'start:second', 'end:second']);
  assert.equal(queue.status().length, 0);
  assert.equal(queue.status().lastAction.action, 'second');
});

test('ActionQueue clears pending actions without interrupting current action', async () => {
  let release;
  const currentStarted = new Promise((resolve) => { release = resolve; });
  const queue = new ActionQueue({
    run: async () => {
      await currentStarted;
      return { success: true };
    }
  });

  const current = queue.enqueue('current');
  const pending = queue.enqueue('pending');
  queue.clearPending('stop');
  release();

  await current;
  await assert.rejects(pending, /stop/);
  assert.equal(queue.status().length, 0);
});
