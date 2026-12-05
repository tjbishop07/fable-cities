import assert from 'node:assert/strict';

/** Check literal edges in the GLSL emitted by a material's compile hook. */
export function assertSmoothstepEdges(material, shaderTemplate) {
  const shader = { ...shaderTemplate, uniforms: {} };
  material.onBeforeCompile(shader);
  assertShaderSmoothstepEdges(shader.fragmentShader, material.type);
}

export function assertShaderSmoothstepEdges(glsl, label) {
  const source = glsl.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  const number = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?`;
  const calls = new RegExp(String.raw`\bsmoothstep\s*\(\s*(${number})\s*,\s*(${number})\s*,`, 'g');
  for (const [call, low, high] of source.matchAll(calls)) {
    assert.ok(Number(low) < Number(high), `${label}: unordered GLSL edges in ${call}`);
  }
}
