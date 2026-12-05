import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { QUALITY } from '../../../core/Config.js';
import { Water } from '../Water.js';

function setup(t, preset = 'high') {
  const engine = { quality: QUALITY[preset] };
  const size = new THREE.Vector2(1280, 720);
  let draws = 0;
  const renderer = {
    getDrawingBufferSize: (out) => out.copy(size),
    getRenderTarget() {}, setRenderTarget() {}, getClearColor() {}, getClearAlpha() {}, setClearColor() {},
    xr: {}, shadowMap: {}, state: { buffers: { depth: { setMask() {} } } },
    clear() {}, render() { draws++; },
  };
  const heightmap = { N: 2, data: new Float32Array(4), size: 128, half: 64, spacing: 128, waterLevel: 0 };
  const water = new Water({ heightmap, engine, renderer });
  t.after(() => water.dispose());
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.2, 15000);
  camera.position.set(100, 100, 100);
  camera.lookAt(0, 0, 0);
  function frame(time) {
    camera.updateMatrixWorld();
    water.uniforms.uTime.value = time;
    water.renderReflection(renderer, scene, camera);
    return draws;
  }
  return { engine, water, camera, size, frame };
}

test('live presets disable the reflection and refresh it immediately when enabled again', (t) => {
  const { engine, water, frame } = setup(t, 'low');
  assert.equal(frame(0), 0);
  engine.quality = QUALITY.high;
  assert.equal(frame(0.01), 1);
  assert.equal(water.uniforms.uReflectionStrength.value, 1);
  engine.quality = QUALITY.medium;
  assert.equal(frame(0.02), 1);
  assert.equal(water.uniforms.uReflectionStrength.value, 0);
  engine.quality = QUALITY.ultra;
  assert.equal(frame(0.03), 2);
  assert.equal(water.reflectionRT.width, 768);
  engine.quality = QUALITY.low;
  assert.equal(frame(1), 2);
  assert.equal(water.uniforms.uReflectionStrength.value, 0);
});

test('only a stationary view reuses its reflection between refreshes', (t) => {
  const { water, camera, size, frame } = setup(t);
  assert.equal(frame(0), 1);
  assert.equal(frame(0.01), 1);
  assert.equal(water.uniforms.uReflectionStrength.value, 1);
  assert.equal(frame(0.1), 2);
  camera.position.x++;
  assert.equal(frame(0.11), 3);
  camera.rotateY(0.1);
  assert.equal(frame(0.12), 4);
  camera.fov = 60;
  camera.updateProjectionMatrix();
  assert.equal(frame(0.13), 5);
  size.multiplyScalar(2);
  assert.equal(frame(0.14), 6);
  assert.equal(water.reflectionRT.width, 1280);
  camera.position.y = -1;
  assert.equal(frame(0.15), 6);
  assert.equal(water.uniforms.uReflectionStrength.value, 0);
  camera.position.y = 100;
  assert.equal(frame(0.16), 7);
  assert.equal(water.uniforms.uReflectionStrength.value, 1);
});
