import * as RAPIER from '@dimforge/rapier3d-compat';
import type { CornerLinkPoints } from './DoubleWishboneCorner';
import {
  chassisLocalToWorld,
  type Vec3,
} from './JointHelpers';
import type { FrontCornerHardpoints } from './SuspensionGeometry';

/** Cosmetic double-wishbone points driven from hub pose (physics uses hub only). */
export function syntheticWishboneLinkPoints(
  chassisBody: RAPIER.RigidBody,
  hp: FrontCornerHardpoints,
  hub: RAPIER.RigidBody,
): CornerLinkPoints {
  const ct = chassisBody.translation();
  const cpos = { x: ct.x, y: ct.y, z: ct.z };
  const cr = chassisBody.rotation();
  const ht = hub.translation();
  const designWheel = chassisLocalToWorld(cpos, cr, hp.wheelCenter);
  const delta: Vec3 = {
    x: ht.x - designWheel.x,
    y: ht.y - designWheel.y,
    z: ht.z - designWheel.z,
  };

  const shift = (local: Vec3): Vec3 => {
    const w = chassisLocalToWorld(cpos, cr, local);
    return { x: w.x + delta.x, y: w.y + delta.y, z: w.z + delta.z };
  };

  const fixed = (local: Vec3): Vec3 =>
    chassisLocalToWorld(cpos, cr, local);

  return {
    upperPivotFront: fixed(hp.upperArmPivotFront),
    upperPivotRear: fixed(hp.upperArmPivotRear),
    upperBall: shift(hp.upperBallJoint),
    lowerPivotFront: fixed(hp.lowerArmPivotFront),
    lowerPivotRear: fixed(hp.lowerArmPivotRear),
    lowerBall: shift(hp.lowerBallJoint),
    coilChassis: fixed(hp.coiloverChassis),
    coilLower: shift(hp.coiloverLowerArm),
    tieRodInner: fixed(hp.tieRodRack),
    tieRodOuter: shift(hp.tieRodUpright),
    wheelCenter: { x: ht.x, y: ht.y, z: ht.z },
  };
}