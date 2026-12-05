import { Vector3 } from 'three';

/** Passenger cabin in metres, +Z forward. Each quad belongs to one finish, including at reduced detail. */
export function buildCarCabin({ wid, belt, roof, blBase, roofR, roofF, wsBase }, emitQuad) {
  const along = [0, 0.13, 0.49, 0.545, 0.94, 1];
  const across = [-1, -0.91, 0, 0.91, 1];
  const levels = [0, 0.22, 0.91, 1];
  const half = wid * 0.5;
  const skirt = belt - 0.12;
  const mix = (a, b, t) => a + (b - a) * t;

  // The side glass leans inward as it rises. The cabin is fullest at the centre pillar.
  function sidePoint(sign, u, v) {
    const end = (2 * u - 1) ** 2;
    const width = half * mix(0.94 - 0.045 * end, 0.77 - 0.04 * end, v);
    return new Vector3(sign * width, mix(skirt, roof - 0.04 - 0.035 * end, v),
      mix(mix(blBase, wsBase, u), mix(roofR, roofF, u), v));
  }

  function screenPoint(front, s, v) {
    const p = sidePoint(1, front ? 1 : 0, v);
    const bow = 1 - s * s;
    p.x *= s;
    p.y += 0.04 * bow * v;
    p.z += (front ? 1 : -1) * bow * mix(0.085, 0.05, v);
    return p;
  }

  function roofPoint(u, s) {
    const p = sidePoint(1, u, 1);
    const bow = 1 - s * s;
    p.x *= s;
    p.y += 0.04 * bow;
    p.z += (2 * u - 1) * bow * 0.05;
    return p;
  }

  // Smooth normals across each continuous surface. Keep the crease where a pane meets the roof.
  function panelGrid(us, vs, point, finish, reverse) {
    const points = vs.map(v => us.map(u => point(u, v)));
    const grid = points.map((row, j) => row.map((p, i) => {
      const du = new Vector3().subVectors(row[Math.min(i + 1, us.length - 1)], row[Math.max(i - 1, 0)]);
      const dv = new Vector3().subVectors(points[Math.min(j + 1, vs.length - 1)][i], points[Math.max(j - 1, 0)][i]);
      const n = du.cross(dv).normalize();
      if (reverse) n.negate();
      return { p, n };
    }));
    for (let j = 0; j + 1 < vs.length; j++) {
      for (let i = 0; i + 1 < us.length; i++) {
        const a = grid[j][i], b = grid[j][i + 1], c = grid[j + 1][i + 1], d = grid[j + 1][i];
        emitQuad(finish(i, j), reverse ? [a, d, c, b] : [a, b, c, d]);
      }
    }
  }

  for (const sign of [-1, 1]) {
    panelGrid(along, levels, (u, v) => sidePoint(sign, u, v), (i, j) => {
      if (j !== 1 || i === 0 || i === 4) return 'paint';
      return i === 2 ? 'trim' : 'glass';
    }, sign > 0);
  }
  for (const front of [false, true]) {
    panelGrid(across, levels, (s, v) => screenPoint(front, s, v), (i, j) => {
      if (i === 0 || i === 3 || j === 2) return 'paint';
      return j === 1 ? 'glass' : 'trim';
    }, !front);
  }
  panelGrid(along, across, roofPoint, () => 'paint', false);
}
