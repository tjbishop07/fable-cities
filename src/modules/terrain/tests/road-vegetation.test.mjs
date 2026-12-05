import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../../../core/EventBus.js';
import { World } from '../../../core/World.js';
import { RoadNetwork } from '../../roads/RoadNetwork.js';
import { Vegetation } from '../Vegetation.js';

function recordClearings(roads) {
  const vegetation = new Vegetation({ engine: {}, seed: 1, half: 512, quality: { density: 1 } });
  const cleared = [];
  vegetation.clearPolyline = (points, width) => {
    const segment = [...roads.segments.values()].find(s => s.points === points);
    assert.equal(width, (segment.width || 12) + 3);
    cleared.push(segment.id);
  };
  return { vegetation, cleared };
}

test('road edits clear new and neighbouring corridors, including both sides of a split', () => {
  const world = new World({ seed: 1, mapSize: 1024, time: 12 });
  const events = new EventBus();
  const network = new RoadNetwork(world, events);
  const { vegetation, cleared } = recordClearings(world.roads);
  vegetation.clearRoads(world.roads);
  events.on('roads:changed', change => vegetation.clearRoads(world.roads, change));
  const build = (x1, z1, x2, z2) => network.build([{ x: x1, z: z1 }, { x: x2, z: z2 }]).segments;
  const [first] = build(0, 0, 100, 0);
  cleared.length = 0;
  const [remote] = build(0, 200, 100, 200);
  assert.deepEqual(cleared, [remote]);

  cleared.length = 0;
  const [extension] = build(100, 0, 100, 80);
  assert.deepEqual(cleared.sort(), [first, extension].sort());

  cleared.length = 0;
  build(50, -50, 50, 50);
  assert.ok(!world.roads.segments.has(first));
  assert.ok(!cleared.includes(remote));
  for (const seg of world.roads.segments.values()) {
    if (seg.id !== remote && seg.id !== extension) assert.ok(cleared.includes(seg.id));
  }

  cleared.length = 0;
  network.remove(remote);
  assert.deepEqual(cleared, []);
  network.refreshAll();
  assert.deepEqual(cleared.sort(), [...world.roads.segments.keys()].sort());
  cleared.length = 0;
  network.clear();
  assert.deepEqual(cleared, []);
});

test('existing roads and edits without a usable delta receive a full clearing pass', () => {
  const a = { id: 'a', points: [{ x: 0, z: 0 }, { x: 10, z: 0 }], width: 8 };
  const b = { id: 'b', points: [{ x: 0, z: 40 }, { x: 10, z: 40 }] };
  const roads = { version: 7, segments: new Map([[a.id, a], [b.id, b]]) };
  const { vegetation, cleared } = recordClearings(roads);
  vegetation.clearRoads(roads);
  assert.deepEqual(cleared.splice(0), ['a', 'b']);

  roads.version++;
  vegetation.clearRoads(roads, { version: roads.version, affected: ['b'] });
  assert.deepEqual(cleared.splice(0), ['b']);
  roads.version += 2;
  vegetation.clearRoads(roads, { version: roads.version, affected: ['b'] });
  assert.deepEqual(cleared.splice(0), ['a', 'b']);

  roads.version++;
  vegetation.clearRoads(roads, { version: roads.version, added: [], removed: [] });
  assert.deepEqual(cleared.splice(0), ['a', 'b']);
  roads.segments = new Map(roads.segments);
  roads.version++;
  vegetation.clearRoads(roads, { version: roads.version, affected: [] });
  assert.deepEqual(cleared, ['a', 'b']);
});
