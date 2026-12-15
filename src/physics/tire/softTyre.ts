import * as RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import tyreSource from '../../../public/models/Tyresim.obj?raw';
import type { VehicleConfig } from '../VehicleConfig';
import type { IWheelCorner } from '../suspension/WheelCorner';
import { wheelCollisionGroups } from '../../utils/Constants';

/** Hub-local cage scaled to the tyre. Rest positions are never written after build. */
export interface TyreCage {
  count: number;
  rest: Float32Array;
  pinned: Uint8Array;
  edges: Uint32Array;
  restLen: Float32Array;
  indices: Uint32Array;
  radius: number;
}

interface RawCage {
  local: Float32Array;
  edges: Uint32Array;
  indices: Uint32Array;
  radial: number;
  width: number;
}

export interface SoftContact {
  inContact: boolean;
  normalForce: number;
  point: { x: number; y: number; z: number };
  normal: { x: number; y: number; z: number };
}

const _q = new THREE.Quaternion();
const _qInv = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _down = new THREE.Vector3();
let _ray: RAPIER.Ray | null = null;

function groundRay(): RAPIER.Ray {
  if (!_ray) _ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  return _ray;
}

const positions = new WeakMap<RAPIER.RigidBody, Float32Array>();
const cageCache = new Map<string, TyreCage>();
let rawCage: RawCage | null = null;

function parseCage(source: string): RawCage {
  const verts: number[] = [];
  const faceVerts: number[][] = [];
  for (const line of source.split(/\r?\n/)) {
    if (line.startsWith('v ')) {
      const p = line.trim().split(/\s+/);
      verts.push(Number(p[1]), Number(p[2]), Number(p[3]));
    } else if (line.startsWith('f ')) {
      const idx = line
        .trim()
        .split(/\s+/)
        .slice(1)
        .map((tok) => Number.parseInt(tok, 10) - 1);
      if (idx.length >= 3) faceVerts.push(idx);
    }
  }
  const count = verts.length / 3;
  if (count < 4) throw new Error('Tyresim.obj has no cage vertices');

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const x = verts[i * 3];
    const y = verts[i * 3 + 1];
    const z = verts[i * 3 + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const local = new Float32Array(count * 3);
  let radial = 0;
  for (let i = 0; i < count; i++) {
    const x = verts[i * 3] - cx;
    const y = verts[i * 3 + 1] - cy;
    const z = verts[i * 3 + 2] - cz;
    local[i * 3] = x;
    local[i * 3 + 1] = y;
    local[i * 3 + 2] = z;
    const r = Math.hypot(y, z);
    if (r > radial) radial = r;
  }

  const edgeKeys = new Set<number>();
  const edgeList: number[] = [];
  const addEdge = (a: number, b: number) => {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const key = lo * 1024 + hi;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edgeList.push(lo, hi);
  };
  const indexList: number[] = [];
  for (const face of faceVerts) {
    for (let k = 1; k < face.length - 1; k++) {
      indexList.push(face[0], face[k], face[k + 1]);
    }
    for (let k = 0; k < face.length; k++) {
      addEdge(face[k], face[(k + 1) % face.length]);
    }
  }

  return {
    local,
    edges: Uint32Array.from(edgeList),
    indices: Uint32Array.from(indexList),
    radial: Math.max(radial, 1e-4),
    width: Math.max(maxX - minX, 1e-4),
  };
}

export function tyreCage(tire: {
  radius: number;
  width: number;
  beadFraction: number;
}): TyreCage {
  const radius = Math.max(0.05, tire.radius);
  const width = Math.max(0.02, tire.width);
  const bead = Math.max(0.05, Math.min(0.98, tire.beadFraction));
  const key = `${radius.toFixed(4)}|${width.toFixed(4)}|${bead.toFixed(3)}`;
  const cached = cageCache.get(key);
  if (cached) return cached;
  if (!rawCage) rawCage = parseCage(tyreSource);

  const count = rawCage.local.length / 3;
  const scaleX = width / rawCage.width;
  const scaleR = radius / rawCage.radial;
  const rest = new Float32Array(count * 3);
  const pinned = new Uint8Array(count);
  const beadR = bead * radius;
  for (let i = 0; i < count; i++) {
    const x = rawCage.local[i * 3] * scaleX;
    const y = rawCage.local[i * 3 + 1] * scaleR;
    const z = rawCage.local[i * 3 + 2] * scaleR;
    rest[i * 3] = x;
    rest[i * 3 + 1] = y;
    rest[i * 3 + 2] = z;
    if (Math.hypot(y, z) <= beadR) pinned[i] = 1;
  }
  const restLen = new Float32Array(rawCage.edges.length / 2);
  for (let e = 0; e < restLen.length; e++) {
    const a = rawCage.edges[e * 2] * 3;
    const b = rawCage.edges[e * 2 + 1] * 3;
    restLen[e] = Math.hypot(rest[b] - rest[a], rest[b + 1] - rest[a + 1], rest[b + 2] - rest[a + 2]);
  }
  const cage: TyreCage = {
    count,
    rest,
    pinned,
    edges: rawCage.edges,
    restLen,
    indices: rawCage.indices,
    radius,
  };
  cageCache.set(key, cage);
  return cage;
}

function solveEdges(pos: Float32Array, cage: TyreCage): void {
  const { edges, restLen, pinned } = cage;
  for (let iter = 0; iter < 6; iter++) {
    for (let e = 0; e < restLen.length; e++) {
      const ia = edges[e * 2];
      const ib = edges[e * 2 + 1];
      const a = ia * 3;
      const b = ib * 3;
      const dx = pos[b] - pos[a];
      const dy = pos[b + 1] - pos[a + 1];
      const dz = pos[b + 2] - pos[a + 2];
      const len = Math.hypot(dx, dy, dz);
      const wa = pinned[ia] ? 0 : 1;
      const wb = pinned[ib] ? 0 : 1;
      const w = wa + wb;
      if (len < 1e-8 || w === 0) continue;
      const scale = (len - restLen[e]) / (len * w);
      const cx = dx * scale;
      const cy = dy * scale;
      const cz = dz * scale;
      pos[a] += cx * wa;
      pos[a + 1] += cy * wa;
      pos[a + 2] += cz * wa;
      pos[b] -= cx * wb;
      pos[b + 1] -= cy * wb;
      pos[b + 2] -= cz * wb;
    }
  }
}

function projectAbovePlane(
  pos: Float32Array,
  cage: TyreCage,
  hx: number,
  hy: number,
  hz: number,
  px: number,
  py: number,
  pz: number,
  nx: number,
  ny: number,
  nz: number,
): void {
  for (let i = 0; i < cage.count; i++) {
    if (cage.pinned[i]) continue;
    const o = i * 3;
    _v.set(pos[o], pos[o + 1], pos[o + 2]).applyQuaternion(_q);
    const wx = hx + _v.x;
    const wy = hy + _v.y;
    const wz = hz + _v.z;
    const delta = (px - wx) * nx + (py - wy) * ny + (pz - wz) * nz;
    if (delta <= 0.0002) continue;
    _v.set(nx * delta, ny * delta, nz * delta).applyQuaternion(_qInv);
    pos[o] += _v.x;
    pos[o + 1] += _v.y;
    pos[o + 2] += _v.z;
  }
}

export function softTyreLocalPositions(hub: RAPIER.RigidBody): Float32Array | undefined {
  return positions.get(hub);
}

/** Hub-local cage positions for the renderer. Shared by the pose solver and the full soft body. */
export function storeSoftTyreLocalPositions(hub: RAPIER.RigidBody, local: Float32Array): void {
  let buf = positions.get(hub);
  if (!buf || buf.length !== local.length) {
    buf = local.slice();
    positions.set(hub, buf);
    return;
  }
  buf.set(local);
}

/**
 * Quasi-static cage. The deepest rest vertex below the ground sets the carcass
 * spring (vertical stiffness / damping). Distance constraints bulge the sidewall.
 */
export function stepSoftTyre(
  corner: IWheelCorner,
  world: RAPIER.World,
  config: VehicleConfig,
  dt: number,
): SoftContact {
  void dt;
  const hub = corner.hub;
  const cage = tyreCage(config.tire);
  let pos = positions.get(hub);
  if (!pos || pos.length !== cage.rest.length) {
    pos = cage.rest.slice();
    positions.set(hub, pos);
  }

  const frame = corner.wheelFrame();
  const fr = frame.rotation();
  _q.set(fr.x, fr.y, fr.z, fr.w).normalize();
  _down.set(0, -1, 0).applyQuaternion(_q);

  const ht = hub.translation();
  const hx = ht.x;
  const hy = ht.y;
  const hz = ht.z;
  const hr = hub.rotation();
  _q.set(hr.x, hr.y, hr.z, hr.w).normalize();
  _qInv.copy(_q).invert();

  const radius = cage.radius;
  const miss: SoftContact = {
    inContact: false,
    normalForce: 0,
    point: {
      x: hx + _down.x * radius,
      y: hy + _down.y * radius,
      z: hz + _down.z * radius,
    },
    normal: { x: -_down.x, y: -_down.y, z: -_down.z },
  };

  const _ray = groundRay();
  _ray.origin.x = hx;
  _ray.origin.y = hy;
  _ray.origin.z = hz;
  _ray.dir.x = _down.x;
  _ray.dir.y = _down.y;
  _ray.dir.z = _down.z;
  const hit = world.castRayAndGetNormal(
    _ray,
    radius + 0.6,
    true,
    RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
    wheelCollisionGroups,
    undefined,
    hub,
  );
  if (!hit) {
    pos.set(cage.rest);
    return miss;
  }

  let nx = hit.normal.x;
  let ny = hit.normal.y;
  let nz = hit.normal.z;
  const toi = hit.timeOfImpact;
  if (nx * _down.x + ny * _down.y + nz * _down.z > 0) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  const nLen = Math.hypot(nx, ny, nz) || 1;
  nx /= nLen;
  ny /= nLen;
  nz /= nLen;
  const px = hx + _down.x * toi;
  const py = hy + _down.y * toi;
  const pz = hz + _down.z * toi;

  let sink = 0;
  let wxSum = 0;
  let wySum = 0;
  let wzSum = 0;
  let wSum = 0;
  const visualCap = radius * 0.45;

  pos.set(cage.rest);
  for (let i = 0; i < cage.count; i++) {
    if (cage.pinned[i]) continue;
    const o = i * 3;
    _v.set(cage.rest[o], cage.rest[o + 1], cage.rest[o + 2]).applyQuaternion(_q);
    const facing = _v.x * _down.x + _v.y * _down.y + _v.z * _down.z;
    if (facing < radius * 0.15) continue;
    const wx = hx + _v.x;
    const wy = hy + _v.y;
    const wz = hz + _v.z;
    const delta = (px - wx) * nx + (py - wy) * ny + (pz - wz) * nz;
    if (delta <= 0.0002) continue;
    if (delta > sink) sink = delta;
    const lift = Math.min(delta, visualCap);
    wxSum += (wx + nx * lift) * delta;
    wySum += (wy + ny * lift) * delta;
    wzSum += (wz + nz * lift) * delta;
    wSum += delta;
    _v.set(nx * lift, ny * lift, nz * lift).applyQuaternion(_qInv);
    pos[o] += _v.x;
    pos[o + 1] += _v.y;
    pos[o + 2] += _v.z;
  }

  if (sink <= 0.0002) {
    pos.set(cage.rest);
    return {
      inContact: false,
      normalForce: 0,
      point: { x: px, y: py, z: pz },
      normal: { x: nx, y: ny, z: nz },
    };
  }

  solveEdges(pos, cage);
  projectAbovePlane(pos, cage, hx, hy, hz, px, py, pz, nx, ny, nz);

  const lv = hub.linvel();
  const vn = lv.x * nx + lv.y * ny + lv.z * nz;
  const forceDelta = Math.min(sink, 0.2);
  const normalForce = Math.max(
    0,
    config.tire.verticalStiffness * forceDelta - config.tire.verticalDamping * vn,
  );
  const point = {
    x: wxSum / wSum,
    y: wySum / wSum,
    z: wzSum / wSum,
  };
  if (normalForce > 0) {
    hub.addForceAtPoint(
      { x: nx * normalForce, y: ny * normalForce, z: nz * normalForce },
      point,
      true,
    );
  }

  return {
    inContact: true,
    normalForce,
    point,
    normal: { x: nx, y: ny, z: nz },
  };
}
