import * as RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { VehicleConfig } from './VehicleConfig';
import { relativeTwistAngle, worldAxisFromBody } from '../utils/MathUtils';

const axisLocal = new THREE.Vector3(0, 0, 1);
const axisWorld = new THREE.Vector3();
const TORSION_MAX_TORQUE = 400_000;

export interface TorsionTelemetry {
  twistAngleRad: number;
  twistAngleDeg: number;
  maxTwistAngleDeg: number;
  twistRate: number;
  restoringTorque: number;
}

export class ChassisTorsion {
  private joint: RAPIER.RevoluteImpulseJoint;

  public telemetry: TorsionTelemetry = {
    twistAngleRad: 0,
    twistAngleDeg: 0,
    maxTwistAngleDeg: 8,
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
    this.joint.setContactsEnabled(false);
    this.joint.configureMotorModel(RAPIER.MotorModel.ForceBased);
    this.joint.setMotorMaxForce(TORSION_MAX_TORQUE);
    this.applyLimits(maxTwistRad);
    this.joint.configureMotorPosition(0, 50_000, 6_000);
  }

  updateMaxTwist(maxTwistRad: number, config: VehicleConfig): void {
    config.chassis.maxTwistAngle = maxTwistRad;
    this.applyLimits(maxTwistRad);
  }

  applyTorsionForces(
    frontBody: RAPIER.RigidBody,
    rearBody: RAPIER.RigidBody,
    config: VehicleConfig,
  ): void {
    const maxTwist = Math.max(0.01, config.chassis.maxTwistAngle);
    const stiffness = config.chassis.torsionalStiffness;
    const damping = config.chassis.torsionalDamping;
    this.applyLimits(maxTwist);
    this.joint.configureMotorModel(RAPIER.MotorModel.ForceBased);
    this.joint.setMotorMaxForce(TORSION_MAX_TORQUE);
    // Rest pose is the assembled (untwisted) joint angle.
    this.joint.configureMotorPosition(0, stiffness, damping);

    const qFront = frontBody.rotation();
    const qRear = rearBody.rotation();
    let twist = 0;
    try {
      twist = this.joint.angle();
    } catch {
      twist = relativeTwistAngle(qFront, qRear, axisLocal);
    }
    worldAxisFromBody(qFront, axisLocal, axisWorld);
    const wFront = frontBody.angvel();
    const wRear = rearBody.angvel();
    const twistRate =
      axisWorld.x * (wRear.x - wFront.x) +
      axisWorld.y * (wRear.y - wFront.y) +
      axisWorld.z * (wRear.z - wFront.z);

    this.telemetry = {
      twistAngleRad: twist,
      twistAngleDeg: (twist * 180) / Math.PI,
      maxTwistAngleDeg: (maxTwist * 180) / Math.PI,
      twistRate,
      restoringTorque: -stiffness * twist - damping * twistRate,
    };
  }

  private applyLimits(maxTwistRad: number): void {
    const max = Math.max(0.01, maxTwistRad);
    this.joint.setLimits(-max, max);
  }
}
