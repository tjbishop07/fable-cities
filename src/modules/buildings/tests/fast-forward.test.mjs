import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Scene } from 'three';
import { EventBus } from '../../../core/EventBus.js';
import { World } from '../../../core/World.js';
import { init, dispose, update } from '../index.js';

test('bulk growth reuses stable lots and observes edits between steps and calls', async (t) => {
  // Building materials draw procedural textures. The simulation only needs the canvas API here.
  const gradient = { addColorStop() {} };
  const context = {
    fillRect() {}, strokeRect() {}, save() {}, restore() {}, translate() {}, scale() {},
    fillText() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, ellipse() {}, arc() {}, fill() {},
    measureText: () => ({ width: 10 }), createLinearGradient: () => gradient, createRadialGradient: () => gradient,
  };
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  t.after(() => {
    dispose();
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  });
  const config = { seed: 1337, mapSize: 2048, time: 14 };
  const world = new World(config);
  const events = new EventBus();
  await init({
    world, config, events, scene: new Scene(), camera: new PerspectiveCamera(),
    engine: { registerMaterial() {}, LAYER_REFLECTED: 1, LAYER_NO_AO: 2 },
    assets: { loadPBR: () => ({}) }, renderer: { compile() {} },
  });

  const api = world.buildings.api;
  let reads = 0;
  world.zones.api = { lotsFor() { reads++; return world.zones.lots.slice(); } };
  api.fastForward(72 * 3600);
  assert.equal(reads, 1, 'an unchanged layout needs one read for the whole pass');

  const lot = { id: 1, x: 0, z: 0, w: 24, d: 24, yaw: 0, type: 'res-low' };
  world.zones.lots = [lot];
  const first = api.spawn(lot);
  // A synchronous listener can replace the lot list, even without emitting a zoning event.
  events.once('building:completed', () => { world.zones.lots = []; });
  api.fastForward(24 * 3600);
  assert.equal(api.get(first.id), null);

  world.zones.lots = [lot];
  const second = api.spawn(lot, { built: true, level: 5 });
  api.fastForward(12 * 3600);
  assert.equal(api.get(second.id), second);
  world.zones.lots = [];
  api.fastForward(3600);
  assert.equal(api.get(second.id), null, 'each bulk call picks up silent edits');

  world.zones.lots = [lot];
  const third = api.spawn(lot, { built: true });
  update(0);
  world.zones.lots = [];
  world.time.elapsedGameSeconds += 3600;
  update(0);
  assert.equal(api.get(third.id), null, 'live growth still checks for silent edits');
});
