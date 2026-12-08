import * as THREE from 'three';
import { carriesUtilities, deadEndAt, utilityEntrance } from '../../shared/serviceSite.js';
import { drivewayOpening } from '../../shared/roadLamps.js';

const SAMPLE_SPACING = 0.5; // resolve grade changes at the edge of a flattened lot
const GROUND_CLEARANCE = 0.12;
const ROAD_CLEARANCE = 0.055;
const LIP = 0.30; // overlap the asphalt, stopping short of the road's painted edge line

// Sample the same semicircle the junction mesher uses. Slice each concentric ring at
// the driveway's lateral offsets so the two wheel tracks stay parallel across the kerb.
function capMouth(roads, hit, node, tip, forward, lateral, halfWidth, type) {
  const { segment, tangent, t } = hit;
  const sign = t === 1 ? 1 : -1;
  const ax = sign * tangent.x, az = sign * tangent.z;
  const dx = tip.x - node.x, dz = tip.z - node.z;
  const distance = Math.hypot(dx, dz);
  const nx = dx / distance, nz = dz / distance;
  if (forward.x * nx + forward.z * nz > -0.25) return null;
  const theta = Math.atan2(-az * nx + ax * nz, ax * nx + az * nz);
  const orientation = Math.sign(-nz * lateral.x + nx * lateral.z);
  const radius = segment.width / 2, laneRadius = type.carriageway / 2;
  // A wide forecourt narrows to fit the end of a two-lane road.
  const scale = Math.min(1, (laneRadius - LIP) * 0.90 / halfWidth);
  const pts = node.junction.corners[0].pts;
  function edgeAt(offset, inset = 0) {
    const r = radius - inset;
    const angle = theta + Math.asin(orientation * offset * scale / r);
    const seam = Math.PI / 2;
    if (Math.abs(angle) > seam) {
      // An oblique entrance can straddle the seam between the cap and the straight kerb.
      const seamOffset = r * Math.sin(Math.sign(angle) * seam - theta);
      const d = (orientation * offset * scale - seamOffset) / Math.sin(theta);
      const side = Math.sign(angle) * sign;
      const edge = sideEdge(roads, segment, t * segment.length - sign * d, side, inset);
      if (inset > radius - laneRadius) edge.y = roads.surfaceHeight?.(edge.x, edge.z) ?? edge.y;
      return edge;
    }
    const u = (angle / Math.PI + 0.5) * (pts.length - 1);
    const i = Math.min(Math.floor(u), pts.length - 2), f = u - i;
    const a = pts[i], b = pts[i + 1];
    const rx = THREE.MathUtils.lerp(a.nx, b.nx, f), rz = THREE.MathUtils.lerp(a.nz, b.nz, f);
    // The cap's asphalt is a triangle fan from node.y to the sampled rim.
    const rimY = THREE.MathUtils.lerp(a.y, b.y, f);
    const y = inset > radius - laneRadius
      ? THREE.MathUtils.lerp(node.y, rimY, r / laneRadius)
      : rimY + (type.definition?.hasCurb ? 0.20 : 0);
    return { x: node.x + rx * r, z: node.z + rz * r, y, nx: rx, nz: rz };
  }
  return { edgeAt, side: 0, s: t * segment.length };
}

function sideEdge(roads, segment, s, side, inset = 0) {
  const edge = roads.sampleEdge(segment.id, s / segment.length, side);
  if (!edge || !inset) return edge;
  edge.x -= edge.nx * inset;
  edge.z -= edge.nz * inset;
  return edge;
}

function sideMouth(roads, hit, tip, forward, lateral, halfWidth, type) {
  const { segment, tangent } = hit;
  const side = Math.sign((tip.z - hit.point.z) * tangent.x - (tip.x - hit.point.x) * tangent.z) || 1;
  const orientation = Math.sign(lateral.x * tangent.x + lateral.z * tangent.z) || 1;
  // A side or rear gate must face this kerb to open onto it.
  if ((forward.z * tangent.x - forward.x * tangent.z) * side > -0.25) return null;
  const opening = drivewayOpening(segment, side, hit.t * segment.length, halfWidth, type?.definition?.lamps);
  if (!opening) return null;
  const scale = opening.half / halfWidth;
  const edgeAt = (offset, inset) => sideEdge(roads, segment, opening.s + orientation * offset * scale, side, inset);
  return { edgeAt, side, s: opening.s };
}

function roadMouth(roads, tip, forward, lateral, width) {
  if (!roads?.sampleEdge || !roads.nearest) return null;
  const halfWidth = width / 2 + 0.4;
  const rejected = new Set();
  // On a corner the nearest street may be behind the gate. Try the next eligible street.
  while (true) {
    const hit = roads.nearest(tip.x, tip.z, 60, seg => carriesUtilities(seg) && !rejected.has(seg.id));
    if (!hit || rejected.has(hit.segment.id)) return null;
    const segment = hit.segment;
    rejected.add(segment.id);
    if (!carriesUtilities(segment)) continue;
    const type = roads.types?.[segment.type];
    const node = deadEndAt(roads, hit);
    const mouth = node && type
      ? capMouth(roads, hit, node, tip, forward, lateral, halfWidth, type)
      : sideMouth(roads, hit, tip, forward, lateral, halfWidth, type);
    const edge = mouth?.edgeAt(0);
    if (!edge) continue;
    const delta = new THREE.Vector3(edge.x - tip.x, 0, edge.z - tip.z);
    const distance = delta.length();
    if (delta.dot(forward) < 0.25 * distance || distance < 0.01 || distance > 45) continue;
    const sidewalkWidth = type?.carriageway != null ? (segment.width - type.carriageway) / 2 : 2.2;
    return {
      ...mouth, distance, sidewalkWidth, hasSidewalk: type?.sidewalk !== 0,
      frontage: { segmentId: segment.id, side: mouth.side, s: mouth.s, halfWidth, edgeX: edge.x, edgeZ: edge.z },
    };
  }
}

export function utilityFrontage(roads, def, x, z, yaw = 0) {
  const gate = utilityEntrance(def);
  const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const lateral = new THREE.Vector3(-forward.z, 0, forward.x);
  const tip = new THREE.Vector3(x, 0, z).addScaledVector(forward, gate.z).addScaledVector(lateral, -gate.x);
  return roadMouth(roads, tip, forward, lateral, gate.w)?.frontage ?? null;
}

// A band samples the same cross sections as the pavement. This keeps the paint and kerbs
// attached as the driveway bends over the shoulder or twists to match a graded street.
function band(columnAt, left, right, rows, lift, tile) {
  const positions = [], uvs = [], indices = [];
  const steps = Math.ceil((right - left) / SAMPLE_SPACING);
  for (let i = 0; i <= steps; i++) {
    const offset = THREE.MathUtils.lerp(left, right, i / steps);
    const points = columnAt(offset);
    let length = 0;
    for (let j = 0; j < rows; j++) {
      const p = points[j];
      if (j) length += p.distanceTo(points[j - 1]);
      positions.push(p.x, p.y + lift, p.z);
      uvs.push(offset / tile, length / tile);
      if (i < steps && j < rows - 1) {
        const a = i * rows + j, b = a + rows;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Find the lowest continuous grade that clears the terrain across the full driveway.
// A shared lift keeps the wheel tracks and painted edges from rippling independently.
function drivewayGrade(columnAt, width, rows, ground) {
  const lift = new Float64Array(rows);
  const half = width / 2, steps = Math.ceil(width / SAMPLE_SPACING);
  const offsets = [-half - 0.32, half + 0.32]; // include the outside of both kerbs
  for (let i = 0; i <= steps; i++) offsets.push(THREE.MathUtils.lerp(-half, half, i / steps));
  const last = rows - 1;
  for (const offset of offsets) {
    const points = columnAt(offset);
    for (let j = 0; j < last; j++) {
      const a = points[j], b = points[j + 1];
      const y = THREE.MathUtils.lerp(points[0].y, points[last].y, j / last);
      const mid = ground((a.x + b.x) / 2, (a.z + b.z) / 2) + GROUND_CLEARANCE;
      const gradeMid = THREE.MathUtils.lerp(points[0].y, points[last].y, (j + 0.5) / last);
      const bump = mid - gradeMid;
      if (j > 0) lift[j] = Math.max(lift[j], a.y - y, bump);
      if (j + 1 < last) lift[j + 1] = Math.max(lift[j + 1], bump);
    }
  }
  // The upper hull of the sampled profile bridges dips without adding height at either end.
  const crests = [];
  for (let j = 0; j <= last; j++) {
    while (crests.length >= 2) {
      const a = crests.at(-2), b = crests.at(-1);
      if ((lift[b] - lift[a]) * (j - b) > (lift[j] - lift[b]) * (b - a)) break;
      crests.pop();
    }
    crests.push(j);
  }
  for (let i = 1; i < crests.length; i++) {
    const a = crests[i - 1], b = crests[i];
    for (let j = a + 1; j < b; j++) lift[j] = THREE.MathUtils.lerp(lift[a], lift[b], (j - a) / (b - a));
  }
  return offset => {
    const points = columnAt(offset);
    for (let j = 1; j < last; j++) {
      points[j].y = THREE.MathUtils.lerp(points[0].y, points[last].y, j / last) + lift[j];
    }
    return points;
  };
}

export function buildDriveway(push, world, access, matrix) {
  const { w, apronLength = 0 } = access;
  const roads = world.roads?.api;
  const tip = new THREE.Vector3(access.x, 0, access.z).applyMatrix4(matrix);
  const forward = new THREE.Vector3(access.dx, 0, access.dz).transformDirection(matrix);
  const lateral = new THREE.Vector3(-forward.z, 0, forward.x);
  const mouth = roadMouth(roads, tip, forward, lateral, w);
  if (!mouth && !apronLength) return;

  const apronSteps = Math.ceil(apronLength / SAMPLE_SPACING);
  const shoulderSteps = mouth ? Math.ceil(mouth.distance / SAMPLE_SPACING) : 0;
  const landRows = apronSteps + shoulderSteps + 1;
  const columns = new Map();
  const roadEdge = mouth?.edgeAt(0);
  const ground = world.terrain.api?.pavementBase ?? world.terrain.getHeight;
  const aboveGround = p => Math.max(p.y, ground(p.x, p.z) + GROUND_CLEARANCE);

  function columnAt(offset) {
    if (columns.has(offset)) return columns.get(offset);
    const points = [];
    const end = tip.clone().addScaledVector(lateral, offset);
    end.y += 0.15; // clear the gravel yard and its perimeter kerb
    for (let i = 0; i <= apronSteps; i++) {
      const p = end.clone().addScaledVector(forward, apronSteps ? apronLength * (i / apronSteps - 1) : 0);
      p.y = aboveGround(p);
      points.push(p);
    }
    if (mouth) {
      const edge = mouth.edgeAt(offset);
      const outer = new THREE.Vector3(edge.x, edge.y + ROAD_CLEARANCE, edge.z);
      const start = points[points.length - 1];
      // Leave the building squarely and arrive perpendicular to the kerb, even when
      // the opening has to move sideways to clear a street light.
      const span = outer.clone().sub(start);
      const bend = Math.max(0, Math.min(span.dot(forward), -span.x * roadEdge.nx - span.z * roadEdge.nz)) / 3;
      const c1 = start.clone().addScaledVector(forward, bend);
      const c2 = outer.clone().addScaledVector(new THREE.Vector3(roadEdge.nx, 0, roadEdge.nz), bend);
      const curve = new THREE.CubicBezierCurve3(start, c1, c2, outer);
      for (let i = 1; i <= shoulderSteps; i++) {
        const p = curve.getPoint(i / shoulderSteps);
        // The road's embankment can sit above bare terrain beside a raised sidewalk.
        const toEdge = Math.hypot(p.x - edge.x, p.z - edge.z);
        p.y = Math.max(aboveGround(p), outer.y - toEdge / 3);
        points.push(p);
      }
      // Cross on top of the existing sidewalk. Start the descent at the kerb face, then
      // meet the actual driving surface before the street's edge stripe.
      const atKerb = mouth.edgeAt(offset, mouth.sidewalkWidth);
      const kerb = new THREE.Vector3(atKerb.x, atKerb.y + ROAD_CLEARANCE, atKerb.z);
      if (!mouth.hasSidewalk) kerb.y += 0.10; // raised edging on unpaved shoulders and paths
      points.push(kerb);
      const atLip = mouth.edgeAt(offset, mouth.sidewalkWidth + LIP);
      const lipY = mouth.side === 0 ? atLip.y : (roads.surfaceHeight?.(atLip.x, atLip.z) ?? edge.y);
      const lip = new THREE.Vector3(atLip.x, lipY + ROAD_CLEARANCE, atLip.z);
      points.push(lip);
    }
    columns.set(offset, points);
    return points;
  }

  const half = w / 2;
  const surface = mouth ? drivewayGrade(columnAt, w, landRows, ground) : columnAt;
  const pavement = band(surface, -half, half, landRows + (mouth ? 2 : 0), 0, 5);
  push('asphalt', pavement);
  if (!mouth) return;
  for (const side of [-1, 1]) {
    const border = side * half, track = side * Math.min(1.7, w * 0.22);
    const kerb = border + side * 0.32, stripe = border - side * 0.43;
    push('kerb', band(surface, Math.min(border, kerb), Math.max(border, kerb), landRows, 0.055, 2));
    push('paint_white', band(surface, stripe - 0.15, stripe + 0.15, landRows, 0.045, 1));
    push('streak', band(surface, track - 0.45, track + 0.45, landRows, 0.015, 3));
  }
  pavement.computeBoundingBox();
  const { min, max } = pavement.boundingBox;
  world.terrain.api?.clearVegetationRect?.(min.x - 1.5, min.z - 1.5, max.x + 1.5, max.z + 1.5);
  const gate = columnAt(0)[0];
  return { ...mouth.frontage, gateX: gate.x, gateZ: gate.z };
}
