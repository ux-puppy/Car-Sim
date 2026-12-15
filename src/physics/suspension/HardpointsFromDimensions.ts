import type { DimensionParams } from '../VehicleConfig';
import type { Vec3 } from './JointHelpers';
import {
  defaultFrontLeftHardpoints,
  type FrontCornerHardpoints,
} from './SuspensionGeometry';
import {
  defaultRearHardpoints,
  type RearSuspensionHardpoints,
} from './RearSuspensionGeometry';

const REF_TRACK_WIDTH = 1.6;
const REF_SUSPENSION_MOUNT_Y = -0.25;
const REF_FRONT_AXLE_Z = 0.7;

export function syncLayoutDimensions(dim: DimensionParams): void {
  dim.bodyLength = Math.max(0.8, dim.bodyLength);
  dim.bodyWidth = Math.max(0.4, dim.bodyWidth);
  dim.bodyHeight = Math.max(0.2, dim.bodyHeight);
  dim.frontAxleZ = Math.max(0.3, dim.frontAxleZ);
  dim.rearAxleZ = Math.max(0.3, dim.rearAxleZ);
  dim.halfSectionLength = dim.bodyLength / 4;
  dim.wheelbase = dim.frontAxleZ + dim.rearAxleZ;
  dim.axleOffsetZ = dim.frontAxleZ - dim.halfSectionLength;
}

/** Front axle Z in the front chassis local frame. */
export function frontAxleLocalZ(dim: DimensionParams): number {
  return dim.frontAxleZ - dim.halfSectionLength;
}

/** Rear axle Z in the rear chassis local frame. */
export function rearAxleLocalZ(dim: DimensionParams): number {
  return -dim.rearAxleZ + dim.halfSectionLength;
}

export function chassisHalfExtents(dim: DimensionParams): {
  halfW: number;
  halfH: number;
  halfLen: number;
} {
  return {
    halfW: dim.bodyWidth / 2,
    halfH: dim.bodyHeight / 2,
    halfLen: dim.bodyLength / 4,
  };
}

function mapPoint(
  p: Vec3,
  dim: DimensionParams,
  axleZ: number,
  side: 'front' | 'rear',
): Vec3 {
  const xScale = dim.trackWidth / REF_TRACK_WIDTH;
  const yOff = dim.suspensionMountY - REF_SUSPENSION_MOUNT_Y;
  const refAxleZ = side === 'front' ? REF_FRONT_AXLE_Z : 0;
  return {
    x: p.x * xScale,
    y: p.y + yOff,
    z: p.z + (axleZ - refAxleZ),
  };
}

function mapFront(
  base: FrontCornerHardpoints,
  dim: DimensionParams,
  axleZ: number,
): FrontCornerHardpoints {
  const m = (p: Vec3) => mapPoint(p, dim, axleZ, 'front');
  return {
    lowerArmPivotFront: m(base.lowerArmPivotFront),
    lowerArmPivotRear: m(base.lowerArmPivotRear),
    lowerBallJoint: m(base.lowerBallJoint),
    upperArmPivotFront: m(base.upperArmPivotFront),
    upperArmPivotRear: m(base.upperArmPivotRear),
    upperBallJoint: m(base.upperBallJoint),
    coiloverChassis: m(base.coiloverChassis),
    coiloverLowerArm: m(base.coiloverLowerArm),
    tieRodUpright: m(base.tieRodUpright),
    tieRodRack: m(base.tieRodRack),
    wheelCenter: m(base.wheelCenter),
  };
}

function mapRear(
  base: RearSuspensionHardpoints,
  dim: DimensionParams,
  rearAxleZ: number,
): RearSuspensionHardpoints {
  const m = (p: Vec3) => mapPoint(p, dim, rearAxleZ, 'rear');
  return {
    upperLinkChassisLeft: m(base.upperLinkChassisLeft),
    upperLinkAxleLeft: m(base.upperLinkAxleLeft),
    upperLinkChassisRight: m(base.upperLinkChassisRight),
    upperLinkAxleRight: m(base.upperLinkAxleRight),
    lowerLinkChassisLeft: m(base.lowerLinkChassisLeft),
    lowerLinkAxleLeft: m(base.lowerLinkAxleLeft),
    lowerLinkChassisRight: m(base.lowerLinkChassisRight),
    lowerLinkAxleRight: m(base.lowerLinkAxleRight),
    panhardChassis: m(base.panhardChassis),
    panhardAxle: m(base.panhardAxle),
    coiloverChassisLeft: m(base.coiloverChassisLeft),
    coiloverAxleLeft: m(base.coiloverAxleLeft),
    coiloverChassisRight: m(base.coiloverChassisRight),
    coiloverAxleRight: m(base.coiloverAxleRight),
    wheelCenterLeft: m(base.wheelCenterLeft),
    wheelCenterRight: m(base.wheelCenterRight),
  };
}

/** @deprecated Use syncLayoutDimensions. */
export function syncWheelbaseToChassis(dim: DimensionParams): void {
  syncLayoutDimensions(dim);
}

export function frontLeftHardpoints(
  dim: DimensionParams,
): FrontCornerHardpoints {
  syncLayoutDimensions(dim);
  return mapFront(defaultFrontLeftHardpoints(), dim, frontAxleLocalZ(dim));
}

/** Same double-wishbone geometry as the front, placed at the rear axle. */
export function rearLeftHardpoints(dim: DimensionParams): FrontCornerHardpoints {
  syncLayoutDimensions(dim);
  return mapFront(defaultFrontLeftHardpoints(), dim, rearAxleLocalZ(dim));
}

export function rearHardpoints(dim: DimensionParams): RearSuspensionHardpoints {
  syncLayoutDimensions(dim);
  return mapRear(defaultRearHardpoints(), dim, rearAxleLocalZ(dim));
}
