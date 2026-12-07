import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../../../core/EventBus.js';
import { World } from '../../../core/World.js';
import { RoadNetwork } from '../../roads/RoadNetwork.js';
import { ZoneGrid } from '../../zoning/ZoneGrid.js';
import { createZoneTool } from '../zonetool.js';
import { createSelectTool } from '../entitytool.js';
import { createPicker, footprintOf } from '../picking.js';
import { rectOutline } from '../gfx.js';

function city(points) {
  const world = new World({ seed: 1337, mapSize: 512, time: 12 });
  const events = new EventBus();
  const roads = new RoadNetwork(world, events);
  world.roads.api = { sampleEdge: roads.sampleEdge.bind(roads) };
  roads.build(points, 'local');
  const grid = new ZoneGrid(world, events);
  grid.rebuild();
  world.zones.api = {
    previewPaintRect: grid.previewPaintRect.bind(grid),
    paint: (cells, type) => grid.paintCells(cells, type).length,
  };
  return { world, events, grid };
}

const edgeKey = (a, b) => [a.join(','), b.join(',')].sort().join('|');

for (const [name, points] of [
  ['diagonal', [{ x: -90, z: -60 }, { x: 90, z: 60 }]],
  ['curved', [{ x: -90, z: -60 }, { x: 0, z: 0 }, { x: 90, z: -35 }]],
]) {
  test(name + ' road brush outlines exactly the perimeter of the tiles it paints', () => {
    const { world, grid } = city(points);
    const fills = [], lines = [];
    let cursor = { x: 220, z: 220 };
    const env = { world, input: { buttonDown: () => false }, ground: () => cursor, groundY: () => 0,
      pressed: () => false, audio() {}, nextChip: () => ({ set() {}, place() {} }),
      vec: { polyline(points) { lines.push(edgeKey(...points.map(p => [p.x, p.z]))); } },
      fill: { quad(...p) { fills.push(p.slice(0, 4).flatMap(v => [v.x, v.z]).join(',')); } },
    };
    const tool = createZoneTool(env);
    tool.draw();
    assert.deepEqual([fills, lines], [[], []]);
    // Two angled tiles can have centres in the same world cell. Painting hits both.
    const shared = [...grid.buckets.values()].find(bucket => bucket.length > 1);
    assert.ok(shared);
    cursor = shared[0];
    tool.draw();
    env.click = true;
    tool.update();
    const painted = grid.cells.filter(c => c.type);
    assert.ok(painted.length > 1);
    assert.deepEqual(fills.sort(), painted.map(c => c.corners.join(',')).sort());
    const edges = new Map();
    for (const { corners: q } of painted) {
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        const key = edgeKey(q.slice(i * 2, i * 2 + 2), q.slice(j * 2, j * 2 + 2));
        edges.set(key, (edges.get(key) || 0) + 1);
      }
    }
    const perimeter = [...edges.keys()].filter(key => edges.get(key) === 1);
    assert.deepEqual(lines.sort(), perimeter.sort());
    env.click = false;
    env.rightClick = true;
    tool.update();
    assert.ok(grid.cells.every(c => !c.type));
  });
}

test('a reverse marquee previews the same housing tiles that are painted on release', () => {
  const { world, grid } = city([{ x: -90, z: -60 }, { x: 90, z: 60 }]);
  const fills = [];
  let cursor = { x: 40, z: 38 };
  const env = { world, input: { drag: { button: 0, active: false }, buttonDown: () => false },
    ground: () => cursor, groundY: () => 0, pressed: () => false, audio() {},
    vec: { polyline() {} }, nextChip: () => ({ set() {}, place() {} }),
    fill: { quad(...p) { fills.push(p.slice(0, 4).flatMap(v => [v.x, v.z]).join(',')); } },
  };
  const tool = createZoneTool(env);
  tool.update();
  cursor = { x: -17, z: -12 };
  env.input.drag.active = true;
  tool.update();
  tool.draw();
  assert.ok(fills.length > 4);
  env.input.drag = null;
  tool.update();
  assert.deepEqual(fills.sort(), grid.cells.filter(c => c.type).map(c => c.corners.join(',')).sort());
});

test('hover over a zoned lot traces its recorded corners and a home uses its rendered yaw', () => {
  const { world, events, grid } = city([{ x: -90, z: -60 }, { x: 90, z: 60 }]);
  grid.paintCells(grid.cells, 'res-low');
  const lot = grid.lots[0];
  const hit = { kind: 'lot', entity: lot, id: lot.id };
  let outline;
  const env = { world, events, pickNdc: () => ({}), picker: { pick: () => hit }, groundY: () => 0,
    vec: { polyline(p) { outline = p.flatMap(v => [v.x, v.z]); } } };
  const select = createSelectTool(env);
  select.update();
  select.draw();
  assert.deepEqual(outline, lot.corners);

  const home = { ...lot, w: 28, d: 8, height: 8 };
  const picker = createPicker({ world });
  const box = footprintOf({ kind: 'building', entity: home }, world);
  const corners = rectOutline(box.x, box.z, box.w, box.d, box.yaw, () => 0);
  const c = Math.cos(home.yaw), s = Math.sin(home.yaw);
  for (const p of corners) {
    const dx = p.x - home.x, dz = p.z - home.z;
    assert.ok(Math.abs(Math.abs(dx * c - dz * s) - home.w / 2) < 1e-8);
    assert.ok(Math.abs(Math.abs(dx * s + dz * c) - home.d / 2) < 1e-8);
  }
  assert.ok(picker.inBox(home, home.x + 12 * c, home.y + 1, home.z - 12 * s));
  assert.ok(!picker.inBox(home, home.x + 12 * c, home.y + 1, home.z + 12 * s));
});
