import type { VehicleInput } from '../input/InputController';
import { normalizeVehicleInput } from '../input/normalizeVehicleInput';
import type { DriveLayout, DrivetrainParams, VehicleConfig } from './VehicleConfig';

const WHEEL_LABELS = ['FL', 'FR', 'RL', 'RR'] as const;

function isDrivenWheel(layout: DriveLayout, wheelIndex: number): boolean {
  const isFront = wheelIndex < 2;
  if (layout === 'fwd') return isFront;
  if (layout === 'rwd') return !isFront;
  return true;
}

function drivenWheelSpeedsMs(
  layout: DriveLayout,
  wheelSpeedMs: (index: number) => number,
): number[] {
  const speeds: number[] = [];
  for (let i = 0; i < 4; i++) {
    if (isDrivenWheel(layout, i)) speeds.push(wheelSpeedMs(i));
  }
  return speeds;
}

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

export function isCoasting(input: VehicleInput): boolean {
  return (
    input.throttle < 0.05 &&
    input.reverse < 0.05 &&
    input.brake < 0.05 &&
    input.handbrake < 0.05
  );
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

export interface GearDescription {
  /** 1-based forward gear, or -1 in reverse. */
  gearForward: number;
  label: string;
  limitKmh: number;
}

/** Hub ω samples in FL, FR, RL, RR order (missing corners stay 0). */
export function hubOmegasFromCorners(
  corners: readonly { telemetry: { hubOmega: number } }[],
  commandOffset = 0,
): number[] {
  const out = [0, 0, 0, 0];
  for (let i = 0; i < corners.length; i++) {
    const slot = commandOffset + i;
    if (slot >= 0 && slot < 4) {
      out[slot] = corners[i]!.telemetry.hubOmega;
    }
  }
  return out;
}

export function gearTopSpeedKmh(ratio: number, params: DrivetrainParams): number {
  const safeRatio = Math.max(0.05, ratio);
  return params.referenceTopSpeedKmh / safeRatio;
}

function activeGearRatio(drivetrain: Drivetrain, params: DrivetrainParams): number {
  if (drivetrain.forward < 0) return Math.max(0.05, params.reverseRatio);
  const index = Math.max(0, Math.min(params.gearCount - 1, drivetrain.gear));
  return Math.max(0.05, params.gearRatios[index] ?? 1);
}

/** 1 at the start of the fade band, 0 at the gear's top speed. */
function limiterScale(speedInDriveDirMs: number, topSpeedMs: number, fade: number): number {
  if (!(topSpeedMs > 0)) return 1;
  const band = Math.max(0.2, topSpeedMs * Math.max(0, fade));
  const start = topSpeedMs - band;
  if (speedInDriveDirMs <= start) return 1;
  if (speedInDriveDirMs >= topSpeedMs) return 0;
  const t = (speedInDriveDirMs - start) / band;
  const smooth = t * t * (3 - 2 * t);
  return 1 - smooth;
}

export class Drivetrain {
  /** +1 forward gears, -1 reverse. */
  forward = 1;
  /** 0-based index into the forward ratios. */
  gear = 0;

  /** Q/E and R. Call once per input poll so a held edge does not repeat every physics step. */
  consumeShiftInput(input: VehicleInput, config: VehicleConfig): void {
    const pedals = normalizeVehicleInput(input);
    const params = config.drivetrain;
    if (pedals.toggleReverse) this.forward *= -1;
    const last = Math.max(0, params.gearCount - 1);
    if (pedals.shiftUp) this.gear = Math.min(this.gear + 1, last);
    if (pedals.shiftDown) this.gear = Math.max(this.gear - 1, 0);
    this.gear = Math.min(this.gear, last);
  }

  describeGear(config: VehicleConfig): GearDescription {
    const params = config.drivetrain;
    if (this.forward < 0) {
      return {
        gearForward: -1,
        label: 'R',
        limitKmh: gearTopSpeedKmh(params.reverseRatio, params),
      };
    }
    const index = Math.max(0, Math.min(params.gearCount - 1, this.gear));
    return {
      gearForward: index + 1,
      label: String(index + 1),
      limitKmh: gearTopSpeedKmh(params.gearRatios[index] ?? 1, params),
    };
  }

  computeWheelTorques(
    input: VehicleInput,
    config: VehicleConfig,
    _chassisMotion?: ChassisMotionBody | null,
    _rearChassis?: ChassisMotionBody | null,
    wheelOmegasRadS: readonly number[] = [],
  ): WheelTorqueCommand[] {
    const pedals = normalizeVehicleInput(input);
    const params = config.drivetrain;
    const radius = Math.max(0.05, config.tire.radius);
    const layout = params.driveLayout;
    const wheelSpeedMs = (index: number) =>
      (wheelOmegasRadS[index] ?? 0) * radius;

    this.autoShift(drivenWheelSpeedsMs(layout, wheelSpeedMs), params);

    let drivePedal = 0;
    let direction = 1;
    let ratio = activeGearRatio(this, params);
    if (pedals.reverse > 0.05) {
      drivePedal = pedals.reverse;
      direction = -1;
      ratio = Math.max(0.05, params.reverseRatio);
    } else if (pedals.throttle > 0.05) {
      drivePedal = pedals.throttle;
      if (this.forward < 0) {
        direction = -1;
        ratio = Math.max(0.05, params.reverseRatio);
      } else {
        direction = 1;
      }
    }
    const efficiency = Math.max(0, params.efficiency);
    const axleDriveTotal =
      params.maxDriveTorque * ratio * efficiency * drivePedal * direction;
    const topMs = gearTopSpeedKmh(ratio, params) / 3.6;

    const serviceBrake = params.maxBrakeTorque * pedals.brake;
    const handbrake = params.maxBrakeTorque * pedals.handbrake;
    const coastDragNm =
      drivePedal <= 0.05
        ? params.maxDriveTorque *
          Math.max(0, params.coastDrag) *
          activeGearRatio(this, params) *
          efficiency
        : 0;

    return WHEEL_LABELS.map((_, i) => {
      let drive = driveTorqueForWheel(layout, i, axleDriveTotal);
      const surfaceMs = wheelSpeedMs(i);
      if (drivePedal > 0.05) {
        drive *= limiterScale(Math.abs(surfaceMs), topMs, params.limiterFade);
      } else if (
        coastDragNm > 0 &&
        isDrivenWheel(layout, i) &&
        Math.abs(surfaceMs) > 0.3
      ) {
        drive += coastDragNm * (surfaceMs > 0 ? -1 : 1);
      }
      return {
        drive,
        brake: serviceBrake + handbrake,
      };
    });
  }

  toggleReverse(): void {
    this.forward *= -1;
  }

  resetShiftState(): void {
    this.forward = 1;
    this.gear = 0;
  }

  private autoShift(drivenSpeedsMs: number[], params: DrivetrainParams): void {
    if (params.shiftMode !== 'automatic' || this.forward < 0) return;
    const last = Math.max(0, params.gearCount - 1);
    this.gear = Math.max(0, Math.min(last, this.gear));
    if (drivenSpeedsMs.length === 0) return;
    let fastest = 0;
    let slowest = Infinity;
    for (const v of drivenSpeedsMs) {
      const abs = Math.abs(v);
      if (abs > fastest) fastest = abs;
      if (abs < slowest) slowest = abs;
    }
    const ratio = Math.max(0.05, params.gearRatios[this.gear] ?? 1);
    const topMs = gearTopSpeedKmh(ratio, params) / 3.6;
    if (this.gear < last && fastest > topMs * params.upshiftFraction) {
      this.gear += 1;
      return;
    }
    if (this.gear > 0) {
      const lowerRatio = Math.max(0.05, params.gearRatios[this.gear - 1] ?? 1);
      const lowerTopMs = gearTopSpeedKmh(lowerRatio, params) / 3.6;
      if (slowest < lowerTopMs * params.downshiftFraction) this.gear -= 1;
    }
  }
}