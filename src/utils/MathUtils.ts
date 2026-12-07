import * as THREE from 'three';

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/** Signed twist angle (rad) of qB relative to qA about axisA in A's local frame. */
export function relativeTwistAngle(
  qA: { x: number; y: number; z: number; w: number },
  qB: { x: number; y: number; z: number; w: number },
  axisLocalA: THREE.Vector3,
): number {
  _q.set(qA.x, qA.y, qA.z, qA.w).invert();
  const qRel = new THREE.Quaternion(qB.x, qB.y, qB.z, qB.w).premultiply(_q);
  _v.copy(axisLocalA).applyQuaternion(
    new THREE.Quaternion(qA.x, qA.y, qA.z, qA.w),
  );
  const axisWorld = _v.normalize();
  const sinHalf = axisWorld.x * qRel.x + axisWorld.y * qRel.y + axisWorld.z * qRel.z;
  return 2 * Math.atan2(sinHalf, qRel.w);
}

export function twistAngleFromRelQuat(
  qRel: { x: number; y: number; z: number; w: number },
  axisLocal: THREE.Vector3,
): number {
  const sinHalf =
    axisLocal.x * qRel.x + axisLocal.y * qRel.y + axisLocal.z * qRel.z;
  return 2 * Math.atan2(sinHalf, qRel.w);
}

export function worldAxisFromBody(
  q: { x: number; y: number; z: number; w: number },
  axisLocal: THREE.Vector3,
  out: THREE.Vector3,
): THREE.Vector3 {
  return out.copy(axisLocal).applyQuaternion(
    new THREE.Quaternion(q.x, q.y, q.z, q.w),
  );
}

export function equivalentSeriesStiffness(k1: number, k2: number): number {
  if (k1 + k2 < 1e-6) return 0;
  return (k1 * k2) / (k1 + k2);
}

export function equivalentSeriesDamping(c1: number, c2: number): number {
  if (c1 + c2 < 1e-6) return 0;
  return (c1 * c2) / (c1 + c2);
}

export function eulerFromQuat(q: {
  x: number;
  y: number;
  z: number;
  w: number;
}): { pitch: number; roll: number; yaw: number } {
  const quat = new THREE.Quaternion(q.x, q.y, q.z, q.w);
  const euler = new THREE.Euler().setFromQuaternion(quat, 'YXZ');
  return {
    pitch: (euler.x * 180) / Math.PI,
    roll: (euler.z * 180) / Math.PI,
    yaw: (euler.y * 180) / Math.PI,
  };
}