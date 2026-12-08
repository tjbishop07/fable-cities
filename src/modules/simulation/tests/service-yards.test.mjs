import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { SERVICE_TYPES } from '../../../shared/infrastructure.js';
import { makeRng } from '../../../shared/random.js';
import { serviceSite } from '../../../shared/serviceSite.js';
import { buildDriveway } from '../driveway.js';
import { makeBuilder, RECIPES } from '../recipes.js';

function layout(def) {
  const site = serviceSite(def, 0, 0);
  const builder = makeBuilder(0, site);
  RECIPES[def.id](builder, def, makeRng(7));
  const world = { terrain: { getHeight: () => 0 } };
  for (const gate of builder.access) {
    buildDriveway((key, geo) => builder.add(key, geo), world, gate, new THREE.Matrix4());
  }
  function bounds(material) {
    return builder.list.filter(part => part.key === material).map(({ geo }) => {
      geo.computeBoundingBox();
      return geo.boundingBox;
    });
  }
  const stripes = bounds('paint_white').filter(b => b.min.y > 0.11 && b.max.y < 0.25
    && [b.max.x - b.min.x, b.max.z - b.min.z].some(span => Math.abs(span - 0.13) < 0.005))
    .map(b => b.getCenter(new THREE.Vector3()));
  return { builder, site, asphalt: bounds('asphalt'), panels: bounds('mesh'), stripes };
}

// Sample the actual parking slabs, access aprons and chain-link panels in site coordinates.
function pavedArea(site, asphalt, panels, start) {
  const step = 0.5, width = Math.ceil(site.w / step) + 3, depth = Math.ceil(site.d / step) + 3;
  const contains = (box, x, z, margin = 0) => x >= box.min.x - margin && x <= box.max.x + margin
    && z >= box.min.z - margin && z <= box.max.z + margin;
  const open = new Uint8Array(width * depth);
  for (let j = 0; j < depth; j++) for (let i = 0; i < width; i++) {
    const x = (i - Math.floor(width / 2)) * step, z = (j - Math.floor(depth / 2)) * step;
    // A 1.8 m wide vehicle must fit on the connected pavement and through each fence opening.
    const paved = [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]
      .every(([dx, dz]) => asphalt.some(box => contains(box, x + dx, z + dz, 0.001)));
    if (paved && !panels.some(box => contains(box, x, z, 0.9))) open[j * width + i] = 1;
  }
  const cell = (x, z) => (Math.round(z / step) + Math.floor(depth / 2)) * width
    + Math.round(x / step) + Math.floor(width / 2);
  const first = cell(start.x, start.z), queue = [first];
  assert.ok(open[first], 'the road entrance opens onto vehicle-width pavement');
  open[first] = 2;
  for (let i = 0; i < queue.length; i++) {
    for (const next of [queue[i] - 1, queue[i] + 1, queue[i] - width, queue[i] + width]) {
      if (open[next] !== 1) continue;
      open[next] = 2;
      queue.push(next);
    }
  }
  return (x, z) => open[cell(x, z)] === 2;
}

for (const def of Object.values(SERVICE_TYPES)) {
  test(`${def.name} vehicle gates lead through its fence to the staff parking`, () => {
    const { site, builder, asphalt, panels, stripes } = layout(def);
    assert.ok(builder.access.length);
    const staff = builder.vehicles.filter(v => ['sedan', 'van', 'suv', 'police'].includes(v.model));
    assert.ok(staff.length, 'has occupied marked parking');
    assert.ok(panels.length >= 5, 'has a perimeter and a gate');
    const [gate] = builder.access;
    const inside = g => ({ x: g.x - g.dx * 1.5, z: g.z - g.dz * 1.5 });
    const reachable = pavedArea(site, asphalt, panels, inside(gate));
    for (const other of builder.access) {
      const p = inside(other);
      assert.ok(reachable(p.x, p.z), 'all road entrances join the same yard');
      // The panel geometry itself must leave a full-width slot all the way through the boundary.
      for (const offset of [-other.w / 2, 0, other.w / 2]) {
        for (let along = -2; along <= 2; along += 0.25) {
          const x = other.x + along * other.dx + offset * other.dz;
          const z = other.z + along * other.dz - offset * other.dx;
          assert.ok(!panels.some(b => x >= b.min.x - 0.13 && x <= b.max.x + 0.13
            && z >= b.min.z - 0.13 && z <= b.max.z + 0.13), 'fence clears the width of the road entrance');
        }
      }
    }
    for (const v of staff) {
      assert.ok(reachable(v.x, v.z), `paved route to the ${v.model} bay`);
      const near = stripes.filter(s => Math.hypot(s.x - v.x, s.z - v.z) < 3.3);
      assert.ok(near.some(a => near.some(b => a !== b && Math.hypot((a.x + b.x) / 2 - v.x,
        (a.z + b.z) / 2 - v.z) < 0.01)), 'vehicle is centred between two painted bay lines');
    }
    if (def.id === 'wind') {
      assert.ok(reachable(4.75, 0.5), 'second maintenance bay remains open');
      assert.ok(staff.every(v => Math.abs(v.x) > gate.w / 2 + 1.1), 'the parked van clears the gate');
    }
    for (const { geo } of builder.list) geo.dispose();
  });
}
