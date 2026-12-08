/** Space around the building envelope for the landscaped pad, kerbs and paved aprons. */
const siteMargins = {
  wind: [4, 5], water: [5, 8], sewage: [5, 9], garbage: [5, 9], power: [7, 11],
  police: [8, 8], fire: [9, 8], health: [11, 11], education: [7, 7],
};

export function serviceSite(def, x, z, yaw = 0) {
  const [side, end] = siteMargins[def.id] || [8, 8];
  return { x, z, yaw, w: def.w + side * 2, d: def.d + end * 2 };
}

// A terrain cell is 2 m square. Keep all four height samples supporting the pavement intact.
const ROAD_CLEARANCE = 3;

/** Face local +Z toward the street. Within a zoning cell of the frontage, seat the whole site beside it. */
export function roadsideSite(def, cursor, roads, offset, cellSize = 8) {
  const site = serviceSite(def, cursor.x, cursor.z, offset);
  const hit = roads?.nearest?.(site.x, site.z, 90, def.network ? carriesUtilities : undefined);
  if (!hit?.tangent || !hit.point) return site;
  const { point, tangent, segment } = hit;
  const dx = site.x - point.x, dz = site.z - point.z;
  const lateral = -dx * tangent.z + dz * tangent.x;
  const side = Math.sign(lateral) || 1;
  const nx = -tangent.z * side, nz = tangent.x * side;
  site.yaw = Math.atan2(-nx, -nz) + offset;
  const halfRoad = segment.width / 2;
  const extent = (site.w * Math.abs(Math.sin(offset)) + site.d * Math.abs(Math.cos(offset))) / 2;
  const target = halfRoad + extent + ROAD_CLEARANCE + 2;
  // Pavement clicks stay blocked. Beyond a dead end, preserve the player's position along the road.
  if (Math.abs(lateral) > halfRoad && Math.abs(lateral) <= target + cellSize
      && Math.abs(dx * tangent.x + dz * tangent.z) <= 1) {
    site.x = point.x + nx * target;
    site.z = point.z + nz * target;
  }
  return site;
}

/** Test the entire rotated lot against the width of every nearby road, including curves and end caps. */
export function siteTouchesRoad(site, roads) {
  if (!roads) return false;
  const hw = site.w / 2, hd = site.d / 2;
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
  const radius = Math.hypot(hw, hd) + ROAD_CLEARANCE;
  const distanceSq = (x, z) => {
    const dx = x - site.x, dz = z - site.z;
    const ex = Math.max(0, Math.abs(dx * c - dz * s) - hw);
    const ez = Math.max(0, Math.abs(dx * s + dz * c) - hd);
    return ex * ex + ez * ez;
  };
  if (!roads.segmentsInRadius) {
    const hit = roads.nearest?.(site.x, site.z, radius + 32);
    return !!hit && hit.distance < radius + hit.segment.width / 2;
  }
  for (const seg of roads.segmentsInRadius(site.x, site.z, radius + 1)) {
    const { xs, zs, ds } = seg.samples;
    // Half a sample interval covers the curve between adjacent centreline samples.
    const reach = seg.width / 2 + ROAD_CLEARANCE + ds / 2;
    for (let i = 0; i < xs.length; i++) {
      if (distanceSq(xs[i], zs[i]) <= reach * reach) return true;
    }
    for (const id of [seg.a, seg.b]) {
      const node = roads.getNode?.(id);
      if (node?.junction?.pad && distanceSq(node.x, node.z) < (node.junction.padRadius + ROAD_CLEARANCE) ** 2) return true;
    }
  }
  return false;
}

export const carriesUtilities = segment => segment.type !== 'path';

// These entrances are shared by the rendered driveway and the utility simulation.
export function utilityEntrance(def) {
  if (def.id === 'power') return { x: -10, z: def.d / 2 + 11, w: 10 };
  if (def.id === 'water') return { x: 0, z: def.d / 2 + 8, w: 6, apronLength: 8 };
  return { x: 0, z: def.d / 2 + 4, w: 4, apronLength: 5 };
}
