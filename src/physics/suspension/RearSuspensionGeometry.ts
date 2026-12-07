import { add, distance, scale, type Vec3 } from './JointHelpers';

/** Rear axle line in rear-chassis local space (X width, Y up, Z forward). */
const AXLE_Z = 0;

export interface RearSuspensionHardpoints {
  upperLinkChassisLeft: Vec3;
  upperLinkAxleLeft: Vec3;
  upperLinkChassisRight: Vec3;
  upperLinkAxleRight: Vec3;
  lowerLinkChassisLeft: Vec3;
  lowerLinkAxleLeft: Vec3;
  lowerLinkChassisRight: Vec3;
  lowerLinkAxleRight: Vec3;
  panhardChassis: Vec3;
  panhardAxle: Vec3;
  coiloverChassisLeft: Vec3;
  coiloverAxleLeft: Vec3;
  coiloverChassisRight: Vec3;
  coiloverAxleRight: Vec3;
  wheelCenterLeft: Vec3;
  wheelCenterRight: Vec3;
}

export function defaultRearHardpoints(): RearSuspensionHardpoints {
  const wheelY = -0.24;
  const wheelX = 0.78;
  /**
   * The links run fore-aft, not across the car: a four-link only locates the
   * axle longitudinally and resists wind-up when its arms are long in Z and
   * the upper/lower pairs are separated in Y.
   */
  const upperZChassis = AXLE_Z + 0.42;
  const upperZAxle = AXLE_Z + 0.02;
  const lowerZChassis = AXLE_Z + 0.48;
  const lowerZAxle = AXLE_Z + 0.02;
  return {
    upperLinkChassisLeft: { x: -0.26, y: 0.14, z: upperZChassis },
    upperLinkAxleLeft: { x: -0.3, y: 0.08, z: upperZAxle },
    upperLinkChassisRight: { x: 0.26, y: 0.14, z: upperZChassis },
    upperLinkAxleRight: { x: 0.3, y: 0.08, z: upperZAxle },
    lowerLinkChassisLeft: { x: -0.38, y: -0.14, z: lowerZChassis },
    lowerLinkAxleLeft: { x: -0.42, y: -0.16, z: lowerZAxle },
    lowerLinkChassisRight: { x: 0.38, y: -0.14, z: lowerZChassis },
    lowerLinkAxleRight: { x: 0.42, y: -0.16, z: lowerZAxle },
    /** Full-width rod keeps lateral motion near-horizontal. */
    panhardChassis: { x: -0.62, y: -0.1, z: AXLE_Z - 0.12 },
    panhardAxle: { x: 0.62, y: -0.1, z: AXLE_Z - 0.12 },
    coiloverChassisLeft: { x: -0.36, y: 0.28, z: AXLE_Z - 0.05 },
    coiloverAxleLeft: { x: -0.68, y: -0.05, z: AXLE_Z - 0.05 },
    coiloverChassisRight: { x: 0.36, y: 0.28, z: AXLE_Z - 0.05 },
    coiloverAxleRight: { x: 0.68, y: -0.05, z: AXLE_Z - 0.05 },
    wheelCenterLeft: { x: -wheelX, y: wheelY, z: AXLE_Z },
    wheelCenterRight: { x: wheelX, y: wheelY, z: AXLE_Z },
  };
}

/** Centred on the axle line: an off-centre mass centre skews ride height. */
export function axleHousingCom(hp: RearSuspensionHardpoints): Vec3 {
  return scale(add(hp.wheelCenterLeft, hp.wheelCenterRight), 0.5);
}

export function linkCom(a: Vec3, b: Vec3): Vec3 {
  return scale(add(a, b), 0.5);
}

export function installedCoiloverLength(a: Vec3, b: Vec3): number {
  return distance(a, b);
}

export function estimateRearMotionRatio(hp: RearSuspensionHardpoints): number {
  const vert = Math.abs(hp.coiloverAxleLeft.y - hp.coiloverChassisLeft.y);
  const wheel = Math.abs(hp.wheelCenterLeft.y - hp.coiloverChassisLeft.y);
  if (wheel < 1e-6) return 1;
  return vert / wheel;
}