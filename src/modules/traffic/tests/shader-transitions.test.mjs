import test from 'node:test';
import { ShaderLib } from 'three';
import { createPedestrianMaterial, createVehicleMaterial } from '../materials.js';
import { assertSmoothstepEdges } from '../../../../tools/testing/assert-smoothstep-edges.mjs';

const engine = { registerMaterial() {} };

test('vehicle shading uses increasing smoothstep edges', () => {
  assertSmoothstepEdges(createVehicleMaterial(engine), ShaderLib.physical);
});

test('pedestrian shading uses increasing smoothstep edges', () => {
  assertSmoothstepEdges(createPedestrianMaterial(engine), ShaderLib.standard);
});
