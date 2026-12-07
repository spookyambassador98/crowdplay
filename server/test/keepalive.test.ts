import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inRange, shouldPing } from '../src/keepalive.ts';

const at = (iso: string) => new Date(iso);

test('inRange handles plain and wrapping ranges', () => {
  assert.equal(inRange(13, [12, 2]), true);
  assert.equal(inRange(1, [12, 2]), true);
  assert.equal(inRange(2, [12, 2]), false);
  assert.equal(inRange(11, [12, 2]), false);
  assert.equal(inRange(9, [9, 17]), true);
  assert.equal(inRange(17, [9, 17]), false);
  assert.equal(inRange(5, [0, 0]), true);
});

test('shouldPing covers US working hours Mon–Fri, including the evening past UTC midnight', () => {
  assert.equal(shouldPing(at('2026-12-07T15:00:00Z')), true); // Mon 10:00 ET
  assert.equal(shouldPing(at('2026-12-08T01:30:00Z')), true); // Mon 20:30 ET (Tue UTC)
  assert.equal(shouldPing(at('2026-12-08T03:00:00Z')), false); // Mon 22:00 ET
  assert.equal(shouldPing(at('2026-12-12T01:30:00Z')), true); // Fri 20:30 ET (Sat UTC)
  assert.equal(shouldPing(at('2026-12-13T15:00:00Z')), false); // Sun
  assert.equal(shouldPing(at('2026-12-12T15:00:00Z')), false); // Sat
  assert.equal(shouldPing(at('2026-12-07T00:30:00Z')), false); // Sun 19:30 ET (Mon UTC, Sunday's window)
});

test('shouldPing refuses malformed specs', () => {
  assert.equal(shouldPing(at('2026-12-07T15:00:00Z'), 'abc'), false);
  assert.equal(shouldPing(at('2026-12-07T15:00:00Z'), '12-2', '1-9'), false);
});
