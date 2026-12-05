import assert from 'node:assert/strict';
import test from 'node:test';
import { Heightmap } from '../Heightmap.js';

test('roadbeds follow the nearest span and blend back to the original terrain in metres', () => {
  const hm = new Heightmap({ size: 32, spacing: 1 });
  hm.data.fill(20);
  hm.conformPath([
    { x: -8, y: 0, z: 0 },
    { x: 0, y: 8, z: 0 },
    { x: 0, y: 16, z: 8 },
  ], 4, 4);

  assert.equal(hm.getHeight(-4, 0), 4);  // centre of the sloped first span
  assert.equal(hm.getHeight(-4, -2), 4); // edge of the roadbed
  assert.equal(hm.getHeight(-4, -4), 12); // halfway through the shoulder
  assert.equal(hm.getHeight(-4, -6), 20); // outer edge, original terrain
  assert.equal(hm.getHeight(-1, 3), 11); // the second span is closer
  assert.equal(hm.getHeight(-2, 2), 6);  // equally close to both: the first span wins
  assert.equal(hm.getHeight(3, 12), 19.375); // 3-4-5 diagonal beyond the end cap
});
