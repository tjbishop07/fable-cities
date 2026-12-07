import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, MeshBasicMaterial, OrthographicCamera, Scene } from 'three';
import { EventBus } from '../../../core/EventBus.js';
import { World } from '../../../core/World.js';
import { RoadNetwork } from '../../roads/RoadNetwork.js';
import { publicTypes } from '../../roads/RoadTypes.js';
import { buildSegmentPieces } from '../../roads/RoadMesher.js';
import { PropRenderer } from '../PropRenderer.js';
import { PropScatter } from '../PropScatter.js';

test('bare streets have no planted trees or parked cars, and occupied frontage unlocks parking', t => {
  const world = new World({ mapSize: 512, seed: 7, time: 12 });
  const network = new RoadNetwork(world, new EventBus());
  world.roads.api = { types: publicTypes(), sampleEdge: network.sampleEdge.bind(network),
    surfaceHeight: network.surfaceHeight.bind(network) };
  const road = network.build([{ x: -150, z: 0 }, { x: 150, z: 0 }], 'local').segments[0];
  const avenue = network.build([{ x: -150, z: 80 }, { x: 150, z: 80 }], 'avenue').segments[0];
  const pieces = buildSegmentPieces(network.segments.get(avenue), network, world);
  assert.ok(pieces.byMat.has('median') && pieces.lamps.length);
  assert.equal(pieces.trees?.length || 0, 0);
  assert.ok(!pieces.byMat.has('soil'));

  const cars = ['car_sedan', 'car_hatch', 'car_estate', 'car_van', 'car_covered'];
  const trees = ['tree_broad', 'tree_broad_b', 'tree_upright', 'tree_upright_b', 'tree_small', 'tree_conifer', 'tree_pit'];
  const geometry = new BoxGeometry(), material = new MeshBasicMaterial();
  const kinds = new Map([...cars, ...trees, 'contact'].map(id => [id, {
    id, items: [], parts: [{ geometry, material }], cap: 100, maxDist: 500, radius: 3,
  }]));
  const assets = { kinds, modelSizes: {}, shared: { uNight: { value: 0 } } };
  const ctx = { world, scene: new Scene(), engine: { quality: { density: 1 } } };
  const scatter = new PropScatter(ctx, assets);
  const renderer = new PropRenderer(ctx, assets);
  t.after(() => { renderer.dispose(); geometry.dispose(); material.dispose(); });
  const camera = new OrthographicCamera(-200, 200, 200, -200, 1, 500);
  camera.position.set(0, 160, 20);
  camera.lookAt(0, 0, 0);
  scatter.scatter();
  assert.ok([...cars, ...trees].every(id => !kinds.get(id).items.length));

  const lot = { id: 'lot1', buildingId: 1, type: 'res-low', x: 0, z: 16, w: 32, d: 20,
    side: 1, roadSegmentId: road, corners: [-16, 6, 16, 6, 16, 26, -16, 26],
    frontage: { x: 0, z: 6, nx: 0, nz: 1, t: 0.5, length: 32 } };
  world.zones.lots.push(lot);
  const home = { ...lot, id: 1, lotId: lot.id, residents: 40, occupants: 0, state: 'construction' };
  world.buildings.list.push(home);
  scatter.scatter(2);
  assert.ok(cars.every(id => !kinds.get(id).items.length));
  home.state = 'built';
  scatter.scatter(2);
  const spaces = cars.flatMap(id => kinds.get(id).items);
  assert.ok(spaces.length >= 2 && spaces.every(p => Math.abs(p.x) <= lot.w / 2));
  renderer.build();
  const drawn = () => { renderer.pass(camera); return cars.reduce((n, id) => n + (kinds.get(id).meshes[0]?.count || 0), 0); };
  assert.equal(drawn(), 0);
  home.occupants = 3;
  const first = drawn();
  assert.ok(first > 0);
  home.occupants = 40;
  assert.ok(drawn() > first);
  home.occupants = 0;
  assert.equal(drawn(), 0);
  assert.equal(kinds.get('contact').meshes[0].count, 0);
});
