import assert from 'node:assert/strict';
import test from 'node:test';
import { World } from '../../../core/World.js';
import { EventBus } from '../../../core/EventBus.js';
import { RoadNetwork } from '../../roads/RoadNetwork.js';
import { Heightmap } from '../../terrain/Heightmap.js';
import { createServiceTool } from '../../tools/servicetool.js';
import { ZoneGrid } from '../../zoning/ZoneGrid.js';
import { ServicesModel } from '../services.js';

function newCity() {
  const world = new World({ mapSize: 320, seed: 7, time: 12 });
  const events = new EventBus();
  const hm = new Heightmap({ size: world.size, spacing: 2 });
  for (let j = 0; j < hm.N; j++) for (let i = 0; i < hm.N; i++) hm.data[j * hm.N + i] = 4 + j * 0.18 + i * 0.07;
  world.terrain.getHeight = (x, z) => hm.getHeight(x, z);
  world.terrain.api = {
    conformPath: (...args) => hm.conformPath(...args),
    conformDisc: (...args) => hm.conformDisc(...args),
    flattenRect(x0, z0, x1, z1, y = hm.averageHeight(x0, z0, x1, z1), blend) {
      hm.flattenRect(x0, z0, x1, z1, y, blend);
      return y;
    },
    flattenSite(site) {
      const y = hm.getHeight(site.x, site.z);
      hm.flattenSite(site, y);
      return y;
    },
  };
  const network = new RoadNetwork(world, events);
  world.roads.api = {
    nearest: network.nearest.bind(network), sampleEdge: network.sampleEdge.bind(network),
    segmentsInRadius: network.segmentsInRadius.bind(network), getNode: id => network.nodes.get(id),
  };
  const model = new ServicesModel(world, events, world.economy);
  world.services.api = model.api;
  world.services.list = model.list;
  return { world, network, model, hm, events };
}

for (const side of [-1, 1]) {
  test(`tower preview and click protect a graded diagonal street with housing, side ${side}`, () => {
    const { world, network, model, hm, events } = newCity();
    const tangent = { x: 0.8, z: 0.6 }, normal = { x: -0.6 * side, z: 0.8 * side };
    const pos = (along, across) => ({ x: tangent.x * along + normal.x * across, z: tangent.z * along + normal.z * across });
    network.build([pos(-100, 0), pos(100, 0)], 'local');
    const zones = new ZoneGrid(world, events);
    zones.rebuild();
    zones.paintCells(zones.cells.filter(c => c.x * normal.x + c.z * normal.z < 0), 'res-low');
    world.zones.lots = zones.lots;
    assert.ok(zones.lots.length);
    const cursor = pos(0, 18);
    let preview, chip, arrow;
    const env = {
      world, ground: () => cursor, groundY: world.terrain.getHeight,
      click: false, pressed: () => false, audio() {},
      vec: { polyline(points) { arrow = points; } }, fill: { quad() {} },
      nextChip: () => ({ set(value) { chip = value; }, place(x, y, z) { preview = { x, z }; } }),
    };
    const tool = createServiceTool(env);
    tool.enter({ type: 'water' });
    tool.draw();
    assert.equal(chip.tone, 'good');
    const edges = [];
    for (let a = -95; a <= 95; a++) for (let b = -6; b <= 6; b++) edges.push(pos(a, b));
    const heights = () => edges.map(p => hm.getHeight(p.x, p.z));
    const before = heights(), graph = network.laneGraph(), cash = world.economy.money;
    env.click = true;
    tool.update();
    const [tower] = model.list;
    assert.ok(tower);
    assert.deepEqual({ x: tower.x, z: tower.z }, preview);
    assert.ok(tower.x * normal.x + tower.z * normal.z > 6 + 17);
    assert.ok(Math.sin(tower.yaw) * normal.x + Math.cos(tower.yaw) * normal.z < -0.999);
    assert.ok((arrow[1].x - tower.x) * normal.x + (arrow[1].z - tower.z) * normal.z < -17);
    assert.deepEqual(heights(), before, 'entire carriageway and sidewalks retain their heights');
    assert.equal(network.laneGraph(), graph);
    assert.equal(cash - world.economy.money, model.api.types.water.cost);
    assert.equal(model.place('water', 0, 0, { free: true }), null);
    assert.deepEqual(heights(), before);
    const lot = zones.lots[Math.floor(zones.lots.length / 2)];
    assert.equal(model.canPlace('water', lot.x, lot.z, { ignoreRoads: true }).reason, 'overlaps zoned land');
  });
}

test('a wider road on the far side of a rotated site also blocks placement before grading or charging', () => {
  const { world, model, network, hm } = newCity();
  network.build([{ x: -120, z: -34 }, { x: 120, z: -34 }], 'path');
  network.build([{ x: -120, z: 36 }, { x: 120, z: 36 }], 'highway');
  const opts = { yaw: Math.PI / 4 };
  assert.equal(world.roads.api.nearest(0, 0, 90).segment.type, 'path');
  const cash = world.economy.money, heights = hm.data.slice();
  assert.equal(model.canPlace('water', 0, 0, opts).reason, 'too close to a road');
  assert.equal(model.place('water', 0, 0, opts), null);
  assert.equal(world.economy.money, cash);
  assert.deepEqual(hm.data, heights);
  assert.equal(model.list.length, 0);
});

test('a curved street can intersect the side of a site away from its centre', () => {
  const { model, network } = newCity();
  network.build([{ x: -80, z: 40 }, { x: -30, z: -30 }, { x: 75, z: 35 }], 'avenue', { curve: 'bezier' });
  const hit = network.nearest(0, -25, 100);
  assert.ok(hit.distance > 21);
  assert.equal(model.canPlace('water', 0, -25, { yaw: Math.PI / 4 }).reason, 'too close to a road');
});
