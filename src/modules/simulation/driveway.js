import * as THREE from 'three';
import { carriesUtilities, utilityEntrance } from '../../shared/serviceSite.js';
import { roadLampStations } from '../../shared/roadLamps.js';

const SAMPLE_SPACING = 0.5; // resolve grade changes at the edge of a flattened lot
const GROUND_CLEARANCE = 0.12;
const ROAD_CLEARANCE = 0.055;
const LIP = 0.30; // overlap the asphalt, stopping short of the road's painted edge line

function roadMouth(roads, tip, forward, lateral, width, accepts) {
  if (!roads?.sampleEdge || !roads.nearest) return null;
  const probe = tip.clone().addScaledVector(forward, 10);
  const hit = roads.nearest(probe.x, probe.z, 45, accepts) || roads.nearest(tip.x, tip.z, 45, accepts);
  if (!hit || (accepts && !accepts(hit.segment))) return null;
  const { segment, tangent } = hit;
  const side = Math.sign((tip.z - hit.point.z) * tangent.x - (tip.x - hit.point.x) * tangent.z) || 1;
  const orientation = Math.sign(lateral.x * tangent.x + lateral.z * tangent.z) || 1;
  // Keep the whole mouth on the segment even when the gate faces the end of a street.
  const type = roads.types?.[segment.type];
  const halfWidth = width / 2 + 0.4;
  const lo = Math.min((segment.trimA || 0) + halfWidth, segment.length / 2);
  const hi = Math.max(segment.length - (segment.trimB || 0) - halfWidth, segment.length / 2);
  let s = THREE.MathUtils.clamp(hit.t * segment.length, lo, hi);
  // Street lights belong to the road. Bend the approach just enough to pass beside a pole.
  const clearance = halfWidth + 0.5;
  for (const pole of roadLampStations(segment, type?.definition?.lamps)) {
    if (pole.side !== side || Math.abs(s - pole.s) >= clearance) continue;
    const left = pole.s - clearance, right = pole.s + clearance;
    if (left >= lo && (s < pole.s || right > hi)) s = left;
    else if (right <= hi) s = right;
  }
  const edgeAt = offset => roads.sampleEdge(segment.id, (s + orientation * offset) / segment.length, side);
  const edge = edgeAt(0);
  if (!edge) return null;
  const delta = new THREE.Vector3(edge.x - tip.x, 0, edge.z - tip.z);
  if (delta.dot(forward) <= 0 || delta.length() > 45) return null;
  const sidewalkWidth = type?.carriageway != null ? (segment.width - type.carriageway) / 2 : 2.2;
  return {
    edgeAt, distance: delta.length(), sidewalkWidth, hasSidewalk: type?.sidewalk !== 0,
    frontage: { segmentId: segment.id, side, s, halfWidth, edgeX: edge.x, edgeZ: edge.z },
  };
}

export function utilityFrontage(roads, def, x, z, yaw = 0) {
  const gate = utilityEntrance(def);
  const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const lateral = new THREE.Vector3(-forward.z, 0, forward.x);
  const tip = new THREE.Vector3(x, 0, z).addScaledVector(forward, gate.z).addScaledVector(lateral, -gate.x);
  return roadMouth(roads, tip, forward, lateral, gate.w, carriesUtilities)?.frontage ?? null;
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

export function buildDriveway(push, world, access, matrix) {
  const { w, apronLength = 0 } = access;
  const roads = world.roads?.api;
  const tip = new THREE.Vector3(access.x, 0, access.z).applyMatrix4(matrix);
  const forward = new THREE.Vector3(access.dx, 0, access.dz).transformDirection(matrix);
  const lateral = new THREE.Vector3(-forward.z, 0, forward.x);
  const mouth = roadMouth(roads, tip, forward, lateral, w, access.utility ? carriesUtilities : undefined);
  if (!mouth && !apronLength) return;

  const apronSteps = Math.ceil(apronLength / SAMPLE_SPACING);
  const shoulderSteps = mouth ? Math.ceil(mouth.distance / SAMPLE_SPACING) : 0;
  const landRows = apronSteps + shoulderSteps + 1;
  const columns = new Map();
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
      for (let i = 1; i <= shoulderSteps; i++) {
        const p = start.clone().lerp(outer, i / shoulderSteps);
        // The road's embankment can sit above bare terrain beside a raised sidewalk.
        const toEdge = Math.hypot(p.x - edge.x, p.z - edge.z);
        p.y = Math.max(aboveGround(p), outer.y - toEdge / 3);
        points.push(p);
      }
      // Cross on top of the existing sidewalk. Start the descent at the kerb face, then
      // meet the actual driving surface before the street's edge stripe.
      const inward = new THREE.Vector3(-edge.nx, 0, -edge.nz);
      const kerb = outer.clone().addScaledVector(inward, mouth.sidewalkWidth);
      if (!mouth.hasSidewalk) kerb.y += 0.10; // raised edging on unpaved shoulders and paths
      points.push(kerb);
      const lip = kerb.clone().addScaledVector(inward, LIP);
      lip.y = (roads.surfaceHeight?.(lip.x, lip.z) ?? edge.y) + ROAD_CLEARANCE;
      points.push(lip);
    }
    columns.set(offset, points);
    return points;
  }

  const half = w / 2;
  const pavement = band(columnAt, -half, half, landRows + (mouth ? 2 : 0), 0, 5);
  push('asphalt', pavement);
  if (!mouth) return;
  for (const side of [-1, 1]) {
    const border = side * half, track = side * Math.min(1.7, w * 0.22);
    const kerb = border + side * 0.32, stripe = border - side * 0.43;
    push('kerb', band(columnAt, Math.min(border, kerb), Math.max(border, kerb), landRows, 0.055, 2));
    push('paint_white', band(columnAt, stripe - 0.15, stripe + 0.15, landRows, 0.045, 1));
    push('streak', band(columnAt, track - 0.45, track + 0.45, landRows, 0.015, 3));
  }
  pavement.computeBoundingBox();
  const { min, max } = pavement.boundingBox;
  world.terrain.api?.clearVegetationRect?.(min.x - 1.5, min.z - 1.5, max.x + 1.5, max.z + 1.5);
  const gate = columnAt(0)[0];
  return { ...mouth.frontage, gateX: gate.x, gateZ: gate.z };
}
