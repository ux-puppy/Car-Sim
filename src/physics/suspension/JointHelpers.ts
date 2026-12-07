import * as RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();

export function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function length(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

export function distance(a: Vec3, b: Vec3): number {
  return length(sub(a, b));
}

export function chassisLocalToWorld(
  chassisPos: Vec3,
  chassisRot: RAPIER.Rotation,
  local: Vec3,
): Vec3 {
  _q.set(chassisRot.x, chassisRot.y, chassisRot.z, chassisRot.w);
  _v.set(local.x, local.y, local.z).applyQuaternion(_q);
  return {
    x: chassisPos.x + _v.x,
    y: chassisPos.y + _v.y,
    z: chassisPos.z + _v.z,
  };
}

export function worldToBodyLocal(
  bodyPos: Vec3,
  bodyRot: RAPIER.Rotation,
  world: Vec3,
): Vec3 {
  _q.set(bodyRot.x, bodyRot.y, bodyRot.z, bodyRot.w).invert();
  _v.set(world.x - bodyPos.x, world.y - bodyPos.y, world.z - bodyPos.z);
  _v.applyQuaternion(_q);
  return { x: _v.x, y: _v.y, z: _v.z };
}

export function worldDirToBodyLocal(
  bodyRot: RAPIER.Rotation,
  worldDir: Vec3,
): Vec3 {
  _q.set(bodyRot.x, bodyRot.y, bodyRot.z, bodyRot.w).invert();
  _v.set(worldDir.x, worldDir.y, worldDir.z).applyQuaternion(_q);
  return { x: _v.x, y: _v.y, z: _v.z };
}

export function bodyRotationZRelativeToChassis(
  armRot: RAPIER.Rotation,
  chassisRot: RAPIER.Rotation,
): number {
  const qArm = new THREE.Quaternion(armRot.x, armRot.y, armRot.z, armRot.w);
  const qCh = new THREE.Quaternion(
    chassisRot.x,
    chassisRot.y,
    chassisRot.z,
    chassisRot.w,
  ).invert();
  const qRel = qCh.clone().multiply(qArm);
  const e = new THREE.Euler().setFromQuaternion(qRel, 'ZYX');
  return e.z;
}