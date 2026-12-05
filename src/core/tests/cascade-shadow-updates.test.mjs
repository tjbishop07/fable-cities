import assert from 'node:assert/strict';
import test from 'node:test';
import { DirectionalLight, PerspectiveCamera, Vector3 } from 'three';
import { CascadeShadowUpdates } from '../CascadeShadowUpdates.js';

function setup(count) {
  const camera = new PerspectiveCamera(42, 16 / 9, 1, 600);
  const csm = {
    lights: Array.from({ length: count }, () => new DirectionalLight()),
    lightDirection: new Vector3(0, -1, 0),
  };
  const updates = new CascadeShadowUpdates();
  let frame = 0;
  function render(quality = 'low') {
    camera.updateMatrixWorld();
    updates.update(csm, camera, quality, ++frame);
    return csm.lights.map(({ shadow }) => {
      const redraw = shadow.autoUpdate || shadow.needsUpdate;
      if (redraw) {
        shadow.map ??= {};
        shadow.needsUpdate = false;
      }
      return redraw;
    });
  }
  return { camera, csm, render };
}

test('Low refreshes the near map every frame and staggers the distant maps', () => {
  for (const count of [2, 4]) {
    const { render } = setup(count);
    assert.deepEqual(render('high'), Array(count).fill(true));
    const totals = Array(count).fill(0);
    for (let i = 0; i < 180; i++) {
      render().forEach((draw, j) => { totals[j] += Number(draw); });
    }
    assert.deepEqual(totals, [180, ...Array(count - 1).fill(90)]);
    assert.deepEqual(render('medium'), Array(count).fill(true));
    assert.deepEqual(render('ultra'), Array(count).fill(true));
  }
});

test('changed views, lighting jumps and invalidated targets get fresh shadow maps', () => {
  const { camera, csm, render } = setup(4);
  const all = [true, true, true, true];
  assert.deepEqual(render(), all);
  camera.position.x += 100;
  assert.deepEqual(render(), all);
  camera.rotateY(0.1);
  assert.deepEqual(render(), all);
  camera.fov = 65;
  camera.updateProjectionMatrix();
  assert.deepEqual(render(), all);
  csm.lightDirection.set(0.5, -0.5, 0).normalize();
  assert.deepEqual(render(), all);
  csm.lights[1].shadow.map = null;
  csm.lights[3].shadow.needsUpdate = true;
  assert.deepEqual(render(), all);
  assert.deepEqual(render(), [true, true, false, true]);
});
