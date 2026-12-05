import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import test from 'node:test';
import { assertShaderSmoothstepEdges } from '../../../tools/testing/assert-smoothstep-edges.mjs';

test('inline GLSL uses increasing literal smoothstep edges', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  for (const path of readdirSync(root, { recursive: true })) {
    if (!path.endsWith('.js')) continue;
    const source = readFileSync(join(root, path), 'utf8');
    for (const [, glsl] of source.matchAll(/\/\*\s*glsl\s*\*\/\s*`([^`]*)`/gi)) {
      assertShaderSmoothstepEdges(glsl, path);
    }
  }
});
