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
  /** 0 is a sharp cylinder edge, 1 is a fully rounded shoulder. Rebuilds the collider. */
  shoulderRoundness: number;
  /** Visual multiplier on carcass squash. Does not change the contact force. */
  deformGain: number;
  /** Sidewall bulge as a fraction of the squash. */
  bulgeAmount: number;
  /** Exponent on the contact falloff. Higher keeps the dent under the patch. */
  patchSharpness: number;
  /** Fraction of the tyre radius that stays rigid, toward the bead. */
  beadFraction: number;
  /** Seconds for the visual squash to catch the load. */
  deformResponse: number;
  /** Air pressure in the carcass, kPa. Holds the car in the pressure model. */
  inflationPressure: number;
  /** Exponent on restVolume/volume. 0 holds the set pressure. 1 raises it as the tyre squashes. */
  volumeResponse: number;
  /** Cord stiffness of one carcass beam, N/m. */
  beamStiffness: number;
  /** Damping along one carcass beam, N·s/m. */
  beamDamping: number;
  /** Rigid keeps the hard collider. Soft, full, and pressure simulate the tyre cage. */
  simModel: TyreSimModel;
}

export type TyreSimModel = 'rigid' | 'soft' | 'full' | 'pressure';

/** Cage modes replace the hard wheel contact. The rim stays a rigid body. */
export function tyreSimUsesCage(model: TyreSimModel): boolean {
  return model !== 'rigid';
}

export interface ChassisParams {
  torsionalStiffness: number;
  torsionalDamping: number;
  maxTwistAngle: number;
}

export type DriveLayout = 'rwd' | 'fwd' | 'awd';

export type ShiftMode = 'manual' | 'automatic';

/** Forward ratios stored for the maximum gear count. Unused slots stay at the default. */
export const MAX_FORWARD_GEARS = 6;

/** Six-speed pickup spread: short 1st for crawl, overdrive 6th for highway. */
export const DEFAULT_GEAR_RATIOS = [4.17, 2.34, 1.52, 1.14, 0.86, 0.69];

export interface DrivetrainParams {
  /** Engine torque before the gear ratio. */
  maxDriveTorque: number;
  maxBrakeTorque: number;
  maxSteerAngle: number;
  steeringSensitivity: number;
  wheelRotationalInertia: number;
  /** Which axles receive engine torque (brakes stay on all wheels). */
  driveLayout: DriveLayout;
  /** How many forward ratios are in use (1–6). */
  gearCount: number;
  /** Multiplier on engine torque. Higher ratio is more torque and a lower top speed. */
  gearRatios: number[];
  reverseRatio: number;
  /** Wheel surface speed at gear ratio 1, in km/h. Other gears divide this by their ratio. */
  referenceTopSpeedKmh: number;
  /** Fraction of a gear's top speed over which drive torque fades to zero. */
  limiterFade: number;
  /** Off-throttle drag as a fraction of engine torque, then multiplied by the gear ratio. */
  coastDrag: number;
  /** Scales driven torque after the gear ratio. */
  efficiency: number;
  shiftMode: ShiftMode;
  /** Automatic upshift when speed exceeds this fraction of the current gear's top speed. */
  upshiftFraction: number;
  /** Automatic downshift when speed falls below this fraction of the lower gear's top speed. */
  downshiftFraction: number;
}

export interface DimensionParams {
  totalMass: number;
  frontMass: number;
  rearMass: number;
  /** Cuboid length along vehicle +Z (m). Independent of axle spacing. */
  bodyLength: number;
  /** Cuboid width along vehicle +X (m). Independent of track. */
  bodyWidth: number;
  /** Cuboid height along vehicle +Y (m). */
  bodyHeight: number;
  /** Front axle distance forward of the body split (m). */
  frontAxleZ: number;
  /** Rear axle distance rearward of the body split (m). */
  rearAxleZ: number;
  /** Derived: frontAxleZ + rearAxleZ. */
  wheelbase: number;
  trackWidth: number;
  /** Derived: bodyLength / 4. Each chassis half is 2× this long. */
  halfSectionLength: number;
  suspensionMountY: number;
  /** Derived: front axle Z in the front-body frame. */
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
    shoulderRoundness: 0.45,
    deformGain: 6,
    bulgeAmount: 0.45,
    patchSharpness: 4,
    beadFraction: 0.55,
    deformResponse: 0.06,
    inflationPressure: 220,
    volumeResponse: 1,
    beamStiffness: 20_000,
    beamDamping: 20,
    simModel: 'rigid',
  },
  coiloverFront: { ...defaultCoilover },
  coiloverRear: { ...defaultCoilover },
  chassis: {
    torsionalStiffness: 50_000,
    torsionalDamping: 6_000,
    maxTwistAngle: degToRad(8),
  },
  drivetrain: {
    /** ~3.5–5.0 L petrol V6/V8 pickup peak torque. */
    maxDriveTorque: 650,
    maxBrakeTorque: 2_200,
    maxSteerAngle: degToRad(32),
    steeringSensitivity: 0.75,
    wheelRotationalInertia: 2.0,
    driveLayout: 'rwd',
    gearCount: 6,
    gearRatios: [...DEFAULT_GEAR_RATIOS],
    reverseRatio: 3.2,
    /** At ratio 1. 6th (0.69) caps around 174 km/h; 4th is ~105 km/h. */
    referenceTopSpeedKmh: 120,
    limiterFade: 0.15,
    coastDrag: 0.22,
    efficiency: 0.88,
    shiftMode: 'automatic',
    upshiftFraction: 0.84,
    downshiftFraction: 0.42,
  },
  steering: {
    rackTravel: 0.07,
    rackMass: 6,
    motorStiffness: 80_000,
    motorDamping: 4_000,
    steerRate: 6,
  },
  dimensions: {
    totalMass: 1_800,
    frontMass: 990,
    rearMass: 810,
    bodyLength: 2.8,
    bodyWidth: 1.76,
    bodyHeight: 0.9,
    frontAxleZ: 1.4,
    rearAxleZ: 1.4,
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

function hydrateLegacyDimensions(d: Partial<DimensionParams>): void {
  const wheelbase =
    typeof d.wheelbase === 'number' && d.wheelbase > 0.5 ? d.wheelbase : 2.8;
  if (typeof d.bodyLength !== 'number') {
    d.bodyLength =
      typeof d.halfSectionLength === 'number' && d.halfSectionLength > 0
        ? d.halfSectionLength * 4
        : wheelbase;
  }
  if (typeof d.bodyWidth !== 'number') {
    d.bodyWidth =
      typeof d.trackWidth === 'number' && d.trackWidth > 0
        ? d.trackWidth * 1.1
        : 1.76;
  }
  if (typeof d.bodyHeight !== 'number') {
    d.bodyHeight = 0.9;
  }
  if (typeof d.frontAxleZ !== 'number') {
    d.frontAxleZ =
      typeof d.halfSectionLength === 'number' && typeof d.axleOffsetZ === 'number'
        ? d.halfSectionLength + d.axleOffsetZ
        : wheelbase / 2;
  }
  if (typeof d.rearAxleZ !== 'number') {
    d.rearAxleZ = d.frontAxleZ;
  }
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
    this.ensureDimensions();
  }

  /** Fills gearbox fields missing from an older saved vehicle. */
  private ensureDrivetrain(): DrivetrainParams {
    const d = this.data.drivetrain;
    const factory = defaults.drivetrain;
    if (!d.driveLayout) d.driveLayout = factory.driveLayout;
    if (typeof d.gearCount !== 'number' || !Number.isFinite(d.gearCount)) {
      d.gearCount = factory.gearCount;
    }
    d.gearCount = Math.max(1, Math.min(MAX_FORWARD_GEARS, Math.round(d.gearCount)));
    const stored = Array.isArray(d.gearRatios) ? d.gearRatios : [];
    if (stored.length !== MAX_FORWARD_GEARS) {
      const next = [...factory.gearRatios];
      for (let i = 0; i < Math.min(MAX_FORWARD_GEARS, stored.length); i++) {
        const ratio = stored[i];
        if (typeof ratio === 'number' && Number.isFinite(ratio) && ratio > 0) {
          next[i] = ratio;
        }
      }
      d.gearRatios = next;
    }
    if (typeof d.reverseRatio !== 'number' || !(d.reverseRatio > 0)) {
      d.reverseRatio = factory.reverseRatio;
    }
    if (typeof d.referenceTopSpeedKmh !== 'number') {
      d.referenceTopSpeedKmh = factory.referenceTopSpeedKmh;
    }
    if (typeof d.limiterFade !== 'number') d.limiterFade = factory.limiterFade;
    if (typeof d.coastDrag !== 'number') d.coastDrag = factory.coastDrag;
    if (typeof d.efficiency !== 'number') d.efficiency = factory.efficiency;
    if (d.shiftMode !== 'manual' && d.shiftMode !== 'automatic') {
      d.shiftMode = factory.shiftMode;
    }
    if (typeof d.upshiftFraction !== 'number') d.upshiftFraction = factory.upshiftFraction;
    if (typeof d.downshiftFraction !== 'number') {
      d.downshiftFraction = factory.downshiftFraction;
    }
    return d;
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

  /** Fills body / axle fields missing from older saved vehicles. */
  private ensureDimensions(): void {
    const d = this.data.dimensions;
    const factory = defaults.dimensions;
    const wheelbase =
      typeof d.wheelbase === 'number' && d.wheelbase > 0.5
        ? d.wheelbase
        : factory.wheelbase;
    if (typeof d.bodyLength !== 'number' || !(d.bodyLength > 0)) {
      d.bodyLength =
        typeof d.halfSectionLength === 'number' && d.halfSectionLength > 0
          ? d.halfSectionLength * 4
          : factory.bodyLength;
    }
    if (typeof d.bodyWidth !== 'number' || !(d.bodyWidth > 0)) {
      d.bodyWidth =
        typeof d.trackWidth === 'number' && d.trackWidth > 0
          ? d.trackWidth * 1.1
          : factory.bodyWidth;
    }
    if (typeof d.bodyHeight !== 'number' || !(d.bodyHeight > 0)) {
      d.bodyHeight = factory.bodyHeight;
    }
    if (typeof d.frontAxleZ !== 'number' || !(d.frontAxleZ > 0)) {
      d.frontAxleZ =
        typeof d.halfSectionLength === 'number' &&
        typeof d.axleOffsetZ === 'number'
          ? d.halfSectionLength + d.axleOffsetZ
          : wheelbase / 2;
    }
    if (typeof d.rearAxleZ !== 'number' || !(d.rearAxleZ > 0)) {
      d.rearAxleZ = d.frontAxleZ;
    }
    d.halfSectionLength = d.bodyLength / 4;
    d.wheelbase = d.frontAxleZ + d.rearAxleZ;
    d.axleOffsetZ = d.frontAxleZ - d.halfSectionLength;
  }

  /** Fills visual and shoulder fields missing from an older saved tyre. */
  private ensureTire(): TireParams {
    const t = this.data.tire;
    const factory = defaults.tire;
    if (typeof t.shoulderRoundness !== 'number') t.shoulderRoundness = factory.shoulderRoundness;
    if (typeof t.deformGain !== 'number') t.deformGain = factory.deformGain;
    if (typeof t.bulgeAmount !== 'number') t.bulgeAmount = factory.bulgeAmount;
    if (typeof t.patchSharpness !== 'number') t.patchSharpness = factory.patchSharpness;
    if (typeof t.beadFraction !== 'number') t.beadFraction = factory.beadFraction;
    if (typeof t.deformResponse !== 'number') t.deformResponse = factory.deformResponse;
    if (typeof t.inflationPressure !== 'number') t.inflationPressure = factory.inflationPressure;
    if (typeof t.volumeResponse !== 'number') t.volumeResponse = factory.volumeResponse;
    if (typeof t.beamStiffness !== 'number') t.beamStiffness = factory.beamStiffness;
    if (typeof t.beamDamping !== 'number') t.beamDamping = factory.beamDamping;
    if (
      t.simModel !== 'rigid' &&
      t.simModel !== 'soft' &&
      t.simModel !== 'full' &&
      t.simModel !== 'pressure'
    ) {
      t.simModel = factory.simModel;
    }
    return t;
  }

  get tire(): TireParams {
    return this.ensureTire();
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
    return this.ensureDrivetrain();
  }
  get steering(): SteeringParams {
    return this.data.steering;
  }
  get dimensions(): DimensionParams {
    this.ensureDimensions();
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
    this.ensureTire();
    this.ensureCoiloverSplit();
    this.ensureDimensions();
    return JSON.parse(JSON.stringify(this.data)) as VehicleConfigSnapshot;
  }

  importSnapshot(raw: Partial<VehicleConfigSnapshot>): void {
    const patch = JSON.parse(JSON.stringify(raw)) as Partial<VehicleConfigSnapshot> & {
      dimensions?: Partial<DimensionParams>;
    };
    if (patch.dimensions) {
      hydrateLegacyDimensions(patch.dimensions);
    }
    const base = cloneDefaults();
    const merged = deepMergeParams(
      base as unknown as Record<string, unknown>,
      patch as unknown as Record<string, unknown>,
    ) as unknown as VehicleConfigSnapshot;
    this.data = merged;
    this.ensureCoiloverSplit();
    this.ensureDimensions();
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