import assert from 'node:assert/strict';
import test from 'node:test';
import { ShaderLib } from 'three';
import { createTerrainMaterial } from '../TerrainMaterial.js';

test('terrain smoothstep calls with constant thresholds use increasing edges', () => {
  const material = createTerrainMaterial({});
  const shader = { ...ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader);

  // Both map variants use this source. Strip GLSL comments before inspecting calls.
  const source = shader.fragmentShader.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  const number = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?`;
  const calls = new RegExp(String.raw`\bsmoothstep\s*\(\s*(${number})\s*,\s*(${number})\s*,`, 'g');
  for (const [call, low, high] of source.matchAll(calls)) {
    assert.ok(Number(low) < Number(high), `Unordered GLSL edges in ${call}`);
  }
});
