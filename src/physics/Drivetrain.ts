import type { VehicleInput } from '../input/InputController';
import { normalizeVehicleInput } from '../input/normalizeVehicleInput';
import type { DriveLayout, VehicleConfig } from './VehicleConfig';

const WHEEL_LABELS = ['FL', 'FR', 'RL', 'RR'] as const;

function driveTorqueForWheel(
  layout: DriveLayout,
  wheelIndex: number,
  axleDriveTotal: number,
): number {
  const isFront = wheelIndex < 2;
  switch (layout) {
    case 'fwd':
      return isFront ? axleDriveTotal / 2 : 0;
    case 'rwd':
      return isFront ? 0 : axleDriveTotal / 2;
    case 'awd':
      return axleDriveTotal / 4;
    default:
      return axleDriveTotal / 4;
  }
}

export interface WheelTorqueCommand {
  drive: number;
  brake: number;
}

const GRAVITY_MS2 = 9.81;

/** Passive rolling resistance torque at the tyre (one wheel). */
export function isCoasting(input: VehicleInput): boolean {
  return (
    input.throttle < 0.05 &&
    input.reverse < 0.05 &&
    input.brake < 0.05 &&
    input.handbrake < 0.05
  );
}

export function wheelRollingResistanceTorque(config: VehicleConfig): number {
  const wheelLoadN = (config.dimensions.totalMass * GRAVITY_MS2) / 4;
  return config.tire.rollingResistance * wheelLoadN * config.tire.radius;
}

export function chassisHorizontalSpeedMs(body: {
  linvel: () => { x: number; y: number; z: number };
}): number {
  const v = body.linvel();
  return Math.hypot(v.x, v.z);
}

/** Signed speed along chassis +Z (forward in vehicle frame). */
export function chassisForwardSpeedMs(body: {
  linvel: () => { x: number; y: number; z: number };
  rotation: () => { x: number; y: number; z: number; w: number };
}): number {
  const v = body.linvel();
  const r = body.rotation();
  const fx = 2 * (r.x * r.z + r.w * r.y);
  const fy = 2 * (r.y * r.z - r.w * r.x);
  const fz = 1 - 2 * (r.x * r.x + r.y * r.y);
  return v.x * fx + v.y * fy + v.z * fz;
}

export type ChassisMotionBody = {
  linvel: () => { x: number; y: number; z: number };
  rotation: () => { x: number; y: number; z: number; w: number };
};

/** Use the worst-case horizontal speed and averaged longitudinal speed across split chassis. */
export function chassisMotionForDrivetrain(
  front: ChassisMotionBody,
  rear?: ChassisMotionBody | null,
): { horizontalSpeedMs: number; longSpeedMs: number } {
  const horizontalSpeedMs = Math.max(
    chassisHorizontalSpeedMs(front),
    rear ? chassisHorizontalSpeedMs(rear) : 0,
  );
  const longSpeedMs = rear
    ? (chassisForwardSpeedMs(front) + chassisForwardSpeedMs(rear)) / 2
    : chassisForwardSpeedMs(front);
  return { horizontalSpeedMs, longSpeedMs };
}

export class Drivetrain {
  forward = 1;

  computeWheelTorques(
    input: VehicleInput,
    config: VehicleConfig,
    _chassisMotion?: ChassisMotionBody | null,
    _rearChassis?: ChassisMotionBody | null,
  ): WheelTorqueCommand[] {
    const pedals = normalizeVehicleInput(input);

    const maxDrive = config.drivetrain.maxDriveTorque;
    let drivePedal = 0;
    let direction = this.forward;
    const brake = pedals.brake;

    if (pedals.reverse > 0.05) {
      drivePedal = pedals.reverse;
      // S always drives toward chassis -Z (backward when facing +Z).
      direction = -1;
    } else if (pedals.throttle > 0.05) {
      drivePedal = pedals.throttle;
      direction = 1;
    }

    const axleDriveTotal = maxDrive * drivePedal * direction;
    const layout = config.drivetrain.driveLayout;
    const coasting = isCoasting(pedals);
    const passiveBrake = coasting ? wheelRollingResistanceTorque(config) : 0;
    const serviceBrake = config.drivetrain.maxBrakeTorque * brake + passiveBrake;
    const handbrake =
      config.drivetrain.maxBrakeTorque * pedals.handbrake;

    return WHEEL_LABELS.map((_, i) => ({
      drive: driveTorqueForWheel(layout, i, axleDriveTotal),
      brake: serviceBrake + handbrake,
    }));
  }

  toggleReverse(): void {
    this.forward *= -1;
  }

  resetShiftState(): void {
    this.forward = 1;
  }
}