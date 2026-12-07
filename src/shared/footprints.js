/** Ground rectangles use Three.js rotation about +Y. Local +Z is the front. */
export function obbCorners(l) {
  const c = Math.cos(l.yaw || 0), s = Math.sin(l.yaw || 0);
  const ax = { x: c, z: -s }, az = { x: s, z: c };
  const hw = l.w / 2, hd = l.d / 2;
  return [
    { x: l.x + ax.x * hw + az.x * hd, z: l.z + ax.z * hw + az.z * hd },
    { x: l.x - ax.x * hw + az.x * hd, z: l.z - ax.z * hw + az.z * hd },
    { x: l.x - ax.x * hw - az.x * hd, z: l.z - ax.z * hw - az.z * hd },
    { x: l.x + ax.x * hw - az.x * hd, z: l.z + ax.z * hw - az.z * hd },
  ];
}
function project(corners, ax) {
  let lo = Infinity, hi = -Infinity;
  for (const c of corners) { const p = c.x * ax.x + c.z * ax.z; if (p < lo) lo = p; if (p > hi) hi = p; }
  return [lo, hi];
}
/** Separating-axis test for two oriented rectangles (with padding). */
export function lotsOverlap(a, b, pad = 0.4) {
  const reach = (a.w + a.d + b.w + b.d) / 2 + pad;
  if (Math.abs(a.x - b.x) > reach || Math.abs(a.z - b.z) > reach) return false;
  const ca = obbCorners(a), cb = obbCorners(b);
  for (const l of [a, b]) {
    const c = Math.cos(l.yaw || 0), s = Math.sin(l.yaw || 0);
    for (const ax of [{ x: c, z: -s }, { x: s, z: c }]) {
      const [a0, a1] = project(ca, ax), [b0, b1] = project(cb, ax);
      if (a1 + pad < b0 || b1 + pad < a0) return false;
    }
  }
  return true;
}
