import {
  add,
  distance,
  scale,
  type Vec3,
} from './JointHelpers';

export interface FrontCornerHardpoints {
  upperArmPivotFront: Vec3;
  upperArmPivotRear: Vec3;
  upperBallJoint: Vec3;
  lowerArmPivotFront: Vec3;
  lowerArmPivotRear: Vec3;
  lowerBallJoint: Vec3;
  coiloverChassis: Vec3;
  coiloverLowerArm: Vec3;
  tieRodUpright: Vec3;
  tieRodRack: Vec3;
  wheelCenter: Vec3;
}

const AXLE_Z = 0.7;

/** Left-front hardpoints in front-chassis local coordinates (X right, Y up, Z forward). */
export function defaultFrontLeftHardpoints(): FrontCornerHardpoints {
  return {
    lowerArmPivotFront: { x: -0.28, y: -0.38, z: AXLE_Z + 0.12 },
    lowerArmPivotRear: { x: -0.28, y: -0.38, z: AXLE_Z - 0.12 },
    lowerBallJoint: { x: -0.72, y: -0.42, z: AXLE_Z },
    upperArmPivotFront: { x: -0.3, y: -0.02, z: AXLE_Z + 0.1 },
    upperArmPivotRear: { x: -0.3, y: -0.02, z: AXLE_Z - 0.1 },
    upperBallJoint: { x: -0.66, y: -0.02, z: AXLE_Z },
    coiloverChassis: { x: -0.34, y: 0.3, z: AXLE_Z },
    coiloverLowerArm: { x: -0.55, y: -0.4, z: AXLE_Z },
    tieRodUpright: { x: -0.74, y: -0.15, z: AXLE_Z + 0.08 },
    tieRodRack: { x: -0.2, y: -0.12, z: AXLE_Z + 0.35 },
    wheelCenter: { x: -0.8, y: -0.22, z: AXLE_Z },
  };
}

export function mirrorHardpoint(p: Vec3): Vec3 {
  return { x: -p.x, y: p.y, z: p.z };
}

export function mirrorFrontHardpoints(
  left: FrontCornerHardpoints,
): FrontCornerHardpoints {
  return {
    upperArmPivotFront: mirrorHardpoint(left.upperArmPivotFront),
    upperArmPivotRear: mirrorHardpoint(left.upperArmPivotRear),
    upperBallJoint: mirrorHardpoint(left.upperBallJoint),
    lowerArmPivotFront: mirrorHardpoint(left.lowerArmPivotFront),
    lowerArmPivotRear: mirrorHardpoint(left.lowerArmPivotRear),
    lowerBallJoint: mirrorHardpoint(left.lowerBallJoint),
    coiloverChassis: mirrorHardpoint(left.coiloverChassis),
    coiloverLowerArm: mirrorHardpoint(left.coiloverLowerArm),
    tieRodUpright: mirrorHardpoint(left.tieRodUpright),
    tieRodRack: mirrorHardpoint(left.tieRodRack),
    wheelCenter: mirrorHardpoint(left.wheelCenter),
  };
}

/** Lever ratio: coilover compression / vertical wheel travel (approximate, X-lever). */
export function estimateMotionRatio(hp: FrontCornerHardpoints): number {
  const innerX = (hp.lowerArmPivotFront.x + hp.lowerArmPivotRear.x) / 2;
  const springTravel = Math.abs(hp.coiloverLowerArm.x - innerX);
  const wheelTravel = Math.abs(hp.wheelCenter.x - innerX);
  if (wheelTravel < 1e-6) return 1;
  return springTravel / wheelTravel;
}

export function upperArmCom(hp: FrontCornerHardpoints): Vec3 {
  return scale(
    add(add(hp.upperArmPivotFront, hp.upperArmPivotRear), hp.upperBallJoint),
    1 / 3,
  );
}

export function lowerArmCom(hp: FrontCornerHardpoints): Vec3 {
  return scale(
    add(
      add(add(hp.lowerArmPivotFront, hp.lowerArmPivotRear), hp.lowerBallJoint),
      hp.coiloverLowerArm,
    ),
    0.25,
  );
}

export function uprightCom(hp: FrontCornerHardpoints): Vec3 {
  return scale(
    add(add(hp.upperBallJoint, hp.lowerBallJoint), hp.wheelCenter),
    1 / 3,
  );
}

export function installedCoiloverLength(hp: FrontCornerHardpoints): number {
  return distance(hp.coiloverChassis, hp.coiloverLowerArm);
}

export interface GeometryValidation {
  ok: boolean;
  messages: string[];
  linkLengths: Record<string, number>;
}

/** At identity chassis pose at origin, check joint anchor consistency. */
export function validateGeometry(
  hp: FrontCornerHardpoints,
  chassisOffset: Vec3 = { x: 0, y: 0, z: 0 },
): GeometryValidation {
  const messages: string[] = [];
  const w = (local: Vec3): Vec3 => ({
    x: chassisOffset.x + local.x,
    y: chassisOffset.y + local.y,
    z: chassisOffset.z + local.z,
  });

  const upperLen = distance(w(hp.upperArmPivotFront), w(hp.upperArmPivotRear));
  const lowerLen = distance(w(hp.lowerArmPivotFront), w(hp.lowerArmPivotRear));
  const kingpin = distance(w(hp.upperBallJoint), w(hp.lowerBallJoint));

  if (upperLen < 0.05) messages.push('Upper arm pivot spread too small');
  if (lowerLen < 0.05) messages.push('Lower arm pivot spread too small');
  if (kingpin < 0.2) messages.push('Kingpin length suspicious');

  return {
    ok: messages.length === 0,
    messages,
    linkLengths: {
      upperPivotSpread: upperLen,
      lowerPivotSpread: lowerLen,
      kingpin: kingpin,
      coiloverInstalled: installedCoiloverLength(hp),
    },
  };
}