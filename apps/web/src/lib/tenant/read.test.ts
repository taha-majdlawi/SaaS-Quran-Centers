import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readOrThrow } from './read';

const down = { data: null, error: { code: '', message: 'fetch failed' } };

test('a read that fails once is tried again', async () => {
  let n = 0;
  const v = await readOrThrow('center', async () => (++n === 1 ? down : { data: { id: 1 }, error: null }), 0);
  assert.deepEqual(v, { id: 1 });
  assert.equal(n, 2);
});

test('a read that keeps failing is an error, never "not found"', async () => {
  await assert.rejects(readOrThrow('center', async () => down, 0), /center could not be read: .*fetch failed/);
});

test('no row is an answer: null, asked once', async () => {
  let n = 0;
  const none = { data: null, error: { code: 'PGRST116', message: 'no rows' } };
  assert.equal(await readOrThrow('center', async () => (n++, none), 0), null);
  assert.equal(await readOrThrow('center', async () => (n++, { data: null, error: null }), 0), null);
  assert.equal(n, 2);
});
