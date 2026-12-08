import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Heightmap } from '../Heightmap.js';
import { loadMountainRidge } from '../MountainRidge.js';

test('ridge previews use the same heights in the menu and horizon, and preserve the city and river', async (t) => {
  const original = new Heightmap({ seed: 1337 });
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async (url) => {
    requests++;
    return new Response(await readFile(url));
  });
  assert.equal(await loadMountainRidge('classic'), null);
  assert.equal(await loadMountainRidge('unknown'), null);
  assert.equal(requests, 0);

  const { makeHeightSource } = await import('../../menu/heightsource.js');
  const profiles = [];
  for (const style of ['alpine', 'flagstaff']) {
    const ridge = await loadMountainRidge(style);
    const hm = new Heightmap({ seed: 1337, ridge });
    const menu = await makeHeightSource(1337, style);
    assert.ok(menu.real);
    const profile = [];
    for (const z of [-1800, -1336, -1024, -900]) {
      for (const x of [-200, 308, 484, 900]) {
        const height = hm.sampleGen(x, z, 1);
        assert.equal(height, menu.sample(x, z, 1));
        profile.push(height);
      }
      assert.equal(hm.sampleGen(hm.riverX(z), z), original.sampleGen(hm.riverX(z), z));
    }
    assert.ok(Math.max(...profile) > 300);
    for (const [x, z] of [[0, 0], [205, 110], [290, -415], [0, 256], [0, 800], [0, -2400]]) {
      assert.equal(hm.sampleGen(x, z), original.sampleGen(x, z));
    }
    profiles.push(profile);
  }
  assert.equal(requests, 2);
  assert.notDeepEqual(profiles[0], profiles[1]);
});
