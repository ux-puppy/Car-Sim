import * as RAPIER from '@dimforge/rapier3d-compat';
import { clamp, degToRad, lerp } from '../utils/MathUtils';

const STEER_INPUT_REF_RAD = degToRad(30);

/** Physical rack stroke (m). Kept separate from `maxSteerAngle`, which only scales driver input. */
export function effectiveRackTravelM(config: VehicleConfig): number {
  return config.steering.rackTravel;
}
import type { VehicleConfig } from './VehicleConfig';
import {
  chassisLocalToWorld,
  worldDirToBodyLocal,
  worldToBodyLocal,
  type Vec3,
} from './suspension/JointHelpers';

const WORLD_X: Vec3 = { x: 1, y: 0, z: 0 };

export interface SteeringTelemetry {
  steerInput: number;
  smoothedInput: number;
  rackPositionMm: number;
  rackTargetMm: number;
  leftSteerAngleDeg: number;
  rightSteerAngleDeg: number;
  ackermannDeg: number;
}

export class SteeringRack {
  readonly body: RAPIER.RigidBody;
  private joint: RAPIER.PrismaticImpulseJoint;
  private chassisBody: RAPIER.RigidBody;
  private anchorChassisLocal: Vec3;
  private initialWorldPos: Vec3;
  private steerInput = 0;
  private smoothedPosition = 0;
  private smoothedInputNorm = 0;

  telemetry: SteeringTelemetry = {
    steerInput: 0,
    smoothedInput: 0,
    rackPositionMm: 0,
    rackTargetMm: 0,
    leftSteerAngleDeg: 0,
    rightSteerAngleDeg: 0,
    ackermannDeg: 0,
  };

  constructor(
    world: RAPIER.World,
    chassisBody: RAPIER.RigidBody,
    config: VehicleConfig,
    rackAnchorChassisLocal: Vec3,
  ) {
    this.chassisBody = chassisBody;
    this.anchorChassisLocal = { ...rackAnchorChassisLocal };

    const ct = chassisBody.translation();
    const cpos = { x: ct.x, y: ct.y, z: ct.z };
    const cr = chassisBody.rotation();
    this.initialWorldPos = chassisLocalToWorld(cpos, cr, rackAnchorChassisLocal);

    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(
          this.initialWorldPos.x,
          this.initialWorldPos.y,
          this.initialWorldPos.z,
        )
        .setCanSleep(false)
        .setLinearDamping(0.05)
        .setAngularDamping(0.5),
    );

    const axisChassis = worldDirToBodyLocal(cr, WORLD_X);
    const anchorRack = { x: 0, y: 0, z: 0 };

    const jd = RAPIER.JointData.prismatic(
      rackAnchorChassisLocal,
      anchorRack,
      axisChassis,
    );
    this.joint = world.createImpulseJoint(
      jd,
      chassisBody,
      this.body,
      true,
    ) as RAPIER.PrismaticImpulseJoint;
    this.joint.setContactsEnabled(false);
    this.joint.setMotorMaxForce(120_000);
    this.applyLimitsAndMotor(config);
  }

  private applyLimitsAndMotor(config: VehicleConfig): void {
    const travel = effectiveRackTravelM(config);
    this.joint.setLimits(-travel, travel);
    this.joint.configureMotorPosition(
      this.smoothedPosition,
      config.steering.motorStiffness,
      config.steering.motorDamping,
    );
  }

  setSteerInput(input: number): void {
    this.steerInput = clamp(input, -1, 1);
  }

  update(dt: number, config: VehicleConfig): void {
    const travel = effectiveRackTravelM(config);
    const sens = config.drivetrain.steeringSensitivity;
    const steerGain = clamp(
      config.drivetrain.maxSteerAngle / STEER_INPUT_REF_RAD,
      0.5,
      1.25,
    );
    const targetNorm = clamp(this.steerInput * sens * steerGain, -1, 1);
    const targetPos = targetNorm * travel;
    const rate = config.steering.steerRate;
    const alpha = clamp(rate * dt, 0, 1);
    this.smoothedPosition = lerp(this.smoothedPosition, targetPos, alpha);
    this.smoothedInputNorm = lerp(this.smoothedInputNorm, targetNorm, alpha);

    this.joint.setLimits(-travel, travel);
    this.joint.configureMotorPosition(
      this.smoothedPosition,
      config.steering.motorStiffness,
      config.steering.motorDamping,
    );

    const positionMm = this.rackOffsetAlongXmm();
    this.telemetry = {
      steerInput: this.steerInput,
      smoothedInput: this.smoothedInputNorm,
      rackPositionMm: positionMm,
      rackTargetMm: targetPos * 1000,
      leftSteerAngleDeg: this.telemetry.leftSteerAngleDeg,
      rightSteerAngleDeg: this.telemetry.rightSteerAngleDeg,
      ackermannDeg: this.telemetry.ackermannDeg,
    };
  }

  /** Rack lateral offset along chassis +X (mm). */
  rackOffsetAlongXmm(): number {
    const ct = this.chassisBody.translation();
    const cr = this.chassisBody.rotation();
    const rt = this.body.translation();
    const rackChassisLocal = worldToBodyLocal(
      { x: ct.x, y: ct.y, z: ct.z },
      cr,
      { x: rt.x, y: rt.y, z: rt.z },
    );
    return (rackChassisLocal.x - this.anchorChassisLocal.x) * 1000;
  }

  setWheelAngles(leftDeg: number, rightDeg: number | null): void {
    const right = rightDeg ?? leftDeg;
    const avg = (leftDeg + right) / 2;
    let ack = 0;
    if (avg > 0.05) {
      ack = Math.abs(right) - Math.abs(leftDeg);
    } else if (avg < -0.05) {
      ack = Math.abs(leftDeg) - Math.abs(right);
    }
    this.telemetry = {
      ...this.telemetry,
      leftSteerAngleDeg: leftDeg,
      rightSteerAngleDeg: right,
      ackermannDeg: ack,
    };
  }

  reset(): void {
    this.steerInput = 0;
    this.smoothedPosition = 0;
    this.smoothedInputNorm = 0;
    const ct = this.chassisBody.translation();
    const cr = this.chassisBody.rotation();
    const worldPos = chassisLocalToWorld(
      { x: ct.x, y: ct.y, z: ct.z },
      cr,
      this.anchorChassisLocal,
    );
    this.body.setTranslation(worldPos, true);
    this.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.telemetry = {
      steerInput: 0,
      smoothedInput: 0,
      rackPositionMm: 0,
      rackTargetMm: 0,
      leftSteerAngleDeg: 0,
      rightSteerAngleDeg: 0,
      ackermannDeg: 0,
    };
  }
}