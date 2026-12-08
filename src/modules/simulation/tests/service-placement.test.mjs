import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { PropScatter } from '../../props/PropScatter.js';
import { buildSegmentPieces } from '../../roads/RoadMesher.js';
import { mergeRaw } from '../../roads/GeomBuilder.js';
import { publicTypes } from '../../roads/RoadTypes.js';
import { buildChunkGeometry, pavementBaseHeight } from '../../terrain/TerrainChunks.js';
import { ServiceVisuals } from '../visuals.js';
import { World } from '../../../core/World.js';
import { EventBus } from '../../../core/EventBus.js';
import { RoadNetwork } from '../../roads/RoadNetwork.js';
import { Heightmap } from '../../terrain/Heightmap.js';
import { createServiceTool } from '../../tools/servicetool.js';
import { ZoneGrid } from '../../zoning/ZoneGrid.js';
import { Economy } from '../economy.js';
import { onboardingSteps } from '../../ui/onboarding.js';
import { ServicesModel } from '../services.js';

function newCity() {
  const world = new World({ mapSize: 320, seed: 7, time: 12 });
  const events = new EventBus();
  const hm = new Heightmap({ size: world.size, spacing: 2 });
  for (let j = 0; j < hm.N; j++) for (let i = 0; i < hm.N; i++) hm.data[j * hm.N + i] = 4 + j * 0.18 + i * 0.07;
  world.terrain.getHeight = (x, z) => hm.getHeight(x, z);
  world.terrain.api = {
    pavementBase: (x, z) => pavementBaseHeight(hm, x, z),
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
    types: publicTypes(), surfaceHeight: network.surfaceHeight.bind(network),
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

function servicePavement(world, events, model) {
  const visuals = new ServiceVisuals({ world, events, scene: new THREE.Scene(), engine: { registerMaterial() {} } }, model);
  visuals.materials = { concrete: new THREE.MeshBasicMaterial() };
  visuals.rebuild();
  return ['asphalt', 'asphalt_dark'].map(key => visuals.meshes.get(key)).filter(Boolean);
}

function surfaceY(meshes, x, z) {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, 100, z), new THREE.Vector3(0, -1, 0));
  return ray.intersectObjects(meshes, false)[0]?.point.y ?? -Infinity;
}

for (const [roadType, side] of [['local', 1], ['avenue', -1]]) {
  test(`tower driveway stays visible from the yard to the traffic lane on a graded ${roadType} road`, () => {
    const { world, model, network, hm, events } = newCity();
    const pos = (along, across) => ({ x: along * 0.8 - across * 0.6 * side, z: along * 0.6 + across * 0.8 * side });
    network.build([pos(-100, 0), pos(100, 0)], roadType);
    const road = [...network.segments.values()][0];
    const setback = road.width / 2 + 22;
    const { x, z } = pos(0, setback);
    const tower = model.place('water', x, z, { yaw: Math.atan2(0.6 * side, -0.8 * side), free: true });
    assert.ok(tower);
    const ground = [2, 4].map(step => new THREE.Mesh(buildChunkGeometry(hm, -40, -40, 80, 80 / step, 1)));
    const pieces = buildSegmentPieces(road, network, world);
    const street = [...pieces.byMat.values()]
      .map(raw => new THREE.Mesh(mergeRaw([raw], raw.layout), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
    const terrainBefore = hm.data.slice();
    const pavement = servicePavement(world, events, model);
    const laneEdge = world.roads.api.types[roadType].carriageway / 2;
    const [drive] = world.services.driveways;
    const streetOffset = drive.edgeX * 0.8 + drive.edgeZ * 0.6;
    assert.ok(Math.abs(streetOffset) < 4.1, 'mouth stays close to the gate');
    for (const pole of pieces.lamps) assert.equal(surfaceY(pavement, pole.x, pole.z), -Infinity);
    const pointOnDrive = (along, across) => {
      const blend = THREE.MathUtils.clamp((setback - 17 - across) / 5, 0, 1);
      return pos(along + blend * streetOffset, across);
    };
    for (const along of [-2.6, 0, 2.6]) {
      for (let across = setback - 9.1; across >= laneEdge - 0.2; across -= 0.25) {
        const p = pointOnDrive(along, across);
        const y = surfaceY(pavement, p.x, p.z);
        const other = Math.max(surfaceY(street, p.x, p.z), surfaceY(ground, p.x, p.z));
        assert.ok(y > other, `driveway buried or missing at (${along}, ${across}): pavement ${y}, ground or street ${other}`);
      }
      const lip = pointOnDrive(along, laneEdge - 0.2);
      const step = surfaceY(pavement, lip.x, lip.z) - surfaceY(street, lip.x, lip.z);
      assert.ok(step > 0 && step < 0.15, `driveway lip meets the driving surface: ${step}`);
    }
    assert.deepEqual(hm.data, terrainBefore);
  });
}

test('a tower away from a street keeps its paved gate entrance', () => {
  const { world, model, events } = newCity();
  assert.ok(model.place('water', 0, 0, { free: true }));
  const pavement = servicePavement(world, events, model);
  for (const z of [9.1, 12, 14, 16.9]) assert.ok(surfaceY(pavement, 0, z) > world.terrain.getHeight(0, z));
  assert.equal(surfaceY(pavement, 0, 19), -Infinity);
});

test('placing a tower clears existing sidewalk furniture at the entrance and removing it releases the kerb', () => {
  const { world, model, events, network } = newCity();
  network.build([{ x: -100, z: 0 }, { x: 100, z: 0 }], 'local');
  const kinds = new Map(['bench', 'bin', 'sign_post', 'hydrant', 'car_sedan', 'car_van']
    .map(key => [key, { items: [] }]));
  const scatter = new PropScatter({ world }, { kinds, modelSizes: {} });
  scatter.scatter();
  const bench = kinds.get('bench').items.find(p => Math.abs(p.x) < 60);
  assert.ok(bench);
  const side = Math.sign(bench.z);
  const tower = model.place('water', bench.x, side * 28, { free: true, yaw: side > 0 ? Math.PI : 0 });
  assert.ok(tower);
  servicePavement(world, events, model);
  const [drive] = world.services.driveways;
  assert.ok(Math.abs(bench.x - drive.edgeX) < drive.halfWidth, 'original bench stood in this opening');
  scatter.scatter();
  for (const [key, kind] of kinds) for (const item of kind.items) {
    assert.ok(Math.sign(item.z) !== side || Math.abs(item.x - drive.edgeX) > drive.halfWidth,
      `${key} blocks the driveway`);
  }
  model.remove(tower.id);
  servicePavement(world, events, model);
  scatter.scatter();
  assert.ok(kinds.get('bench').items.some(p => p.x === bench.x && p.z === bench.z));
});

test('road hookups follow a real intersection, disconnect on demolition and ignore a footpath', () => {
  const { world, network, model } = newCity();
  const line = (x, z) => ({ x, z });
  const street = (z) => network.build([line(-110, z), line(110, z)], 'local');
  street(-45);
  street(45);
  const zones = new ZoneGrid(world, new EventBus());
  zones.rebuild();
  zones.paintCells(zones.cells.filter(c => c.x > 30 && c.z > 50), 'res-low');
  const home = zones.lots[0];
  assert.ok(home);
  const water = model.place('water', -55, -73, { free: true });
  const wind = model.place('wind', 35, -67, { free: true });
  assert.ok(water?.roadSegmentId && wind?.roadSegmentId);
  const lotCoverage = () => ['water', 'power'].map(type => model.coverageAt(home.x, home.z, type, home.roadSegmentId));
  assert.deepEqual(lotCoverage(), [0, 0]);
  assert.equal(model.stats().power.capacity, 1200);
  const join = (type) => network.build([line(-110, -45), line(-110, 45)], type);
  join('path');
  assert.deepEqual(lotCoverage(), [0, 0]);
  const bridge = () => [...network.segments.values()].find(seg => seg.a !== seg.b && Math.abs(seg.points[0].z - seg.points.at(-1).z) > 70);
  network.remove(bridge().id);
  join('local');
  assert.deepEqual(lotCoverage(), [1, 1]);
  network.remove(bridge().id);
  assert.deepEqual(lotCoverage(), [0, 0]);
  join('avenue');
  assert.deepEqual(lotCoverage(), [1, 1]);
  model.remove(wind.id);
  assert.deepEqual(lotCoverage(), [1, 0]);
  assert.equal(model.stats().power.capacity, 0);
});

test('a road built up to an existing entrance brings its utility online immediately', () => {
  const { network, model } = newCity();
  const tower = model.place('water', 0, 0, { free: true });
  assert.equal(tower.roadSegmentId, null);
  assert.equal(model.stats().water.capacity, 0);
  network.build([{ x: -100, z: 38 }, { x: 100, z: 38 }], 'local');
  assert.ok(tower.roadSegmentId);
  assert.equal(model.api.roadSupply(tower.roadSegmentId, 'water'), 1);
  assert.equal(model.stats().water.capacity, 6000);
  network.remove(tower.roadSegmentId);
  assert.equal(tower.roadSegmentId, null);
  assert.equal(model.stats().water.capacity, 0);
});

test('a detached coal plant cannot boost a saturated turbine network', () => {
  const { network, model } = newCity();
  for (const z of [-60, 60]) network.build([{ x: -110, z }, { x: 110, z }], 'local');
  const wind = model.place('wind', -20, -82, { free: true });
  const coal = model.place('power', -20, 15, { free: true });
  assert.ok(wind?.roadSegmentId && coal?.roadSegmentId);
  const island = model.network.byRoad.get(wind.roadSegmentId);
  island.residents = 2400;
  model.updateStrain({}, 1);
  assert.equal(model.api.roadSupply(wind.roadSegmentId, 'power'), 0.5);
  assert.equal(model.api.roadSupply(coal.roadSegmentId, 'power'), 1);
  assert.equal(model.stats().power.upkeep, wind.upkeep + coal.upkeep);
});

test('the starter services supply a real residential lot and the economy can complete the guide', () => {
  const { world, network, model, events } = newCity();
  world.services.types = model.api.types;
  const zones = new ZoneGrid(world, events);
  network.build([{ x: -130, z: 0 }, { x: 130, z: 0 }], 'local');
  zones.rebuild();
  zones.paintCells(zones.cells.filter(c => c.z > 0 && c.x > 15), 'res-low');
  world.zones.lots = zones.lots;
  const lot = zones.lots[0];
  assert.ok(lot);
  const [, zone, water, power, speed, grow] = onboardingSteps;
  assert.ok(zone.done(world));
  assert.equal(water.done(world), false);
  assert.equal(power.done(world), false);
  const cash = world.economy.money;
  assert.ok(model.place('water', -70, -28));
  assert.ok(water.done(world));
  assert.equal(power.done(world), false);
  const turbine = model.place('wind', 30, -22);
  assert.ok(turbine);
  assert.ok(power.done(world));
  assert.equal(cash - world.economy.money, 48000);
  world.buildings.list.push({ ...lot, state: 'built', residents: 8 });
  const economy = new Economy(world, events, model, world.rng);
  for (let i = 0; i < 240 && !world.economy.population; i++) economy.hour();
  assert.equal(world.economy.coverage.power, 1);
  assert.equal(world.economy.coverage.water, 1);
  assert.ok(speed.done(world) && grow.done(world));
  const scene = new THREE.Scene();
  const visuals = new ServiceVisuals({ world, events, scene, engine: { registerMaterial() {} } }, model);
  visuals.materials = { concrete: new THREE.MeshBasicMaterial() };
  visuals.rebuild();
  const rotor = visuals.rotors.get(turbine.id);
  assert.ok(rotor?.geometry.attributes.position.count > 0);
  assert.ok(Number.isFinite(rotor.position.y));
  model.remove(turbine.id);
  visuals.rebuild();
  assert.equal(visuals.rotors.size, 0);
  visuals.dispose();
});
