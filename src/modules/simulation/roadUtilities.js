import { carriesUtilities } from '../../shared/serviceSite.js';
import { SERVICE_TYPES } from '../../shared/infrastructure.js';
import { utilityFrontage } from './driveway.js';

export const ROAD_UTILITIES = ['power', 'water'];

/** Each drivable road island has its own sources, customers and capacity. */
export class RoadUtilities {
  constructor(world) {
    this.world = world;
    this.byRoad = new Map();
    this.islands = [];
    this.version = -1;
    this.gridRoads = null;
  }

  rebuild(sources) {
    const { roads } = this.world;
    if (roads.version !== this.version) {
      this.version = roads.version;
      this.byRoad.clear();
      this.islands.length = 0;
      this.gridRoads = null;
      for (const seg of roads.segments.values()) {
        if (!carriesUtilities(seg) || this.byRoad.has(seg.id)) continue;
        const island = { capacity: {}, demand: {}, supply: {}, residents: 0, homes: 0 };
        const queue = [seg];
        this.islands.push(island);
        this.byRoad.set(seg.id, island);
        for (let i = 0; i < queue.length; i++) {
          for (const nodeId of [queue[i].a, queue[i].b]) {
            for (const id of roads.nodes.get(nodeId)?.segments || []) {
              const next = roads.segments.get(id);
              if (!next || !carriesUtilities(next) || this.byRoad.has(id)) continue;
              this.byRoad.set(id, island);
              queue.push(next);
            }
          }
        }
      }
    }
    for (const island of this.islands) {
      island.capacity.power = 0;
      island.capacity.water = 0;
    }
    for (const source of sources) {
      const def = SERVICE_TYPES[source.type];
      if (!def.network) continue;
      const gate = utilityFrontage(roads.api, def, source.x, source.z, source.yaw);
      source.roadSegmentId = gate?.segmentId ?? null;
      const island = this.byRoad.get(source.roadSegmentId);
      if (island) island.capacity[def.network] += source.capacity;
    }
    this.balance(this.efficiency ?? 1);
  }

  islandAt(x, z, roadId) {
    if (roadId != null) return this.byRoad.get(roadId);
    if (!this.islands.length) return;
    const hit = this.world.roads.api?.nearest?.(x, z, 40, carriesUtilities);
    return hit && this.byRoad.get(hit.segment.id);
  }

  resetDemand() {
    for (const island of this.islands) {
      island.residents = 0;
      island.homes = 0;
      island.jobs = 0;
    }
  }

  balance(efficiency) {
    this.efficiency = efficiency;
    for (const island of this.islands) {
      const demand = island.residents + (island.jobs || 0) * 0.6;
      for (const type of ROAD_UTILITIES) {
        island.demand[type] = island.capacity[type] ? demand : 0;
        island.supply[type] = Math.min(1, island.capacity[type] * efficiency / Math.max(1, demand));
      }
    }
  }

  // Cache display samples only when an overlay requests them. Gameplay uses the actual lot frontage.
  grid(type, n, res, effective) {
    if (!this.gridRoads) {
      const cells = new Array(n * n);
      const half = this.world.half;
      const dist = new Float32Array(n * n).fill(Infinity);
      for (const [id, island] of this.byRoad) {
        const seg = this.world.roads.segments.get(id);
        const { xs, zs, ds } = seg.samples;
        const stride = Math.max(1, Math.floor(res / (2 * ds)));
        for (let k = 0; k < xs.length; k = Math.min(k + stride, xs.length - 1)) {
          const reach = seg.width / 2 + this.world.cellSize * 4;
          const ix = Math.floor((xs[k] + half) / res), iz = Math.floor((zs[k] + half) / res);
          const span = Math.ceil(reach / res);
          for (let j = Math.max(0, iz - span); j <= Math.min(n - 1, iz + span); j++) {
            for (let i = Math.max(0, ix - span); i <= Math.min(n - 1, ix + span); i++) {
              const dx = (i + 0.5) * res - half - xs[k], dz = (j + 0.5) * res - half - zs[k];
              const d2 = dx * dx + dz * dz, index = j * n + i;
              if (d2 > reach * reach || d2 >= dist[index]) continue;
              dist[index] = d2;
              cells[index] = island;
            }
          }
          if (k === xs.length - 1) break;
        }
      }
      this.gridRoads = cells;
    }
    return Float32Array.from(this.gridRoads, island => effective ? island?.supply[type] || 0 : Number(!!island?.capacity[type]));
  }
}
