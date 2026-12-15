import * as RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { VehicleConfig } from '../VehicleConfig';
import type { IWheelCorner } from '../suspension/WheelCorner';
import { GRAVITY, wheelCollisionGroups } from '../../utils/Constants';
import {
  storeSoftTyreLocalPositions,
  tyreCage,
  type SoftContact,
  type TyreCage,
} from './softTyre';

/**
 * Inertial cage. Particles keep velocity between steps, so the rubber rolls
 * through the contact instead of the pose being redrawn from the round tyre.
 * The bead is pinned to the hub. Springs back to the rest shape, split so a
 * typical contact patch sums to the vertical stiffness, hold the car up.
 */
const TYRE_MASS = 11;

interface DynState {
  cage: TyreCage;
  pos: Float32Array;
  vel: Float32Array;
  local: Float32Array;
  hx: number;
  hy: number;
  hz: number;
}

const states = new WeakMap<RAPIER.RigidBody, DynState>();

const _q = new THREE.Quaternion();
const _qInv = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _down = new THREE.Vector3();
let _ray: RAPIER.Ray | null = null;

function groundRay(): RAPIER.Ray {
  if (!_ray) _ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  return _ray;
}

const _pv = { x: 0, y: 0, z: 0 };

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

/** Writes the hub-attached rest position into _v. */
function placeRest(cage: TyreCage, index: number, hx: number, hy: number, hz: number): void {
  const o = index * 3;
  _v.set(cage.rest[o], cage.rest[o + 1], cage.rest[o + 2]).applyQuaternion(_q);
  _v.x += hx;
  _v.y += hy;
  _v.z += hz;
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
  const pos = new Float32Array(cage.count * 3);
  const vel = new Float32Array(cage.count * 3);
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
  const state: DynState = { cage, pos, vel, local, hx, hy, hz };
  states.set(hub, state);
  return state;
}

function solveEdges(pos: Float32Array, cage: TyreCage, iterations: number): void {
  const { edges, restLen, pinned } = cage;
  for (let iter = 0; iter < iterations; iter++) {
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

function pinToHub(state: DynState, hx: number, hy: number, hz: number, lvx: number, lvy: number, lvz: number, avx: number, avy: number, avz: number): void {
  const { cage, pos, vel } = state;
  for (let i = 0; i < cage.count; i++) {
    if (!cage.pinned[i]) continue;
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
}

function projectGround(
  state: DynState,
  px: number,
  py: number,
  pz: number,
  nx: number,
  ny: number,
  nz: number,
  touch: Uint8Array | null,
): void {
  const { cage, pos, vel } = state;
  for (let i = 0; i < cage.count; i++) {
    if (cage.pinned[i]) continue;
    const o = i * 3;
    const pen = (px - pos[o]) * nx + (py - pos[o + 1]) * ny + (pz - pos[o + 2]) * nz;
    if (pen <= 0.0002) continue;
    pos[o] += nx * pen;
    pos[o + 1] += ny * pen;
    pos[o + 2] += nz * pen;
    const vn = vel[o] * nx + vel[o + 1] * ny + vel[o + 2] * nz;
    if (vn < 0) {
      vel[o] -= nx * vn;
      vel[o + 1] -= ny * vn;
      vel[o + 2] -= nz * vn;
    }
    if (touch) touch[i] = 1;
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

export function stepFullSoftTyre(
  corner: IWheelCorner,
  world: RAPIER.World,
  config: VehicleConfig,
  dt: number,
): SoftContact {
  const hub = corner.hub;
  const cage = tyreCage(config.tire);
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

  const nPatch = Math.max(8, Math.round(dynamicCount / 12));
  const mass = TYRE_MASS / dynamicCount;
  const k = config.tire.verticalStiffness / nPatch;
  const omega = Math.sqrt(k / mass);
  const stableDt = 0.45 / Math.max(omega, 1);
  const steps = Math.max(1, Math.min(8, Math.ceil(dt / stableDt)));
  const h = dt / steps;
  const damp = Math.exp(-0.6 * omega * h);
  const invMassK = (k / mass) * h;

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

  const touch = new Uint8Array(cage.count);
  const { pos, vel } = state;

  for (let s = 0; s < steps; s++) {
    pinToHub(state, hx, hy, hz, lvx, lvy, lvz, avx, avy, avz);
    for (let i = 0; i < cage.count; i++) {
      if (cage.pinned[i]) continue;
      placeRest(cage, i, hx, hy, hz);
      const rx = _v.x;
      const ry = _v.y;
      const rz = _v.z;
      const o = i * 3;
      pointVelocity(pos[o], pos[o + 1], pos[o + 2], hx, hy, hz, lvx, lvy, lvz, avx, avy, avz);
      vel[o] += (rx - pos[o]) * invMassK;
      vel[o + 1] += (ry - pos[o + 1]) * invMassK + GRAVITY * h;
      vel[o + 2] += (rz - pos[o + 2]) * invMassK;
      let dvx = (vel[o] - _pv.x) * damp;
      let dvy = (vel[o + 1] - _pv.y) * damp;
      let dvz = (vel[o + 2] - _pv.z) * damp;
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
      pos[o] += vel[o] * h;
      pos[o + 1] += vel[o + 1] * h;
      pos[o + 2] += vel[o + 2] * h;
    }
    solveEdges(pos, cage, 4);
    if (hasPlane) projectGround(state, planeX, planeY, planeZ, nx, ny, nz, s === steps - 1 ? touch : null);
  }

  if (!Number.isFinite(pos[0])) {
    state = createState(hub, cage, hx, hy, hz, lvx, lvy, lvz, avx, avy, avz);
    writeLocal(state, hx, hy, hz);
    storeSoftTyreLocalPositions(hub, state.local);
    return miss;
  }

  let support = 0;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  let wSum = 0;
  if (hasPlane) {
    for (let i = 0; i < cage.count; i++) {
      if (!touch[i]) continue;
      placeRest(cage, i, hx, hy, hz);
      const o = i * 3;
      const comp = Math.min(
        0.25,
        (pos[o] - _v.x) * nx + (pos[o + 1] - _v.y) * ny + (pos[o + 2] - _v.z) * nz,
      );
      if (comp <= 0) continue;
      const force = k * comp;
      support += force;
      cx += pos[o] * force;
      cy += pos[o + 1] * force;
      cz += pos[o + 2] * force;
      wSum += force;
    }
    const vn = lvx * nx + lvy * ny + lvz * nz;
    support = Math.max(0, support - config.tire.verticalDamping * vn);
  }

  const point =
    wSum > 0
      ? { x: cx / wSum, y: cy / wSum, z: cz / wSum }
      : { x: planeX, y: planeY, z: planeZ };
  if (support > 0) {
    hub.addForceAtPoint({ x: nx * support, y: ny * support, z: nz * support }, point, true);
  }

  writeLocal(state, hx, hy, hz);
  storeSoftTyreLocalPositions(hub, state.local);
  state.hx = hx;
  state.hy = hy;
  state.hz = hz;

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
