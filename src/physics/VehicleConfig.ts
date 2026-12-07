import { degToRad } from '../utils/MathUtils';

export interface VehicleConfigSnapshot {
  tire: TireParams;
  coiloverFront: CoiloverParams;
  coiloverRear: CoiloverParams;
  chassis: ChassisParams;
  drivetrain: DrivetrainParams;
  steering: SteeringParams;
  dimensions: DimensionParams;
}

export interface SteeringParams {
  rackTravel: number;
  rackMass: number;
  motorStiffness: number;
  motorDamping: number;
  steerRate: number;
}

export interface CoiloverParams {
  springStiffness: number;
  damping: number;
  restLength: number;
  preload: number;
  maxCompression: number;
  maxExtension: number;
  bumpStopStiffness: number;
}

export interface TireParams {
  verticalStiffness: number;
  verticalDamping: number;
  radius: number;
  width: number;
  frictionCoefficient: number;
  longitudinalStiffness: number;
  corneringStiffness: number;
  rollingResistance: number;
  relaxationLength: number;
}

export interface ChassisParams {
  torsionalStiffness: number;
  torsionalDamping: number;
  maxTwistAngle: number;
}

export type DriveLayout = 'rwd' | 'fwd' | 'awd';

export interface DrivetrainParams {
  maxDriveTorque: number;
  maxBrakeTorque: number;
  maxSteerAngle: number;
  steeringSensitivity: number;
  wheelRotationalInertia: number;
  /** Which axles receive engine torque (brakes stay on all wheels). */
  driveLayout: DriveLayout;
}

export interface DimensionParams {
  totalMass: number;
  frontMass: number;
  rearMass: number;
  wheelbase: number;
  trackWidth: number;
  halfSectionLength: number;
  suspensionMountY: number;
  axleOffsetZ: number;
}

/** Factory coilover values (shared default for front and rear). */
export function defaultCoiloverParams(): CoiloverParams {
  return {
    springStiffness: 120_000,
    damping: 6_000,
    restLength: 0.796,
    preload: 0,
    maxCompression: 0.12,
    maxExtension: 0.08,
    bumpStopStiffness: 800_000,
  };
}

const defaultCoilover: CoiloverParams = defaultCoiloverParams();

const defaults: VehicleConfigSnapshot = {
  tire: {
    verticalStiffness: 200_000,
    verticalDamping: 5_000,
    radius: 0.35,
    width: 0.22,
    frictionCoefficient: 0.9,
    longitudinalStiffness: 20_000,
    corneringStiffness: 55_000,
    rollingResistance: 0.015,
    relaxationLength: 0.15,
  },
  coiloverFront: { ...defaultCoilover },
  coiloverRear: { ...defaultCoilover },
  chassis: {
    torsionalStiffness: 50_000,
    torsionalDamping: 6_000,
    maxTwistAngle: degToRad(8),
  },
  drivetrain: {
    maxDriveTorque: 2_400,
    maxBrakeTorque: 1_500,
    maxSteerAngle: degToRad(42),
    steeringSensitivity: 1.0,
    wheelRotationalInertia: 1.2,
    driveLayout: 'awd',
  },
  steering: {
    rackTravel: 0.085,
    rackMass: 6,
    motorStiffness: 80_000,
    motorDamping: 4_000,
    steerRate: 6,
  },
  dimensions: {
    totalMass: 1_800,
    frontMass: 990,
    rearMass: 810,
    wheelbase: 2.8,
    trackWidth: 1.6,
    halfSectionLength: 1.4 / 2,
    suspensionMountY: -0.25,
    axleOffsetZ: 0.7,
  },
};

function cloneDefaults(): VehicleConfigSnapshot {
  return JSON.parse(JSON.stringify(defaults)) as VehicleConfigSnapshot;
}

function deepMergeParams(
  base: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const key of Object.keys(patch)) {
    const pv = patch[key];
    if (pv === undefined) continue;
    const bv = base[key];
    if (
      pv &&
      typeof pv === 'object' &&
      !Array.isArray(pv) &&
      bv &&
      typeof bv === 'object' &&
      !Array.isArray(bv)
    ) {
      out[key] = deepMergeParams(
        bv as Record<string, unknown>,
        pv as Record<string, unknown>,
      );
    } else {
      out[key] = pv;
    }
  }
  return out;
}

/** Mutable live config shared between UI and physics. */
export class VehicleConfig {
  private data: VehicleConfigSnapshot;

  constructor() {
    this.data = cloneDefaults();
    this.ensureCoiloverSplit();
  }

  /** Keeps live config valid after HMR from the old single-`coilover` schema. */
  private ensureCoiloverSplit(): void {
    const legacy = this.data as VehicleConfigSnapshot & {
      coilover?: CoiloverParams;
    };
    const fromLegacy = legacy.coilover
      ? { ...legacy.coilover }
      : undefined;
    if (!this.data.coiloverFront) {
      this.data.coiloverFront = fromLegacy
        ? { ...fromLegacy }
        : { ...defaultCoilover };
    }
    if (!this.data.coiloverRear) {
      this.data.coiloverRear = fromLegacy
        ? { ...fromLegacy }
        : { ...this.data.coiloverFront };
    }
    if (legacy.coilover) {
      delete legacy.coilover;
    }
  }

  get tire(): TireParams {
    return this.data.tire;
  }
  get coiloverFront(): CoiloverParams {
    this.ensureCoiloverSplit();
    return this.data.coiloverFront;
  }
  get coiloverRear(): CoiloverParams {
    this.ensureCoiloverSplit();
    return this.data.coiloverRear;
  }
  get chassis(): ChassisParams {
    return this.data.chassis;
  }
  get drivetrain(): DrivetrainParams {
    if (!this.data.drivetrain.driveLayout) {
      this.data.drivetrain.driveLayout = defaults.drivetrain.driveLayout;
    }
    return this.data.drivetrain;
  }
  get steering(): SteeringParams {
    return this.data.steering;
  }
  get dimensions(): DimensionParams {
    return this.data.dimensions;
  }

  reset(): void {
    this.data = cloneDefaults();
    this.ensureCoiloverSplit();
  }

  resetSection(section: keyof VehicleConfigSnapshot): void {
    this.data[section] = JSON.parse(JSON.stringify(defaults[section]));
  }

  getDefaults(): VehicleConfigSnapshot {
    this.ensureCoiloverSplit();
    return cloneDefaults();
  }

  toSnapshot(): VehicleConfigSnapshot {
    this.ensureCoiloverSplit();
    return JSON.parse(JSON.stringify(this.data)) as VehicleConfigSnapshot;
  }

  importSnapshot(raw: Partial<VehicleConfigSnapshot>): void {
    const base = cloneDefaults();
    const merged = deepMergeParams(
      base as unknown as Record<string, unknown>,
      raw as unknown as Record<string, unknown>,
    ) as unknown as VehicleConfigSnapshot;
    this.data = merged;
    this.ensureCoiloverSplit();
  }

  factoryCoiloverFront(): CoiloverParams {
    const snap = cloneDefaults();
    return { ...(snap.coiloverFront ?? defaultCoiloverParams()) };
  }

  factoryCoiloverRear(): CoiloverParams {
    const snap = cloneDefaults();
    return { ...(snap.coiloverRear ?? defaultCoiloverParams()) };
  }
}

export const vehicleConfig = new VehicleConfig();

if (import.meta.hot) {
  import.meta.hot.accept(() => {
    void vehicleConfig.coiloverFront;
    void vehicleConfig.coiloverRear;
  });
}