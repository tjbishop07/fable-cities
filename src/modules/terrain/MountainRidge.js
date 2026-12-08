import { lerp, smoothstep } from '../../shared/math.js';

// Both stamps use the same footprint, relief and north-up orientation for the comparison.
const SAMPLES = 129;
const sources = new Map([
  ['alpine', new URL('./ridges/alpine.bin', import.meta.url)],
  ['flagstaff', new URL('./ridges/flagstaff.bin', import.meta.url)],
]);
const loaded = new Map();

export async function loadMountainRidge(style) {
  if (!sources.has(style)) return null;
  if (!loaded.has(style)) {
    const loading = fetch(sources.get(style)).then(async (response) => {
      if (!response.ok) throw new Error(`Could not load the ${style} mountain ridge (${response.status})`);
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength !== SAMPLES * SAMPLES * 2) throw new Error(`Invalid ${style} ridge grid`);
      const view = new DataView(bytes);
      return Uint16Array.from({ length: SAMPLES * SAMPLES }, (_, i) => view.getUint16(i * 2, true));
    }).catch((error) => {
      loaded.delete(style);
      throw error;
    });
    loaded.set(style, loading);
  }
  return loaded.get(style);
}

/** Replace just the mountain relief in the northern foothills, feathering back to the seeded range. */
export function blendMountainRidge(grid, x, z, half, original, riverAndCoastMask) {
  const u = (x / half - 0.43) / 1.39;
  const v = (z / half + 1.24) / 0.80;
  const edge = 1 - Math.max(Math.abs(u), Math.abs(v));
  if (edge <= 0) return original;

  const gx = (u + 1) * 0.5 * (SAMPLES - 1), gz = (v + 1) * 0.5 * (SAMPLES - 1);
  const ix = Math.min(SAMPLES - 2, Math.floor(gx)), iz = Math.min(SAMPLES - 2, Math.floor(gz));
  const p = iz * SAMPLES + ix, fx = gx - ix, fz = gz - iz;
  const north = lerp(grid[p], grid[p + 1], fx);
  const south = lerp(grid[p + SAMPLES], grid[p + SAMPLES + 1], fx);
  const relief = lerp(north, south, fz) * (360 / 65535);
  return lerp(original, relief * riverAndCoastMask, smoothstep(0, 0.23, edge));
}
