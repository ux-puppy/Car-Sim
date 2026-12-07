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

function mapPoint(
  p: Vec3,
  dim: DimensionParams,
  frontAxleZ: number,
  rearAxleZ: number,
  side: 'front' | 'rear',
): Vec3 {
  const xScale = dim.trackWidth / REF_TRACK_WIDTH;
  const yOff = dim.suspensionMountY - REF_SUSPENSION_MOUNT_Y;
  const axleZ = side === 'front' ? frontAxleZ : rearAxleZ;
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
  const m = (p: Vec3) => mapPoint(p, dim, axleZ, 0, 'front');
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
  const m = (p: Vec3) => mapPoint(p, dim, 0, rearAxleZ, 'rear');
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

/** Keeps split front/rear chassis spacing aligned with axle-to-axle distance. */
export function syncWheelbaseToChassis(dim: DimensionParams): void {
  dim.halfSectionLength = dim.wheelbase / 4;
}

export function frontLeftHardpoints(
  dim: DimensionParams,
): FrontCornerHardpoints {
  syncWheelbaseToChassis(dim);
  return mapFront(defaultFrontLeftHardpoints(), dim, dim.axleOffsetZ);
}

/** Same double-wishbone geometry as the front, placed at the rear axle. */
export function rearLeftHardpoints(dim: DimensionParams): FrontCornerHardpoints {
  syncWheelbaseToChassis(dim);
  return mapFront(defaultFrontLeftHardpoints(), dim, -dim.axleOffsetZ);
}

export function rearHardpoints(dim: DimensionParams): RearSuspensionHardpoints {
  syncWheelbaseToChassis(dim);
  const rearAxleZ = -dim.axleOffsetZ;
  return mapRear(defaultRearHardpoints(), dim, rearAxleZ);
}