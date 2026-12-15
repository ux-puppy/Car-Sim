import * as RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { VehicleConfig } from '../VehicleConfig';
import type { IWheelCorner } from '../suspension/WheelCorner';
import { GRAVITY, wheelCollisionGroups } from '../../utils/Constants';
import {
  storeSoftTyreLocalPositions,
  type SoftContact,
  type TyreCage,
} from './softTyre';

/**
 * Pressure tyre as a closed cylinder. The two end rings stay pinned to the
 * hub, so the rim does not deform. Beams hold the cylinder's shape. Air
 * pressure on the faces, rising as the enclosed volume drops, is what
 * carries the car. The rest mesh is the inflated shape: a pretension
 * cancels the pressure there, so the cylinder does not balloon until it squashes.
 */
const CYLINDER_SEGMENTS = 16;
const CYLINDER_RINGS = 5;
const cylinderCache = new Map<string, TyreCage>();

/** Closed cylinder, axle along local X. End rings and cap centers are pinned. */
export function cylinderTyreCage(tire: { radius: number; width: number }): TyreCage {
  const radius = Math.max(0.05, tire.radius);
  const width = Math.max(0.02, tire.width);
  const key = `${radius.toFixed(4)}|${width.toFixed(4)}`;
  const cached = cylinderCache.get(key);
  if (cached) return cached;

  const seg = CYLINDER_SEGMENTS;
  const rings = CYLINDER_RINGS;
  const count = rings * seg + 2;
  const rest = new Float32Array(count * 3);
  const pinned = new Uint8Array(count);
  const half = width * 0.5;
  for (let r = 0; r < rings; r++) {
    const x = -half + (width * r) / (rings - 1);
    const end = r === 0 || r === rings - 1;
    for (let s = 0; s < seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      const i = r * seg + s;
      rest[i * 3] = x;
      rest[i * 3 + 1] = Math.cos(a) * radius;
      rest[i * 3 + 2] = Math.sin(a) * radius;
      if (end) pinned[i] = 1;
    }
  }
  const posCenter = rings * seg;
  const negCenter = posCenter + 1;
  rest[posCenter * 3] = half;
  rest[negCenter * 3] = -half;
  pinned[posCenter] = 1;
  pinned[negCenter] = 1;

  const edgeKeys = new Set<number>();
  const edgeList: number[] = [];
  const addEdge = (a: number, b: number) => {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const id = lo * 256 + hi;
    if (edgeKeys.has(id)) return;
    edgeKeys.add(id);
    edgeList.push(lo, hi);
  };
  const indexList: number[] = [];
  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < seg; s++) {
      const s1 = (s + 1) % seg;
      const a = r * seg + s;
      const b = r * seg + s1;
      const c = (r + 1) * seg + s;
      const d = (r + 1) * seg + s1;
      indexList.push(a, b, c, b, d, c);
      addEdge(a, b);
      addEdge(a, c);
      addEdge(b, d);
      addEdge(b, c);
    }
  }
  const last = (rings - 1) * seg;
  for (let s = 0; s < seg; s++) {
    const s1 = (s + 1) % seg;
    indexList.push(posCenter, last + s, last + s1);
    indexList.push(negCenter, s1, s);
    addEdge(posCenter, last + s);
    addEdge(negCenter, s);
  }

  const edges = Uint32Array.from(edgeList);
  const restLen = new Float32Array(edges.length / 2);
  for (let e = 0; e < restLen.length; e++) {
    const a = edges[e * 2] * 3;
    const b = edges[e * 2 + 1] * 3;
    restLen[e] = Math.hypot(rest[b] - rest[a], rest[b + 1] - rest[a + 1], rest[b + 2] - rest[a + 2]);
  }
  const cage: TyreCage = {
    count,
    rest,
    pinned,
    edges,
    restLen,
    indices: Uint32Array.from(indexList),
    radius,
  };
  cylinderCache.set(key, cage);
  return cage;
}

const TYRE_MASS = 11;
const BEAM_ITERS = 4;
/** Strain past this is pulled back so a pressure spike cannot invert the carcass. */
const STRAIN_LIMIT = 0.08;

let _lambda = new Float32Array(0);
let _prev = new Float32Array(0);

interface Basis {
  sign: Int8Array;
  restVolume: number;
  restShare: Float32Array;
}

interface DynState {
  cage: TyreCage;
  pos: Float32Array;
  vel: Float32Array;
  local: Float32Array;
  force: Float32Array;
  impulse: Float32Array;
  pretension: Float32Array;
  hx: number;
  hy: number;
  hz: number;
}

const states = new WeakMap<RAPIER.RigidBody, DynState>();
const bases = new WeakMap<TyreCage, Basis>();

const _q = new THREE.Quaternion();
const _qInv = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _down = new THREE.Vector3();
const _n = { x: 0, y: 0, z: 0 };
const _pv = { x: 0, y: 0, z: 0 };
let _ray: RAPIER.Ray | null = null;

function groundRay(): RAPIER.Ray {
  if (!_ray) _ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  return _ray;
}

function pointVelocity(
  px: number,
  py: number,
  pz: number,
  hx: number,
  hy: number,
  hz: number,
  lvx: number,
  lvy: number,
  lvz: number,
  avx: number,
  avy: number,
  avz: number,
): void {
  const rx = px - hx;
  const ry = py - hy;
  const rz = pz - hz;
  _pv.x = lvx + (avy * rz - avz * ry);
  _pv.y = lvy + (avz * rx - avx * rz);
  _pv.z = lvz + (avx * ry - avy * rx);
}

function placeRest(cage: TyreCage, index: number, hx: number, hy: number, hz: number): void {
  const o = index * 3;
  _v.set(cage.rest[o], cage.rest[o + 1], cage.rest[o + 2]).applyQuaternion(_q);
  _v.x += hx;
  _v.y += hy;
  _v.z += hz;
}

function triAxes(pos: Float32Array, ia: number, ib: number, ic: number, s: number): void {
  const a = ia * 3;
  const b = ib * 3;
  const c = ic * 3;
  const abx = pos[b] - pos[a];
  const aby = pos[b + 1] - pos[a + 1];
  const abz = pos[b + 2] - pos[a + 2];
  const acx = pos[c] - pos[a];
  const acy = pos[c + 1] - pos[a + 1];
  const acz = pos[c + 2] - pos[a + 2];
  _n.x = s * (aby * acz - abz * acy);
  _n.y = s * (abz * acx - abx * acz);
  _n.z = s * (abx * acy - aby * acx);
}

function basisFor(cage: TyreCage): Basis {
  const cached = bases.get(cage);
  if (cached) return cached;
  const triCount = cage.indices.length / 3;
  const sign = new Int8Array(triCount);
  const restShare = new Float32Array(cage.count * 3);
  let rmin = Infinity;
  let rmax = 0;
  for (let i = 0; i < cage.count; i++) {
    const r = Math.hypot(cage.rest[i * 3 + 1], cage.rest[i * 3 + 2]);
    if (r < rmin) rmin = r;
    if (r > rmax) rmax = r;
  }
  const tube = (rmin + rmax) * 0.5;
  const solid = rmin < rmax * 0.35;
  let restVolume = 0;
  const { indices, rest } = cage;
  for (let t = 0; t < triCount; t++) {
    const ia = indices[t * 3];
    const ib = indices[t * 3 + 1];
    const ic = indices[t * 3 + 2];
    triAxes(rest, ia, ib, ic, 1);
    const a = ia * 3;
    const b = ib * 3;
    const c = ic * 3;
    const mx = (rest[a] + rest[b] + rest[c]) / 3;
    const my = (rest[a + 1] + rest[b + 1] + rest[c + 1]) / 3;
    const mz = (rest[a + 2] + rest[b + 2] + rest[c + 2]) / 3;
    let ox = mx;
    let oy = my;
    let oz = mz;
    if (!solid) {
      const rad = Math.hypot(my, mz) || 1;
      oy = my - (tube * my) / rad;
      oz = mz - (tube * mz) / rad;
    }
    const s: 1 | -1 = _n.x * ox + _n.y * oy + _n.z * oz < 0 ? -1 : 1;
    sign[t] = s;
    if (s < 0) {
      _n.x = -_n.x;
      _n.y = -_n.y;
      _n.z = -_n.z;
    }
    restVolume += (rest[a] * _n.x + rest[a + 1] * _n.y + rest[a + 2] * _n.z) / 6;
    const sx = _n.x / 6;
    const sy = _n.y / 6;
    const sz = _n.z / 6;
    restShare[a] += sx;
    restShare[a + 1] += sy;
    restShare[a + 2] += sz;
    restShare[b] += sx;
    restShare[b + 1] += sy;
    restShare[b + 2] += sz;
    restShare[c] += sx;
    restShare[c + 1] += sy;
    restShare[c + 2] += sz;
  }
  const basis: Basis = { sign, restVolume, restShare };
  bases.set(cage, basis);
  return basis;
}

function createState(
  hub: RAPIER.RigidBody,
  cage: TyreCage,
  hx: number,
  hy: number,
  hz: number,
  lvx: number,
  lvy: number,
  lvz: number,
  avx: number,
  avy: number,
  avz: number,
): DynState {
  const n = cage.count * 3;
  const pos = new Float32Array(n);
  const vel = new Float32Array(n);
  const local = cage.rest.slice();
  for (let i = 0; i < cage.count; i++) {
    placeRest(cage, i, hx, hy, hz);
    const rx = _v.x;
    const ry = _v.y;
    const rz = _v.z;
    const o = i * 3;
    pos[o] = rx;
    pos[o + 1] = ry;
    pos[o + 2] = rz;
    pointVelocity(rx, ry, rz, hx, hy, hz, lvx, lvy, lvz, avx, avy, avz);
    vel[o] = _pv.x;
    vel[o + 1] = _pv.y;
    vel[o + 2] = _pv.z;
  }
  const state: DynState = {
    cage,
    pos,
    vel,
    local,
    force: new Float32Array(n),
    impulse: new Float32Array(n),
    pretension: new Float32Array(n),
    hx,
    hy,
    hz,
  };
  states.set(hub, state);
  return state;
}

function pinToHub(
  state: DynState,
  hx: number,
  hy: number,
  hz: number,
  lvx: number,
  lvy: number,
  lvz: number,
  avx: number,
  avy: number,
  avz: number,
): void {
  const { cage, pos, vel } = state;
  for (let i = 0; i < cage.count; i++) {
    if (!cage.pinned[i]) continue;
    placeRest(cage, i, hx, hy, hz);
    const o = i * 3;
    pos[o] = _v.x;
    pos[o + 1] = _v.y;
    pos[o + 2] = _v.z;
    pointVelocity(_v.x, _v.y, _v.z, hx, hy, hz, lvx, lvy, lvz, avx, avy, avz);
    vel[o] = _pv.x;
    vel[o + 1] = _pv.y;
    vel[o + 2] = _pv.z;
  }
}

function meshVolume(pos: Float32Array, cage: TyreCage, sign: Int8Array): number {
  const { indices } = cage;
  let volume = 0;
  for (let t = 0; t < sign.length; t++) {
    const ia = indices[t * 3];
    const ib = indices[t * 3 + 1];
    const ic = indices[t * 3 + 2];
    triAxes(pos, ia, ib, ic, sign[t]);
    const a = ia * 3;
    volume += (pos[a] * _n.x + pos[a + 1] * _n.y + pos[a + 2] * _n.z) / 6;
  }
  return volume;
}

function addFaceForces(
  pos: Float32Array,
  cage: TyreCage,
  sign: Int8Array,
  pressure: number,
  force: Float32Array,
): void {
  const { indices } = cage;
  for (let t = 0; t < sign.length; t++) {
    const ia = indices[t * 3];
    const ib = indices[t * 3 + 1];
    const ic = indices[t * 3 + 2];
    triAxes(pos, ia, ib, ic, sign[t]);
    const sx = (_n.x / 6) * pressure;
    const sy = (_n.y / 6) * pressure;
    const sz = (_n.z / 6) * pressure;
    const a = ia * 3;
    const b = ib * 3;
    const c = ic * 3;
    force[a] += sx;
    force[a + 1] += sy;
    force[a + 2] += sz;
    force[b] += sx;
    force[b + 1] += sy;
    force[b + 2] += sz;
    force[c] += sx;
    force[c + 1] += sy;
    force[c + 2] += sz;
  }
}

function writeLocal(state: DynState, hx: number, hy: number, hz: number): void {
  const { pos, local } = state;
  for (let i = 0; i < state.cage.count; i++) {
    const o = i * 3;
    _v.set(pos[o] - hx, pos[o + 1] - hy, pos[o + 2] - hz).applyQuaternion(_qInv);
    local[o] = _v.x;
    local[o + 1] = _v.y;
    local[o + 2] = _v.z;
  }
}

export function stepPressureTyre(
  corner: IWheelCorner,
  world: RAPIER.World,
  config: VehicleConfig,
  dt: number,
): SoftContact {
  const hub = corner.hub;
  const cage = cylinderTyreCage(config.tire);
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

  const lv = hub.linvel();
  const lvx = lv.x;
  const lvy = lv.y;
  const lvz = lv.z;
  const av = hub.angvel();
  const avx = av.x;
  const avy = av.y;
  const avz = av.z;

  let state = states.get(hub);
  const jumped =
    state !== undefined &&
    (hx - state.hx) * (hx - state.hx) +
      (hy - state.hy) * (hy - state.hy) +
      (hz - state.hz) * (hz - state.hz) >
      2.25;
  if (!state || state.cage !== cage || state.pos.length !== cage.count * 3 || jumped) {
    state = createState(hub, cage, hx, hy, hz, lvx, lvy, lvz, avx, avy, avz);
  }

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

  let dynamicCount = 0;
  for (let i = 0; i < cage.count; i++) if (!cage.pinned[i]) dynamicCount++;
  if (dynamicCount === 0 || !(dt > 0)) {
    writeLocal(state, hx, hy, hz);
    storeSoftTyreLocalPositions(hub, state.local);
    state.hx = hx;
    state.hy = hy;
    state.hz = hz;
    return miss;
  }

  const basis = basisFor(cage);
  const mass = TYRE_MASS / dynamicCount;
  const invMass = 1 / mass;
  const kBeam = Math.max(0, config.tire.beamStiffness);
  const cBeam = Math.max(0, config.tire.beamDamping);
  const omega = Math.sqrt((4 * Math.max(kBeam, 1)) / mass);
  // Constraints replace an explicit beam integration, so one or two passes per physics tick is enough.
  const steps = Math.max(1, Math.min(2, Math.ceil(dt / 0.004)));
  const h = dt / steps;
  const velDamp = Math.exp(-0.45 * omega * h);
  const inflationPa = Math.max(0, config.tire.inflationPressure) * 1000;
  const gamma = Math.max(0, config.tire.volumeResponse);
  const restAbs = Math.abs(basis.restVolume);

  const { pretension } = state;
  const { restShare } = basis;
  for (let i = 0; i < cage.count; i++) {
    const o = i * 3;
    _v.set(restShare[o], restShare[o + 1], restShare[o + 2]).applyQuaternion(_q);
    pretension[o] = _v.x * inflationPa;
    pretension[o + 1] = _v.y * inflationPa;
    pretension[o + 2] = _v.z * inflationPa;
  }

  const ray = groundRay();
  ray.origin.x = hx;
  ray.origin.y = hy;
  ray.origin.z = hz;
  ray.dir.x = _down.x;
  ray.dir.y = _down.y;
  ray.dir.z = _down.z;
  const hit = world.castRayAndGetNormal(
    ray,
    radius + 0.6,
    true,
    RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
    wheelCollisionGroups,
    undefined,
    hub,
  );

  let hasPlane = false;
  let nx = -_down.x;
  let ny = -_down.y;
  let nz = -_down.z;
  let planeX = miss.point.x;
  let planeY = miss.point.y;
  let planeZ = miss.point.z;
  if (hit) {
    nx = hit.normal.x;
    ny = hit.normal.y;
    nz = hit.normal.z;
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
    planeX = hx + _down.x * toi;
    planeY = hy + _down.y * toi;
    planeZ = hz + _down.z * toi;
    hasPlane = true;
  }

  const { pos, vel, force, impulse } = state;
  const { edges, restLen, pinned } = cage;
  impulse.fill(0);
  if (_lambda.length < restLen.length) _lambda = new Float32Array(restLen.length);
  if (_prev.length < pos.length) _prev = new Float32Array(pos.length);
  const alpha = 1 / Math.max(kBeam, 1);
  const alphaTilde = alpha / (h * h);

  let cx = 0;
  let cy = 0;
  let cz = 0;
  let contactCount = 0;

  for (let s = 0; s < steps; s++) {
    pinToHub(state, hx, hy, hz, lvx, lvy, lvz, avx, avy, avz);
    force.fill(0);
    _lambda.fill(0, 0, restLen.length);

    const volume = meshVolume(pos, cage, basis.sign);
    const vAbs = Math.max(Math.abs(volume), 1e-8);
    const vUse = Math.min(Math.max(vAbs, restAbs * 0.5), Math.max(restAbs * 2, 1e-8));
    const ratio = restAbs > 1e-8 ? restAbs / vUse : 1;
    const pressure = inflationPa * (gamma === 0 ? 1 : ratio ** gamma);
    addFaceForces(pos, cage, basis.sign, pressure, force);
    for (let i = 0; i < force.length; i++) force[i] -= pretension[i];

    for (let i = 0; i < cage.count; i++) {
      const o = i * 3;
      if (pinned[i]) {
        impulse[o] += force[o] * h;
        impulse[o + 1] += force[o + 1] * h;
        impulse[o + 2] += force[o + 2] * h;
        _prev[o] = pos[o];
        _prev[o + 1] = pos[o + 1];
        _prev[o + 2] = pos[o + 2];
        continue;
      }
      vel[o] += force[o] * invMass * h;
      vel[o + 1] += (force[o + 1] * invMass + GRAVITY) * h;
      vel[o + 2] += force[o + 2] * invMass * h;
      _prev[o] = pos[o];
      _prev[o + 1] = pos[o + 1];
      _prev[o + 2] = pos[o + 2];
      pos[o] += vel[o] * h;
      pos[o + 1] += vel[o + 1] * h;
      pos[o + 2] += vel[o + 2] * h;
    }

    for (let iter = 0; iter < BEAM_ITERS; iter++) {
      for (let e = 0; e < restLen.length; e++) {
        const ia = edges[e * 2];
        const ib = edges[e * 2 + 1];
        const a = ia * 3;
        const b = ib * 3;
        const dx = pos[b] - pos[a];
        const dy = pos[b + 1] - pos[a + 1];
        const dz = pos[b + 2] - pos[a + 2];
        const len = Math.hypot(dx, dy, dz);
        if (len < 1e-8) continue;
        const inv = 1 / len;
        const ux = dx * inv;
        const uy = dy * inv;
        const uz = dz * inv;
        const w1 = pinned[ia] ? 0 : invMass;
        const w2 = pinned[ib] ? 0 : invMass;
        const denom = w1 + w2 + alphaTilde;
        if (denom <= 0) continue;
        const dlambda = -(len - restLen[e] + alphaTilde * _lambda[e]) / denom;
        _lambda[e] += dlambda;
        const g1x = -ux;
        const g1y = -uy;
        const g1z = -uz;
        if (w1 > 0) {
          pos[a] += dlambda * w1 * g1x;
          pos[a + 1] += dlambda * w1 * g1y;
          pos[a + 2] += dlambda * w1 * g1z;
        } else {
          const scale = dlambda / h;
          impulse[a] += scale * g1x;
          impulse[a + 1] += scale * g1y;
          impulse[a + 2] += scale * g1z;
        }
        if (w2 > 0) {
          pos[b] += dlambda * w2 * ux;
          pos[b + 1] += dlambda * w2 * uy;
          pos[b + 2] += dlambda * w2 * uz;
        } else {
          const scale = dlambda / h;
          impulse[b] += scale * ux;
          impulse[b + 1] += scale * uy;
          impulse[b + 2] += scale * uz;
        }
      }
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let e = 0; e < restLen.length; e++) {
        const ia = edges[e * 2];
        const ib = edges[e * 2 + 1];
        const a = ia * 3;
        const b = ib * 3;
        const dx = pos[b] - pos[a];
        const dy = pos[b + 1] - pos[a + 1];
        const dz = pos[b + 2] - pos[a + 2];
        const len = Math.hypot(dx, dy, dz);
        const rest = restLen[e];
        if (len < 1e-8 || rest < 1e-8) continue;
        const strain = (len - rest) / rest;
        if (Math.abs(strain) <= STRAIN_LIMIT) continue;
        const target = rest * (1 + Math.sign(strain) * STRAIN_LIMIT);
        const corr = (len - target) / len;
        const w1 = pinned[ia] ? 0 : 1;
        const w2 = pinned[ib] ? 0 : 1;
        const w = w1 + w2;
        if (w === 0) continue;
        const cx = dx * corr;
        const cy = dy * corr;
        const cz = dz * corr;
        pos[a] += (cx * w1) / w;
        pos[a + 1] += (cy * w1) / w;
        pos[a + 2] += (cz * w1) / w;
        pos[b] -= (cx * w2) / w;
        pos[b + 1] -= (cy * w2) / w;
        pos[b + 2] -= (cz * w2) / w;
      }
    }
    for (let i = 0; i < cage.count; i++) {
      if (pinned[i]) continue;
      placeRest(cage, i, hx, hy, hz);
      const o = i * 3;
      const dx = _v.x - pos[o];
      const dy = _v.y - pos[o + 1];
      const dz = _v.z - pos[o + 2];
      if (dx * dx + dy * dy + dz * dz < 0.06 * 0.06) continue;
      pos[o] += dx * 0.5;
      pos[o + 1] += dy * 0.5;
      pos[o + 2] += dz * 0.5;
    }
    if (hasPlane) {
      for (let i = 0; i < cage.count; i++) {
        if (pinned[i]) continue;
        const o = i * 3;
        const pen =
          (planeX - pos[o]) * nx + (planeY - pos[o + 1]) * ny + (planeZ - pos[o + 2]) * nz;
        if (pen <= 0.0002) continue;
        pos[o] += nx * pen;
        pos[o + 1] += ny * pen;
        pos[o + 2] += nz * pen;
      }
    }

    for (let i = 0; i < cage.count; i++) {
      if (pinned[i]) continue;
      const o = i * 3;
      vel[o] = (pos[o] - _prev[o]) / h;
      vel[o + 1] = (pos[o + 1] - _prev[o + 1]) / h;
      vel[o + 2] = (pos[o + 2] - _prev[o + 2]) / h;
      pointVelocity(pos[o], pos[o + 1], pos[o + 2], hx, hy, hz, lvx, lvy, lvz, avx, avy, avz);
      let dvx = (vel[o] - _pv.x) * velDamp;
      let dvy = (vel[o + 1] - _pv.y) * velDamp;
      let dvz = (vel[o + 2] - _pv.z) * velDamp;
      const rel = Math.hypot(dvx, dvy, dvz);
      if (rel > 25) {
        const scale = 25 / rel;
        dvx *= scale;
        dvy *= scale;
        dvz *= scale;
      }
      vel[o] = _pv.x + dvx;
      vel[o + 1] = _pv.y + dvy;
      vel[o + 2] = _pv.z + dvz;
    }

    if (cBeam > 0) {
      for (let e = 0; e < restLen.length; e++) {
        const ia = edges[e * 2];
        const ib = edges[e * 2 + 1];
        const a = ia * 3;
        const b = ib * 3;
        const dx = pos[b] - pos[a];
        const dy = pos[b + 1] - pos[a + 1];
        const dz = pos[b + 2] - pos[a + 2];
        const len = Math.hypot(dx, dy, dz);
        if (len < 1e-8) continue;
        const inv = 1 / len;
        const ux = dx * inv;
        const uy = dy * inv;
        const uz = dz * inv;
        const w1 = pinned[ia] ? 0 : invMass;
        const w2 = pinned[ib] ? 0 : invMass;
        const w = w1 + w2;
        if (w <= 0) continue;
        const rel =
          (vel[b] - vel[a]) * ux + (vel[b + 1] - vel[a + 1]) * uy + (vel[b + 2] - vel[a + 2]) * uz;
        const jMax = rel / w;
        const jRaw = cBeam * rel * h;
        const j = Math.abs(jRaw) < Math.abs(jMax) ? jRaw : jMax;
        if (w1 > 0) {
          vel[a] += j * w1 * ux;
          vel[a + 1] += j * w1 * uy;
          vel[a + 2] += j * w1 * uz;
        } else {
          impulse[a] += j * ux;
          impulse[a + 1] += j * uy;
          impulse[a + 2] += j * uz;
        }
        if (w2 > 0) {
          vel[b] -= j * w2 * ux;
          vel[b + 1] -= j * w2 * uy;
          vel[b + 2] -= j * w2 * uz;
        } else {
          impulse[b] -= j * ux;
          impulse[b + 1] -= j * uy;
          impulse[b + 2] -= j * uz;
        }
      }
    }

    if (hasPlane && s === steps - 1) {
      cx = 0;
      cy = 0;
      cz = 0;
      contactCount = 0;
      for (let i = 0; i < cage.count; i++) {
        if (pinned[i]) continue;
        const o = i * 3;
        const pen =
          (planeX - pos[o]) * nx + (planeY - pos[o + 1]) * ny + (planeZ - pos[o + 2]) * nz;
        if (pen < -0.012) continue;
        const radial =
          (pos[o] - hx) * _down.x + (pos[o + 1] - hy) * _down.y + (pos[o + 2] - hz) * _down.z;
        if (radial < radius * 0.45) continue;
        cx += pos[o];
        cy += pos[o + 1];
        cz += pos[o + 2];
        contactCount++;
      }
    }
  }

  if (!Number.isFinite(pos[0]) || !Number.isFinite(force[0])) {
    state = createState(hub, cage, hx, hy, hz, lvx, lvy, lvz, avx, avy, avz);
    writeLocal(state, hx, hy, hz);
    storeSoftTyreLocalPositions(hub, state.local);
    return miss;
  }

  // The carcass holds the car up. Drive, brake, and cornering stay in the slip model,
  // so only the ground-normal part of the bead reaction is given to the hub.
  let normalImpulse = 0;
  const maxUp = 20_000 * dt;
  for (let i = 0; i < cage.count; i++) {
    if (!pinned[i]) continue;
    const o = i * 3;
    let along = impulse[o] * nx + impulse[o + 1] * ny + impulse[o + 2] * nz;
    if (along < 0) along = 0;
    impulse[o] = nx * along;
    impulse[o + 1] = ny * along;
    impulse[o + 2] = nz * along;
    normalImpulse += along;
  }
  if (normalImpulse > maxUp && normalImpulse > 0) {
    const scale = maxUp / normalImpulse;
    for (let i = 0; i < cage.count; i++) {
      if (!pinned[i]) continue;
      const o = i * 3;
      impulse[o] *= scale;
      impulse[o + 1] *= scale;
      impulse[o + 2] *= scale;
    }
    normalImpulse = maxUp;
  }

  for (let i = 0; i < cage.count; i++) {
    if (!pinned[i]) continue;
    const o = i * 3;
    const ix = impulse[o];
    const iy = impulse[o + 1];
    const iz = impulse[o + 2];
    if (ix * ix + iy * iy + iz * iz < 1e-16) continue;
    hub.applyImpulseAtPoint({ x: ix, y: iy, z: iz }, { x: pos[o], y: pos[o + 1], z: pos[o + 2] }, true);
  }

  writeLocal(state, hx, hy, hz);
  storeSoftTyreLocalPositions(hub, state.local);
  state.hx = hx;
  state.hy = hy;
  state.hz = hz;

  const support = normalImpulse / dt;

  const point =
    contactCount > 0
      ? { x: cx / contactCount, y: cy / contactCount, z: cz / contactCount }
      : { x: planeX, y: planeY, z: planeZ };
  if (support <= 1) {
    return {
      inContact: false,
      normalForce: 0,
      point,
      normal: { x: nx, y: ny, z: nz },
    };
  }
  return {
    inContact: true,
    normalForce: support,
    point,
    normal: { x: nx, y: ny, z: nz },
  };
}
