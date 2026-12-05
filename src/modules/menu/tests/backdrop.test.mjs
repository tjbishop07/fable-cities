import assert from 'node:assert/strict';
import test from 'node:test';
import { Backdrop } from '../Backdrop.js';

test('starting a city cancels the in-flight seed preview at its next yield', async () => {
  // Exercise the real height-sampling loop before it needs any WebGL resources.
  const backdrop = Object.create(Backdrop.prototype);
  Object.assign(backdrop, { ok: true, N: 48, CX: 0, CZ: 0, RIM: 9000, CORE: 0.2, _token: 0 });
  let samples = 0;
  const build = backdrop.setSource({ sample() { samples++; return 0; } });
  const firstSlice = samples;
  assert.ok(firstSlice > 0 && firstSlice < backdrop.N ** 2);
  backdrop.stop();
  await build;
  assert.equal(samples, firstSlice);
});
