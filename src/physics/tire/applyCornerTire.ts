import * as RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { tyreSimUsesCage, type VehicleConfig } from '../VehicleConfig';
import type { IWheelCorner } from '../suspension/WheelCorner';
import type { SurfaceType } from '../../utils/Constants';
import { evaluateTire } from './evaluateTire';
import { stepFullSoftTyre } from './fullSoftTyre';
import { stepPressureTyre } from './pressureTyre';
import { stepSoftTyre } from './softTyre';
import { surfaceProps } from './surfaces';

const _qFrame = new THREE.Quaternion();
const _qHub = new THREE.Quaternion();
const _qCol = new THREE.Quaternion();
const _forward = new THREE.Vector3();
const _lateral = new THREE.Vector3();
const _down = new THREE.Vector3();
const _toPatch = new THREE.Vector3();
const _hubLocal = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _normal = { x: 0, y: 1, z: 0 };
const _point = { x: 0, y: 0, z: 0 };

const eventQueues = new WeakMap<RAPIER.World, RAPIER.EventQueue>();
const pairForce = new Map<number, { x: number; y: number; z: number; max: number }>();

function eventQueue(world: RAPIER.World): RAPIER.EventQueue {
  let queue = eventQueues.get(world);
  if (!queue) {
    queue = new RAPIER.EventQueue(false);
    eventQueues.set(world, queue);
  }
  return queue;
}

/** Step the world and keep contact-force events for the next tyre pass. */
export function stepPhysics(world: RAPIER.World): void {
  world.step(eventQueue(world));
}

function readContactForces(world: RAPIER.World): void {
  pairForce.clear();
  const queue = eventQueues.get(world);
  if (!queue) return;
  queue.drainContactForceEvents((event) => {
    const force = event.totalForce();
    const sample = {
      x: force.x,
      y: force.y,
      z: force.z,
      max: event.maxForceMagnitude(),
    };
    pairForce.set(event.collider1(), sample);
    pairForce.set(event.collider2(), sample);
  });
}

export interface GroundVelocity {
  x: number;
  y: number;
  z: number;
}

export function applyRigTires(
  corners: readonly IWheelCorner[],
  world: RAPIER.World,
  config: VehicleConfig,
  ground: GroundVelocity,
  surface: SurfaceType,
  dt: number,
): void {
  readContactForces(world);
  for (const corner of corners) {
    applyCornerTire(corner, world, config, ground, surface, dt);
  }
}

function applyCornerTire(
  corner: IWheelCorner,
  world: RAPIER.World,
  config: VehicleConfig,
  ground: GroundVelocity,
  surface: SurfaceType,
  dt: number,
): void {
  const hub = corner.hub;
  const frame = corner.wheelFrame();
  const contact = corner.tireContact;
  const radius = Math.max(0.05, config.tire.radius);
  const props = surfaceProps(surface);

  const fr = frame.rotation();
  _qFrame.set(fr.x, fr.y, fr.z, fr.w).normalize();
  _forward.set(0, 0, 1).applyQuaternion(_qFrame);
  _lateral.set(1, 0, 0).applyQuaternion(_qFrame);
  _down.set(0, -1, 0).applyQuaternion(_qFrame);

  const hr = hub.rotation();
  _qHub.set(hr.x, hr.y, hr.z, hr.w).normalize();
  const hubPos = hub.translation();

  let inContact = false;
  let normalForce = 0;
  if (tyreSimUsesCage(config.tire.simModel)) {
    const model = config.tire.simModel;
    const soft =
      model === 'full'
        ? stepFullSoftTyre(corner, world, config, dt)
        : model === 'pressure'
          ? stepPressureTyre(corner, world, config, dt)
          : stepSoftTyre(corner, world, config, dt);
    inContact = soft.inContact;
    normalForce = soft.normalForce;
    _point.x = soft.point.x;
    _point.y = soft.point.y;
    _point.z = soft.point.z;
    _normal.x = soft.normal.x;
    _normal.y = soft.normal.y;
    _normal.z = soft.normal.z;
  } else {
    const sampled = sampleStrongestContact(world, hub);
    if (sampled) {
      inContact = true;
      const dx = sampled.point.x - hubPos.x;
      const dy = sampled.point.y - hubPos.y;
      const dz = sampled.point.z - hubPos.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      const nearHub = distSq > 1e-6 && distSq < (radius * 3) * (radius * 3);
      if (nearHub) {
        _point.x = sampled.point.x;
        _point.y = sampled.point.y;
        _point.z = sampled.point.z;
      } else {
        _point.x = hubPos.x + _down.x * radius;
        _point.y = hubPos.y + _down.y * radius;
        _point.z = hubPos.z + _down.z * radius;
      }
      _normal.x = sampled.normal.x;
      _normal.y = sampled.normal.y;
      _normal.z = sampled.normal.z;
    } else {
      const rayHit = rayUnderHub(world, hub, _down, radius + 0.25);
      if (rayHit) {
        _point.x = rayHit.x;
        _point.y = rayHit.y;
        _point.z = rayHit.z;
        _normal.x = -_down.x;
        _normal.y = -_down.y;
        _normal.z = -_down.z;
      } else {
        _point.x = hubPos.x + _down.x * radius;
        _point.y = hubPos.y + _down.y * radius;
        _point.z = hubPos.z + _down.z * radius;
        _normal.x = -_down.x;
        _normal.y = -_down.y;
        _normal.z = -_down.z;
      }
    }
    normalForce = sampled?.force ?? 0;
  }

  _toPatch.set(_point.x - hubPos.x, _point.y - hubPos.y, _point.z - hubPos.z);
  if (_toPatch.lengthSq() < 1e-8) _toPatch.copy(_down);
  _hubLocal.copy(_toPatch).applyQuaternion(_qHub.clone().invert()).normalize();

  const lin = hub.linvel();
  const relX = lin.x - ground.x;
  const relY = lin.y - ground.y;
  const relZ = lin.z - ground.z;
  const longVel = relX * _forward.x + relY * _forward.y + relZ * _forward.z;
  const latVel = relX * _lateral.x + relY * _lateral.y + relZ * _lateral.z;
  const av = hub.angvel();
  const omega = av.x * _lateral.x + av.y * _lateral.y + av.z * _lateral.z;

  const evaluated = evaluateTire({
    normalForce,
    longVel,
    latVel,
    wheelOmega: omega,
    radius,
    props,
    config,
    dt,
    prevLong: contact.prevLong,
    prevLat: contact.prevLat,
  });

  if (normalForce > 1) {
    _tangent.set(
      _forward.x * evaluated.longitudinal + _lateral.x * evaluated.lateral,
      _forward.y * evaluated.longitudinal + _lateral.y * evaluated.lateral,
      _forward.z * evaluated.longitudinal + _lateral.z * evaluated.lateral,
    );
    const alongNormal =
      _tangent.x * _normal.x + _tangent.y * _normal.y + _tangent.z * _normal.z;
    _tangent.x -= _normal.x * alongNormal;
    _tangent.y -= _normal.y * alongNormal;
    _tangent.z -= _normal.z * alongNormal;
    hub.addForceAtPoint(
      { x: _tangent.x, y: _tangent.y, z: _tangent.z },
      { x: _point.x, y: _point.y, z: _point.z },
      true,
    );
  }

  const deflection =
    normalForce / Math.max(config.tire.verticalStiffness, 1) / radius;
  const targetCompress =
    tyreSimUsesCage(config.tire.simModel) || !inContact
      ? 0
      : Math.max(0, Math.min(1, deflection * props.deformScale));
  const blend = 1 - Math.exp(-dt / Math.max(0.005, config.tire.deformResponse));

  contact.inContact = inContact;
  contact.normalForce = normalForce;
  contact.pointX = _point.x;
  contact.pointY = _point.y;
  contact.pointZ = _point.z;
  contact.normalX = _normal.x;
  contact.normalY = _normal.y;
  contact.normalZ = _normal.z;
  contact.hubLocalX = _hubLocal.x;
  contact.hubLocalY = _hubLocal.y;
  contact.hubLocalZ = _hubLocal.z;
  contact.slipRatio = evaluated.slipRatio;
  contact.slipAngle = evaluated.slipAngle;
  contact.longForce = evaluated.longitudinal;
  contact.latForce = evaluated.lateral;
  contact.compression += (targetCompress - contact.compression) * blend;
  contact.surface = surface;
  contact.prevLong = evaluated.longitudinal;
  contact.prevLat = evaluated.lateral;

  corner.telemetry.normalForce = normalForce;
  corner.telemetry.slipRatio = evaluated.slipRatio;
  corner.telemetry.slipAngleDeg = (evaluated.slipAngle * 180) / Math.PI;
  corner.telemetry.longForce = evaluated.longitudinal;
  corner.telemetry.latForce = evaluated.lateral;
}

function sampleStrongestContact(
  world: RAPIER.World,
  hub: RAPIER.RigidBody,
): { force: number; point: { x: number; y: number; z: number }; normal: { x: number; y: number; z: number } } | null {
  if (hub.numColliders() < 1) return null;
  const wheel = hub.collider(0);
  wheel.setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS);
  wheel.setContactForceEventThreshold(0);
  const reported = pairForce.get(wheel.handle);
  let bestDist = Number.POSITIVE_INFINITY;
  let point = { x: 0, y: 0, z: 0 };
  let normal = { x: 0, y: 1, z: 0 };
  let found = false;
  const poseT = wheel.translation();
  const poseR = wheel.rotation();
  _qCol.set(poseR.x, poseR.y, poseR.z, poseR.w);

  world.contactPairsWith(wheel, (other) => {
    world.contactPair(wheel, other, (manifold, flipped) => {
      const n = manifold.normal();
      let nx = n.x;
      let ny = n.y;
      let nz = n.z;
      if (ny < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      const count = manifold.numContacts();
      for (let i = 0; i < count; i++) {
        const dist = manifold.contactDist(i);
        if (!found || dist < bestDist) {
          bestDist = dist;
          found = true;
          normal = { x: nx, y: ny, z: nz };
          const local = flipped
            ? manifold.localContactPoint2(i)
            : manifold.localContactPoint1(i);
          if (local) {
            _hubLocal.set(local.x, local.y, local.z).applyQuaternion(_qCol);
            point = {
              x: poseT.x + _hubLocal.x,
              y: poseT.y + _hubLocal.y,
              z: poseT.z + _hubLocal.z,
            };
          }
        }
      }
    });
  });

  if (!found) return null;
  const along =
    reported == null
      ? 0
      : reported.x * normal.x + reported.y * normal.y + reported.z * normal.z;
  const force = Math.max(Math.abs(along), reported?.max ?? 0);
  return { force, point, normal };
}

function rayUnderHub(
  world: RAPIER.World,
  hub: RAPIER.RigidBody,
  down: THREE.Vector3,
  maxToi: number,
): { x: number; y: number; z: number } | null {
  const origin = hub.translation();
  const ray = new RAPIER.Ray(
    { x: origin.x, y: origin.y, z: origin.z },
    { x: down.x, y: down.y, z: down.z },
  );
  const hit = world.castRay(ray, maxToi, true, undefined, undefined, undefined, hub);
  if (!hit) return null;
  return {
    x: origin.x + down.x * hit.timeOfImpact,
    y: origin.y + down.y * hit.timeOfImpact,
    z: origin.z + down.z * hit.timeOfImpact,
  };
}
