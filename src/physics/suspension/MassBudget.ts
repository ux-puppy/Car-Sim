import * as RAPIER from '@dimforge/rapier3d-compat';

export const STAGE1_MASSES = {
  chassisStub: 444,
  steeringRack: 6,
  upperArm: 6,
  lowerArm: 10,
  upright: 12,
  hubTire: 32,
} as const;

/** Two-corner front stub: same sprung load per side as stage 1 (450 kg per corner). */
export const STAGE2_MASSES = {
  chassisStub: 894,
  steeringRack: STAGE1_MASSES.steeringRack,
  heaveCarrier: 8,
  upperArm: STAGE1_MASSES.upperArm,
  lowerArm: STAGE1_MASSES.lowerArm,
  upright: STAGE1_MASSES.upright,
  hubTire: STAGE1_MASSES.hubTire,
} as const;

export const STAGE3_MASSES = {
  chassisStub: 810,
  heaveCarrier: 8,
  axleHousing: 48,
  trailingLink: 3.2,
  panhardRod: 3,
  hubTire: STAGE1_MASSES.hubTire,
} as const;

export const TIE_ROD_MASS = 1.5;

/**
 * Simple strut corner. Front uses a steer carrier; rear folds that mass into
 * the knuckle so unsprung mass still matches upright + hub.
 */
export const SIMPLE_CORNER_MASSES = {
  carrier: 6,
  knuckle: 6,
  wheel: STAGE1_MASSES.hubTire,
} as const;

const frontCornerUnsprung =
  STAGE1_MASSES.upperArm +
  STAGE1_MASSES.lowerArm +
  STAGE1_MASSES.upright +
  STAGE1_MASSES.hubTire +
  TIE_ROD_MASS;

/** Sprung chassis bodies; unsprung is separate rigid bodies (total vehicle ≈ 1800 kg). */
export const STAGE4_MASSES = {
  rigCarrier: 4,
  steeringRack: STAGE1_MASSES.steeringRack,
  frontChassis: 990 - frontCornerUnsprung * 2 - STAGE1_MASSES.steeringRack,
  rearChassis: 810 - frontCornerUnsprung * 2,
  frontCornerUnsprung,
} as const;

export function stage4VehicleDynamicMass(): number {
  return (
    STAGE4_MASSES.frontChassis +
    STAGE4_MASSES.rearChassis +
    STAGE4_MASSES.steeringRack +
    frontCornerUnsprung * 4
  );
}

export function applyBodyMass(
  body: RAPIER.RigidBody,
  mass: number,
  comOffset = { x: 0, y: 0, z: 0 },
): void {
  const i = mass * 0.08;
  body.setAdditionalMassProperties(
    mass,
    comOffset,
    { x: i, y: i * 1.5, z: i * 1.2 },
    { x: 0, y: 0, z: 0, w: 1 },
    true,
  );
}

export function benchDynamicMassTotal(): number {
  const m = STAGE1_MASSES;
  return m.chassisStub + m.upperArm + m.lowerArm + m.upright + m.hubTire;
}

export function assertBenchMass(
  expected: number,
  actual: number,
  tolerance = 5,
): void {
  if (Math.abs(actual - expected) > tolerance) {
    console.warn(
      `Bench mass ${actual.toFixed(1)} kg differs from expected ${expected} kg`,
    );
  }
}