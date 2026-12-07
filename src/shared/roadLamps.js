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
