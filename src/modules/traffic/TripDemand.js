/** Trip origins and destinations on streets serving occupied homes and workplaces. */
export class TripDemand {
  constructor(world, net) {
    this.sources = [];
    this.buildings = new Set();
    this.total = 0;
    this.laneLength = 0;

    const streets = new Map();
    for (const idx of net.laneElems) {
      const lane = net.elements[idx];
      let street = streets.get(lane.segmentId);
      if (!street) {
        street = { lanes: [], length: 0, used: false };
        streets.set(lane.segmentId, street);
      }
      street.lanes.push(idx);
      street.length += lane.poly.len;
    }

    const lots = new Map(world.zones.lots.map(lot => [lot.id, lot]));
    for (const b of world.buildings.list) {
      if (b.state !== 'built') continue;
      const trips = (b.occupants || 0) * 0.075 + (b.jobs || 0) * 0.05;
      if (trips <= 0) continue;
      const lot = lots.get(b.lotId);
      const segmentId = lot?.roadSegmentId ?? b.roadSegmentId;
      const street = streets.get(segmentId);
      if (!street) continue;
      const seg = world.roads.segments.get(segmentId);
      if (!street.used) {
        this.laneLength += street.length;
        street.used = true;
      }
      // Lane polylines start at the junction trim. Frontage t measures the full road.
      const station = (lot?.frontage?.t ?? 0.5) * seg.length;
      const fraction = Math.max(0, Math.min(1, (station - seg.trimA) / Math.max(1, seg.length - seg.trimA - seg.trimB)));
      this.total += trips;
      this.sources.push({ buildingId: b.id, lanes: street.lanes, fraction, width: lot?.w ?? b.w ?? 12, cumulative: this.total });
      this.buildings.add(b.id);
    }
  }

  pick(rng) {
    if (!this.sources.length) return null;
    const draw = rng() * this.total;
    let lo = 0, hi = this.sources.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (draw < this.sources[mid].cumulative) hi = mid;
      else lo = mid + 1;
    }
    return this.sources[lo];
  }
}
