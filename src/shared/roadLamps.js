/** Pole positions along a trimmed segment, shared by the road mesh, its lights and driveway placement. */
export function* roadLampStations(seg, lamps) {
  if (!lamps) return;
  const margin = 3; // also used by the asphalt lighting shader
  const start = Math.min(seg.trimA || 0, seg.length), end = Math.max(start, seg.length - (seg.trimB || 0));
  const first = Math.ceil((start + margin + seg.phase) / lamps.spacing - 0.5);
  const last = Math.floor((end - margin + seg.phase) / lamps.spacing - 0.5);
  for (let i = first; i <= last; i++) {
    const side = lamps.alternate ? (i % 2 === 0 ? 1 : -1) : 0;
    yield { s: (i + 0.5) * lamps.spacing - seg.phase, side };
  }
}

/** Nearest clear opening on the usable kerb between junctions, measured from segment end A. */
export function drivewayOpening(segment, side, station, halfWidth, lamps) {
  const start = segment.trimA || 0, end = segment.length - (segment.trimB || 0);
  if (end - start < 2) return null;
  const half = Math.min(halfWidth, (end - start) / 2);
  const lo = start + half, hi = end - half;
  let s = Math.max(lo, Math.min(hi, station));
  const clearance = half + 0.5;
  for (const pole of roadLampStations(segment, lamps)) {
    if (pole.side !== side || Math.abs(s - pole.s) >= clearance) continue;
    const left = pole.s - clearance, right = pole.s + clearance;
    if (left >= lo && (s < pole.s || right > hi)) s = left;
    else if (right <= hi) s = right;
    else return null;
  }
  return { s, half };
}
