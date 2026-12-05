import assert from 'node:assert/strict';
import test from 'node:test';
import { Mesh, Raycaster, Vector3 } from 'three';
import { buildVehicleGeometry, buildWheelGeometry } from '../VehicleModels.js';

function glassTriangles(geometry) {
  const { position, aClass } = geometry.attributes;
  const indices = geometry.index.array;
  const triangles = [];
  for (let i = 0; i < indices.length; i += 3) {
    const face = Array.from(indices.subarray(i, i + 3));
    if (!face.some(id => aClass.getX(id) === 2)) continue;
    assert.ok(face.every(id => aClass.getX(id) === 2), 'a glass triangle shares a painted corner');
    triangles.push(face.map(id => new Vector3().fromBufferAttribute(position, id).toArray()));
  }
  return triangles;
}

test('passenger windows keep clean, matching outlines across detail levels', () => {
  for (const id of ['sedan', 'hatchback', 'suv']) {
    const close = glassTriangles(buildVehicleGeometry(id, 0));
    assert.ok(close.length > 0, id);
    assert.deepEqual(glassTriangles(buildVehicleGeometry(id, 1)), close, id);
  }
});

test('wheel faces are visible from the side their normals point toward', () => {
  for (const lod of [0, 1]) {
    const wheel = buildWheelGeometry(lod);
    const { position, normal } = wheel.attributes;
    const indices = wheel.index.array;
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = Array.from(indices.subarray(i, i + 3), id => new Vector3().fromBufferAttribute(position, id));
      const faceNormal = b.sub(a).cross(c.sub(a));
      const shadingNormal = new Vector3().fromBufferAttribute(normal, indices[i]);
      assert.ok(faceNormal.dot(shadingNormal) > 0, `LOD ${lod}, triangle ${i / 3}`);
    }
  }
});

function sideFinish(mesh, side, y, z) {
  const ray = new Raycaster(new Vector3(side * 5, y, z), new Vector3(-side, 0, 0));
  const [hit] = ray.intersectObject(mesh);
  assert.ok(hit && side * hit.point.x > 0.8, `missing exterior at side ${side}, y=${y}, z=${z}`);
  const { aClass, aSurf, aLight } = mesh.geometry.attributes;
  const finish = i => [aClass.getX(i), aSurf.getX(i), aSurf.getY(i), aLight.getX(i)];
  const surface = finish(hit.face.a);
  assert.deepEqual(finish(hit.face.b), surface, 'a face crosses a finish boundary');
  assert.deepEqual(finish(hit.face.c), surface, 'a face crosses a finish boundary');
  return surface;
}

test('bus windows, pillars, livery and curbside doors cover both flanks at both detail levels', () => {
  for (const lod of [0, 1]) {
    const mesh = new Mesh(buildVehicleGeometry('bus', lod));
    for (const side of [-1, 1]) {
      let panes = 0, last;
      for (let z = -4.98; z < 4.99; z += 0.04) {
        const [cls, , , light] = sideFinish(mesh, side, 1.91, z);
        if (cls === 3) {
          if (last !== cls) panes++;
          assert.equal(light, 10, 'bus glass carries the night illumination');
        }
        last = cls;
      }
      assert.ok(panes >= 6, `only ${panes} separate panes on side ${side}, LOD ${lod}`);
      assert.deepEqual(sideFinish(mesh, side, 1.12, 0.18), [1, 0, 1, 0], 'painted livery');
      for (const z of [-1.84, 4.36]) {
        const expected = side < 0 ? [3, 0, 0, 10] : [1, 0, 1, 0];
        assert.deepEqual(sideFinish(mesh, side, 1.12, z), expected, 'lower door glass only at the curb');
      }
    }
  }
});

test('van and truck cab glass stops at the sill and cargo sides keep their fleet paint', () => {
  for (const lod of [0, 1]) {
    const van = new Mesh(buildVehicleGeometry('van', lod));
    const truck = new Mesh(buildVehicleGeometry('truck', lod));
    for (const side of [-1, 1]) {
      assert.deepEqual(sideFinish(van, side, 1.51, 1.23), [2, 0, 0, 0]);
      assert.deepEqual(sideFinish(van, side, 0.85, 1.23), [1, 1, 0, 0]);
      assert.deepEqual(sideFinish(van, side, 1.63, -0.7), [1, 0, 1, 0]);
      assert.deepEqual(sideFinish(truck, side, 2.14, 2.95), [2, 0, 0, 0]);
      assert.deepEqual(sideFinish(truck, side, 1.48, 2.95), [1, 1, 0, 0]);
      assert.deepEqual(sideFinish(truck, side, 1.35, -1.73), [1, 0, 1, 0]);
      assert.deepEqual(sideFinish(truck, side, 2.63, -1.73), [1, 0, 1, 0]);
    }
  }
});
