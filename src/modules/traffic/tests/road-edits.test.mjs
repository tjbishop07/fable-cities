import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Scene } from 'three';
import { Config } from '../../../core/Config.js';
import { EventBus } from '../../../core/EventBus.js';
import { World } from '../../../core/World.js';
import { RoadNetwork } from '../../roads/RoadNetwork.js';
import { LaneNetwork } from '../LaneNetwork.js';
import { TrafficSim } from '../TrafficSim.js';
import * as traffic from '../index.js';

function city() {
  const world = new World(new Config('?seed=7'));
  const events = new EventBus();
  const roads = new RoadNetwork(world, events);
  world.roads.api = {
    laneGraph: () => roads.laneGraph(),
    getNode: id => roads.nodes.get(id),
    getSegment: id => roads.segments.get(id),
  };
  const net = new LaneNetwork(world);
  const sim = new TrafficSim(net, world, world.rng);
  const build = (x, z, endX, endZ, type = 'local') =>
    roads.build([{ x, z }, { x: endX, z: endZ }], type).segments[0];
  return { world, events, roads, net, sim, build };
}

function populatedBlock() {
  const block = city();
  const { build, sim } = block;
  const firstRoad = build(0, 0, 220, 0);
  build(220, 0, 220, 220);
  build(220, 220, 0, 220);
  build(0, 220, 0, 0);
  sim.rebuildNetwork();
  assert.equal(sim.spawn(40), 40);
  assert.equal(sim.spawnPeds(30), 30);
  sim.update(0.02, 0, 0);
  return { ...block, firstRoad };
}

test('a disconnected edit preserves agents, positions and planned turns', () => {
  const { sim, net, build } = populatedBlock();
  const vehicles = sim.vehicles, pedestrians = sim.peds;
  const walker = pedestrians[0];
  walker.nextElem = net.pedElements[walker.elem].outs[0];
  const crossing = net.pedElements[walker.nextElem].id;
  const state = () => [...vehicles, ...pedestrians].map(a => [a.id, a.x, a.y, a.z, a.s, a.v]);
  const routes = () => vehicles.map(v => v.route.slice(v.ri).map(i => net.elements[i].id));
  const before = state(), plans = routes();
  build(-800, -800, -600, -800);
  assert.equal(sim.rebuildNetwork(), true);
  assert.equal(sim.vehicles, vehicles);
  assert.equal(sim.peds, pedestrians);
  assert.deepEqual(state(), before);
  assert.deepEqual(routes(), plans);
  assert.equal(net.pedElements[walker.nextElem].id, crossing);
  assert.equal(sim.rebuildNetwork(), false);
});

test('deleting an occupied road removes its occupants and repairs interrupted routes', () => {
  const { sim, net, roads, firstRoad } = populatedBlock();
  const keepCars = sim.vehicles.filter(v => net.elements[v.elem].segmentId !== firstRoad);
  const keepPeds = sim.peds.filter(p => !net.pedElements[p.elem].id.startsWith(firstRoad + ':'));
  const interrupted = keepCars.filter(v => v.route.slice(v.ri + 1).some(i => net.elements[i].segmentId === firstRoad));
  assert.ok(interrupted.length > 0 && keepCars.length < 40 && keepPeds.length < 30);
  roads.remove(firstRoad);
  sim.rebuildNetwork();
  assert.deepEqual(sim.vehicles.map(v => v.id), keepCars.map(v => v.id));
  assert.deepEqual(sim.peds.map(p => p.id), keepPeds.map(p => p.id));
  for (const v of sim.vehicles) {
    assert.equal(v.route[v.ri], v.elem);
    for (let i = v.ri + 1; i < v.route.length; i++) {
      assert.ok(net.elements[v.route[i - 1]].outs.includes(v.route[i]));
    }
  }
  const distances = interrupted.map(v => v.dist);
  for (let i = 0; i < 800; i++) sim.update(0.05, 0, 0);
  interrupted.forEach((v, i) => {
    assert.ok(sim.vehicles.includes(v));
    assert.ok(v.dist > distances[i]);
  });
});

test('an occupied turn keeps its reservation and its signal phase after renumbering', () => {
  const { sim, net, build } = city();
  for (const [x, z] of [[220, 0], [-220, 0], [0, 220], [0, -220]]) build(0, 0, x, z, 'avenue');
  sim.rebuildNetwork();
  sim.spawn(1);
  const node = [...net.nodes.values()].find(n => n.signalized);
  const turn = net.elements[node.conns[0]], car = sim.vehicles[0];
  Object.assign(car, { elem: turn.idx, route: [turn.idx, ...turn.outs], ri: 0, s: turn.poly.len / 2 });
  sim.update(0.02, 0, 0);
  const ticket = node.claims.get(car.id).ticket;
  build(-800, -800, -600, -800);
  sim.rebuildNetwork();
  const current = net.elements[car.elem], junction = current.junctionRef;
  assert.notEqual(current.idx, turn.idx);
  assert.equal(current.id, turn.id);
  assert.equal(junction.phase, node.phase);
  assert.equal(junction.timer, node.timer);
  assert.equal(junction.claims.get(car.id).ticket, ticket);
  assert.equal(junction.claims.get(car.id).local, current.localIdx);
});

test('the module clears instance counts on the last removal and walkers can use a path alone', async t => {
  const { world, events, roads, build } = city();
  const scene = new Scene(), camera = new PerspectiveCamera();
  const engine = { scene, renderer: { toneMappingExposure: 1 }, registerMaterial() {}, LAYER_NO_AO: 1 };
  await traffic.init({ world, events, engine, scene, camera });
  t.after(() => traffic.dispose());
  const segment = build(0, 0, 220, 0);
  traffic.update(0.05);
  const meshes = scene.getObjectByName('traffic').children.filter(o => o.isInstancedMesh);
  assert.ok(world.traffic.vehicles > 0 && meshes.some(m => m.count > 0));
  const path = build(0, 180, 220, 180, 'path');
  roads.remove(segment);
  traffic.update(0.05);
  assert.equal(world.traffic.vehicles, 0);
  assert.ok(world.traffic.pedestrians > 0);
  roads.remove(path);
  traffic.update(0.05);
  assert.equal(world.traffic.pedestrians, 0);
  assert.equal(world.traffic.api.stats().target, 0);
  assert.ok(meshes.every(m => m.count === 0));
  build(0, 0, 220, 0);
  traffic.update(0.05);
  assert.ok(world.traffic.vehicles > 0);
});
