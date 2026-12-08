import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, MeshBasicMaterial, OrthographicCamera, Scene } from 'three';
import { EventBus } from '../../../core/EventBus.js';
import { World } from '../../../core/World.js';
import { RoadNetwork } from '../../roads/RoadNetwork.js';
import { ROAD_TYPES, publicTypes } from '../../roads/RoadTypes.js';
import { buildSegmentPieces } from '../../roads/RoadMesher.js';
import { PropRenderer } from '../PropRenderer.js';
import { PropScatter } from '../PropScatter.js';

const cars = ['car_sedan', 'car_hatch', 'car_estate', 'car_van', 'car_covered'];

test('bare streets are clear and an occupied house parks in its driveway on a two-lane road', t => {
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

  const trees = ['tree_broad', 'tree_broad_b', 'tree_upright', 'tree_upright_b', 'tree_small', 'tree_conifer', 'tree_pit'];
  const geometry = new BoxGeometry(), material = new MeshBasicMaterial();
  const kinds = new Map([...cars, ...trees, 'contact', 'driveway'].map(id => [id, {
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
  assert.equal(spaces.length, 1);
  const [drive] = kinds.get('driveway').items;
  assert.ok(Math.abs(drive.z - 2.7 * drive.sz - lot.frontage.z) < 0.001,
    'the driveway pavement meets the sidewalk');
  assert.ok(Math.abs(spaces[0].x) <= lot.w / 2 && spaces[0].z - 2.7 >= lot.frontage.z,
    'the whole driveway car fits behind the sidewalk');
  renderer.build();
  const drawn = () => { renderer.pass(camera); return cars.reduce((n, id) => n + (kinds.get(id).meshes[0]?.count || 0), 0); };
  assert.equal(drawn(), 0);
  home.occupants = 3;
  const first = drawn();
  assert.ok(first > 0);
  home.occupants = 40;
  assert.equal(drawn(), first);
  home.occupants = 0;
  assert.equal(drawn(), 0);
  assert.equal(kinds.get('contact').meshes[0].count, 0);
});

test('curb parking requires a complete bay outside the outermost travel lane', () => {
  // A straight eastbound segment; sampleEdge returns the outside of the sidewalk.
  function park(profile, side) {
    const width = 2 * (profile.cwHalf + 0.2 + profile.sidewalk);
    const seg = { id: 'street', type: profile.id, width, length: 100, trimA: 0, trimB: 0 };
    const building = { id: 1, lotId: 'lot1', state: 'built', w: 32, d: 20 };
    const world = { seed: 7, buildings: { list: [building] }, roads: {
      segments: new Map([[seg.id, seg]]),
      api: { types: { [seg.type]: { definition: profile } },
        sampleEdge: (_id, t, side) => ({ x: t * seg.length, y: 0, z: side * width / 2, nx: 0, nz: side }) },
    } };
    const kinds = new Map(cars.map(id => [id, { items: [] }]));
    const scatter = new PropScatter({ world }, { kinds });
    scatter.indexBuildings();
    scatter.density = 2;
    scatter.curbParking({ id: building.lotId, roadSegmentId: seg.id, side, frontage: { t: 0.5, length: 32 } });
    return [...kinds.values()].flatMap(k => k.items);
  }

  const local = ROAD_TYPES.local;
  for (const side of [-1, 1]) {
    for (const profile of Object.values(ROAD_TYPES)) {
      assert.equal(park(profile, side).length, 0, profile.id);
    }
    assert.equal(park({ ...local, cwHalf: 6.39 }, side).length, 0);
    const profile = { ...local, cwHalf: 6.4 };
    const spaces = park(profile, side);
    assert.equal(spaces.length, 5);
    for (const p of spaces) {
      const distance = p.z * side;
      // The widest parked van is 2.19 m across its mirrors.
      assert.ok(distance - 1.095 > local.cwHalf && distance + 1.095 < profile.cwHalf);
      assert.ok(Math.sin(p.yaw) * side > 0.99, 'parked car faces the adjacent traffic');
    }
    assert.deepEqual(spaces.map(p => p.parking.minimum).sort((a, b) => a - b), [1, 7, 13, 19, 25]);
  }
});
