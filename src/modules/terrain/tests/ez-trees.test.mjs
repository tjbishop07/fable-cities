import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Config } from '../../../core/Config.js';
import { loadEzTrees } from '../EzTrees.js';

test('EZ-Tree is the default from the menu and on direct map launches', () => {
  for (const query of ['', '?demo=0&quality=low', '?demo=1', '?trees=ez', '?trees=unknown']) {
    assert.equal(new Config(query).treeStyle, 'ez', query);
  }
});

test('classic and off skip the EZ-Tree assets', async () => {
  for (const style of ['classic', 'off']) {
    const config = new Config('?trees=' + style);
    assert.equal(config.treeStyle, style);
    assert.equal(await loadEzTrees({ config }), null);
  }
});

test('shipped tree meshes load through GLTFLoader at park and forest scales', async () => {
  const file = path => readFile(new URL('../../../../public' + path, import.meta.url));
  const assets = {
    async loadGLTF(path) {
      const data = await file(path);
      return new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
    },
    loadTexture: file,
  };
  const trees = await loadEzTrees({ config: new Config(''), assets });
  for (const shape of ['ash', 'spreadingAsh', 'pine']) {
    const near = trees.geometry(shape, 0, 12);
    const far = trees.geometry(shape, 1, 12);
    const small = trees.geometry(shape, 0, 6);
    for (const part of ['trunk', 'foliage']) {
      assert.ok(far[part].index.count < near[part].index.count);
      for (const key of ['position', 'normal', 'color', 'uv']) assert.ok(near[part].getAttribute(key));
      near[part].computeBoundingBox();
      small[part].computeBoundingBox();
      assert.ok(Math.abs(near[part].boundingBox.max.y / small[part].boundingBox.max.y - 2) < 0.001);
    }
    assert.ok(Math.abs(near.foliage.boundingBox.max.y - 12) < 0.01);
  }
});
