import test from 'node:test';
import { ShaderLib } from 'three';
import { createTerrainMaterial } from '../TerrainMaterial.js';
import { assertSmoothstepEdges } from '../../../../tools/testing/assert-smoothstep-edges.mjs';

test('terrain smoothstep calls with constant thresholds use increasing edges', () => {
  assertSmoothstepEdges(createTerrainMaterial({}), ShaderLib.standard);
});
