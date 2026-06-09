import assert from 'node:assert/strict';
import test from 'node:test';

import { parseSequenceInput } from '../dist/browser-cli/commands/sequence.js';
import { executeActionSequence, normalizeSequenceActions } from '../dist/browser-cli/server/sequence.js';

test('parseSequenceInput expands top-level refs into params', () => {
  const steps = parseSequenceInput(JSON.stringify([
    { action: 'click', ref: '@e1', label: 'first choice' },
    { action: 'fill', ref: '#name', text: 'Ada' }
  ]));

  assert.deepEqual(steps, [
    { action: 'click', params: { ref: 'e1' }, label: 'first choice', delayMs: undefined, timeoutMs: undefined },
    { action: 'fill', params: { selector: '#name', text: 'Ada' }, label: undefined, delayMs: undefined, timeoutMs: undefined }
  ]);
});

test('normalizeSequenceActions blocks nested sequence actions', () => {
  assert.throws(
    () => normalizeSequenceActions([{ action: 'sequence', params: { actions: [] } }]),
    /cannot run sequence/
  );
});

test('executeActionSequence stops at first failed action by default', async () => {
  const result = await executeActionSequence(
    {
      actions: [
        { action: 'click', params: { ref: 'e1' } },
        { action: 'click', params: { ref: 'e2' } },
        { action: 'click', params: { ref: 'e3' } }
      ]
    },
    async (action, params) => {
      if (params.ref === 'e2') return { success: false, error: 'not clickable' };
      return { success: true, action, params };
    },
    30000
  );

  assert.equal(result.success, false);
  assert.equal(result.completed, 2);
  assert.equal(result.stoppedAt, 1);
  assert.match(result.error, /step 2/);
});

test('executeActionSequence can continue after failed actions', async () => {
  const result = await executeActionSequence(
    {
      stopOnError: false,
      actions: [
        { action: 'click', params: { ref: 'e1' } },
        { action: 'click', params: { ref: 'e2' } }
      ]
    },
    async (_action, params) => ({ success: params.ref !== 'e1' }),
    30000
  );

  assert.equal(result.success, true);
  assert.equal(result.completed, 2);
  assert.deepEqual(result.results.map((item) => item.success), [false, true]);
});
