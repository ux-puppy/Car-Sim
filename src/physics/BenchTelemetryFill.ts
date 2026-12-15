import * as RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { TelemetryBuffer } from '../telemetry/Telemetry';
import type { IWheelCorner } from './suspension/WheelCorner';
import type { RollingRoad } from './road/RollingRoad';
import type { ChassisTorsion } from './ChassisTorsion';
import type { VehicleConfig } from './VehicleConfig';
import type { SteeringRack } from './SteeringRack';
import type { DrivingTelemetry } from '../telemetry/Telemetry';
import { rearAxleTelemetryFromCorners } from './rearAxleTelemetryFromCorners';

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();

function chassisHorizontalSpeedKmh(body: RAPIER.RigidBody): {
  speedKmh: number;
  longVelocity: number;
  latVelocity: number;
} {
  const lv = body.linvel();
  const r = body.rotation();
  _q.set(r.x, r.y, r.z, r.w).normalize();
  _v.set(lv.x, lv.y, lv.z).applyQuaternion(_q.clone().invert());
  const horiz = Math.hypot(lv.x, lv.z);
  return {
    speedKmh: horiz * 3.6,
    longVelocity: _v.z,
    latVelocity: _v.x,
  };
}

function bodyPitchRollDeg(body: RAPIER.RigidBody): {
  pitchDeg: number;
  rollDeg: number;
} {
  const r = body.rotation();
  _q.set(r.x, r.y, r.z, r.w);
  _e.setFromQuaternion(_q, 'ZYX');
  return {
    pitchDeg: (_e.x * 180) / Math.PI,
    rollDeg: (_e.z * 180) / Math.PI,
  };
}

export function stubRollDeg(stub: RAPIER.RigidBody): number {
  const r = stub.rotation();
  _q.set(r.x, r.y, r.z, r.w);
  _e.setFromQuaternion(_q, 'ZYX');
  return (_e.z * 180) / Math.PI;
}

export function fillBenchTelemetry(
  telemetry: TelemetryBuffer,
  stub: RAPIER.RigidBody,
  corners: IWheelCorner[],
  cornerLabels: readonly string[],
  roads: RollingRoad[],
  roadHeights: number[],
  vehicleMass: number,
  config: VehicleConfig,
  steeringRack: SteeringRack | null = null,
): void {
  const stubT = stub.translation();
  telemetry.snapshot.mode = 'bench';
  telemetry.snapshot.corners = corners.map((c, i) => ({
    label: cornerLabels[i] ?? `Corner ${i + 1}`,
    state: { ...c.telemetry },
  }));

  const loads = corners.map((c) =>
    c.telemetry.springForce > 0
      ? Math.abs(c.telemetry.springForce) * c.telemetry.motionRatio
      : 0,
  );
  telemetry.snapshot.bench = {
    chassisStubY: stubT.y,
    roadHeights: [...roadHeights],
    validationLoadN: loads.reduce((a, b) => a + b, 0),
    stubRollDeg: stubRollDeg(stub),
  };

  const road0 = roads[0];
  const avgHubOmega =
    corners.length > 0
      ? corners.reduce((s, c) => s + c.telemetry.hubOmega, 0) / corners.length
      : 0;
  const roadSpeed = road0?.speed ?? 0;
  const wheelSpeed = avgHubOmega * config.tire.radius;
  telemetry.snapshot.road = road0
    ? {
        speedKmh: roadSpeed * 3.6,
        wheelSpeedKmh: wheelSpeed * 3.6,
        slipRatio:
          Math.abs(roadSpeed) > 0.5
            ? (wheelSpeed - roadSpeed) / Math.abs(roadSpeed)
            : 0,
        distance: road0.distance,
        surfaceHeightMm: road0.heightUnderWheel() * 1000,
      }
    : null;

  telemetry.snapshot.vehicle = {
    speedKmh: 0,
    mass: vehicleMass,
    longVelocity: 0,
    latVelocity: 0,
    steerAngleDeg: 0,
  };
  telemetry.snapshot.chassis = {
    frontPitchDeg: 0,
    frontRollDeg: 0,
    rearPitchDeg: 0,
    rearRollDeg: 0,
    stubPitchDeg: 0,
    stubRollDeg: stubRollDeg(stub),
  };
  telemetry.snapshot.torsion = {
    twistAngleRad: 0,
    twistAngleDeg: 0,
    maxTwistAngleDeg: 8,
    twistRate: 0,
    restoringTorque: 0,
  };
  telemetry.snapshot.steering = steeringRack
    ? { ...steeringRack.telemetry }
    : null;

  const rearBenchPair =
    corners.length >= 2 &&
    (cornerLabels[0]?.toLowerCase().includes('rear') ?? false);
  telemetry.snapshot.rearAxle = rearBenchPair
    ? rearAxleTelemetryFromCorners(
        corners[0].telemetry,
        corners[1].telemetry,
        stubRollDeg(stub),
      )
    : null;

  if (corners.length > 0) {
    telemetry.pushTravelSample(corners[0].telemetry.wheelTravelMm);
    telemetry.pushWheelOmegaSample(corners.map((c) => c.telemetry.hubOmega));
  }
}

export function fillVehicleTelemetry(
  telemetry: TelemetryBuffer,
  frontChassis: RAPIER.RigidBody,
  rearChassis: RAPIER.RigidBody,
  torsion: ChassisTorsion,
  corners: IWheelCorner[],
  cornerLabels: readonly string[],
  roads: RollingRoad[],
  roadHeights: number[],
  vehicleMass: number,
  config: VehicleConfig,
  steeringRack: SteeringRack | null = null,
  driving: DrivingTelemetry | null = null,
): void {
  const frontT = frontChassis.translation();
  const frontOri = bodyPitchRollDeg(frontChassis);
  const rearOri = bodyPitchRollDeg(rearChassis);

  telemetry.snapshot.mode = 'vehicle';
  telemetry.snapshot.corners = corners.map((c, i) => ({
    label: cornerLabels[i] ?? `Corner ${i + 1}`,
    state: { ...c.telemetry },
  }));
  telemetry.snapshot.rearAxle =
    corners.length >= 4
      ? rearAxleTelemetryFromCorners(
          corners[2].telemetry,
          corners[3].telemetry,
          rearOri.rollDeg,
        )
      : null;

  const loads = corners.map((c) =>
    c.telemetry.springForce > 0
      ? Math.abs(c.telemetry.springForce) * c.telemetry.motionRatio
      : 0,
  );

  telemetry.snapshot.bench = {
    chassisStubY: frontT.y,
    roadHeights: [...roadHeights],
    validationLoadN: loads.reduce((a, b) => a + b, 0),
    stubRollDeg: frontOri.rollDeg,
  };

  const hubOmega =
    corners.reduce((s, c) => s + c.telemetry.hubOmega, 0) /
    Math.max(1, corners.length);
  const road0 = roads[0];
  const roadSpeed = road0?.speed ?? 0;
  const wheelSpeed = hubOmega * config.tire.radius;
  telemetry.snapshot.road = road0
    ? {
        speedKmh: roadSpeed * 3.6,
        wheelSpeedKmh: wheelSpeed * 3.6,
        slipRatio:
          Math.abs(roadSpeed) > 0.5
            ? (wheelSpeed - roadSpeed) / Math.abs(roadSpeed)
            : 0,
        distance: road0.distance,
        surfaceHeightMm: road0.heightUnderWheel() * 1000,
      }
    : null;

  const vel = chassisHorizontalSpeedKmh(frontChassis);
  telemetry.snapshot.vehicle = {
    speedKmh: vel.speedKmh,
    mass: vehicleMass,
    longVelocity: vel.longVelocity,
    latVelocity: vel.latVelocity,
    steerAngleDeg: steeringRack?.telemetry.smoothedInput ?? 0,
  };
  telemetry.snapshot.chassis = {
    frontPitchDeg: frontOri.pitchDeg,
    frontRollDeg: frontOri.rollDeg,
    rearPitchDeg: rearOri.pitchDeg,
    rearRollDeg: rearOri.rollDeg,
    stubPitchDeg: frontOri.pitchDeg,
    stubRollDeg: frontOri.rollDeg,
  };
  telemetry.snapshot.torsion = { ...torsion.telemetry };
  telemetry.snapshot.steering = steeringRack
    ? { ...steeringRack.telemetry }
    : null;
  telemetry.snapshot.driving = driving ? { ...driving } : null;

  if (corners.length > 0) {
    telemetry.pushTravelSample(corners[0].telemetry.wheelTravelMm);
    telemetry.pushWheelOmegaSample(corners.map((c) => c.telemetry.hubOmega));
  }
}