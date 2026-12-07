import * as RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { VehicleConfig } from './VehicleConfig';
import {
  clamp,
  relativeTwistAngle,
  worldAxisFromBody,
} from '../utils/MathUtils';

const axisLocal = new THREE.Vector3(0, 0, 1);
const axisWorld = new THREE.Vector3();
const _qCorr = new THREE.Quaternion();
const _qRear = new THREE.Quaternion();

export interface TorsionTelemetry {
  twistAngleRad: number;
  twistAngleDeg: number;
  twistRate: number;
  restoringTorque: number;
}

export class ChassisTorsion {
  private joint: RAPIER.RevoluteImpulseJoint;

  public telemetry: TorsionTelemetry = {
    twistAngleRad: 0,
    twistAngleDeg: 0,
    twistRate: 0,
    restoringTorque: 0,
  };

  constructor(
    world: RAPIER.World,
    frontBody: RAPIER.RigidBody,
    rearBody: RAPIER.RigidBody,
    halfLength: number,
    maxTwistRad: number,
  ) {
    const anchorFront = { x: 0, y: 0, z: -halfLength };
    const anchorRear = { x: 0, y: 0, z: halfLength };
    const jointDesc = RAPIER.JointData.revolute(
      anchorFront,
      anchorRear,
      axisLocal,
    );
    this.joint = world.createImpulseJoint(
      jointDesc,
      frontBody,
      rearBody,
      true,
    ) as RAPIER.RevoluteImpulseJoint;
    this.joint.setLimits(-maxTwistRad, maxTwistRad);
  }

  updateMaxTwist(maxTwistRad: number, config: VehicleConfig): void {
    config.chassis.maxTwistAngle = maxTwistRad;
    this.joint.setLimits(-maxTwistRad, maxTwistRad);
  }

  applyTorsionForces(
    frontBody: RAPIER.RigidBody,
    rearBody: RAPIER.RigidBody,
    config: VehicleConfig,
  ): void {
    const qFront = frontBody.rotation();
    const qRear = rearBody.rotation();
    const twist =
      relativeTwistAngle(qFront, qRear, axisLocal);
    worldAxisFromBody(qFront, axisLocal, axisWorld);
    const wFront = frontBody.angvel();
    const wRear = rearBody.angvel();
    const twistRate =
      axisWorld.x * (wRear.x - wFront.x) +
      axisWorld.y * (wRear.y - wFront.y) +
      axisWorld.z * (wRear.z - wFront.z);

    const stiffness = config.chassis.torsionalStiffness;
    const damping = config.chassis.torsionalDamping;
    const torque = -stiffness * twist - damping * twistRate;

    const tx = torque * axisWorld.x;
    const ty = torque * axisWorld.y;
    const tz = torque * axisWorld.z;

    rearBody.addTorque({ x: tx, y: ty, z: tz }, true);
    frontBody.addTorque({ x: -tx, y: -ty, z: -tz }, true);

    this.telemetry = {
      twistAngleRad: twist,
      twistAngleDeg: (twist * 180) / Math.PI,
      twistRate,
      restoringTorque: torque,
    };
  }

  enforceMechanicalLimits(
    frontBody: RAPIER.RigidBody,
    rearBody: RAPIER.RigidBody,
    config: VehicleConfig,
  ): void {
    const max = config.chassis.maxTwistAngle;
    const qFront = frontBody.rotation();
    const qRear = rearBody.rotation();
    let twist = relativeTwistAngle(qFront, qRear, axisLocal);
    if (Math.abs(twist) > max) {
      const clamped = clamp(twist, -max, max);
      const delta = clamped - twist;
      worldAxisFromBody(qFront, axisLocal, axisWorld);
      _qCorr.setFromAxisAngle(axisWorld, delta);
      _qRear.set(qRear.x, qRear.y, qRear.z, qRear.w).normalize();
      _qRear.premultiply(_qCorr).normalize();
      rearBody.setRotation(
        { x: _qRear.x, y: _qRear.y, z: _qRear.z, w: _qRear.w },
        true,
      );
      twist = clamped;
    }
    this.dampTwistVelocityAtLimit(frontBody, rearBody, max, twist);
  }

  private dampTwistVelocityAtLimit(
    frontBody: RAPIER.RigidBody,
    rearBody: RAPIER.RigidBody,
    max: number,
    twist: number,
  ): void {
    if (Math.abs(twist) < max - 1e-5) return;
    const qFront = frontBody.rotation();
    worldAxisFromBody(qFront, axisLocal, axisWorld);
    const wFront = frontBody.angvel();
    const wRear = rearBody.angvel();
    const rel = {
      x: wRear.x - wFront.x,
      y: wRear.y - wFront.y,
      z: wRear.z - wFront.z,
    };
    const twistRate =
      rel.x * axisWorld.x + rel.y * axisWorld.y + rel.z * axisWorld.z;
    const deepening =
      (twist >= max - 1e-5 && twistRate > 0) ||
      (twist <= -max + 1e-5 && twistRate < 0);
    if (!deepening) return;
    rearBody.setAngvel(
      {
        x: wRear.x - axisWorld.x * twistRate,
        y: wRear.y - axisWorld.y * twistRate,
        z: wRear.z - axisWorld.z * twistRate,
      },
      true,
    );
    frontBody.setAngvel(
      {
        x: wFront.x + axisWorld.x * twistRate,
        y: wFront.y + axisWorld.y * twistRate,
        z: wFront.z + axisWorld.z * twistRate,
      },
      true,
    );
  }
}