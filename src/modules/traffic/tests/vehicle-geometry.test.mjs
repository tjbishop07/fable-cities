import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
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
