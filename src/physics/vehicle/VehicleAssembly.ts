import * as RAPIER from '@dimforge/rapier3d-compat';
import type { VehicleConfig } from '../VehicleConfig';
import { createChassisBodies } from '../Chassis';
import { ChassisTorsion } from '../ChassisTorsion';
import { SteeringRack } from '../SteeringRack';
import { createWheelCorner } from '../suspension/createWheelCorner';
import type { IWheelCorner } from '../suspension/WheelCorner';
import {
  estimateMotionRatio,
  installedCoiloverLength,
  mirrorFrontHardpoints,
  type FrontCornerHardpoints,
} from '../suspension/SuspensionGeometry';
import {
  frontLeftHardpoints,
  rearLeftHardpoints,
} from '../suspension/HardpointsFromDimensions';
import { applyBodyMass, STAGE4_MASSES } from '../suspension/MassBudget';
import { restLengthForStaticLoad } from '../suspension/CoiloverRestLength';

const GRAVITY_N = 9.81;

export interface VehicleAssembly {
  frontChassis: RAPIER.RigidBody;
  rearChassis: RAPIER.RigidBody;
  torsion: ChassisTorsion;
  steeringRack: SteeringRack;
  corners: [IWheelCorner, IWheelCorner, IWheelCorner, IWheelCorner];
  frontHp: FrontCornerHardpoints;
}

export function chassisBodyCenterYForWheelOnGround(
  config: VehicleConfig,
  hp: FrontCornerHardpoints = frontLeftHardpoints(config.dimensions),
  groundY = 0,
): number {
  return groundY + config.tire.radius - hp.wheelCenter.y;
}

export function buildVehicleAssembly(
  world: RAPIER.World,
  config: VehicleConfig,
  bodyCenterY: number,
  masses: { frontMass: number; rearMass: number } = {
    frontMass: STAGE4_MASSES.frontChassis,
    rearMass: STAGE4_MASSES.rearChassis,
  },
): VehicleAssembly {
  const frontHp = frontLeftHardpoints(config.dimensions);
  const rearLeftHp = rearLeftHardpoints(config.dimensions);
  const halfLen = config.dimensions.halfSectionLength;

  const { front, rear } = createChassisBodies(
    world,
    config,
    { x: 0, y: 0, z: 0 },
    masses,
    bodyCenterY,
  );

  const torsion = new ChassisTorsion(
    world,
    front,
    rear,
    halfLen,
    config.chassis.maxTwistAngle,
  );

  const rackAnchor = {
    x: 0,
    y: frontHp.tieRodRack.y,
    z: frontHp.tieRodRack.z,
  };
  const steeringRack = new SteeringRack(world, front, config, rackAnchor);
  applyBodyMass(steeringRack.body, config.steering.rackMass);

  const cornerFL = createWheelCorner(world, front, config, frontHp, {
    steeringRack: steeringRack.body,
    coiloverAxis: 'front',
    steerable: true,
  });
  const cornerFR = createWheelCorner(
    world,
    front,
    config,
    mirrorFrontHardpoints(frontHp),
    {
      steeringRack: steeringRack.body,
      coiloverAxis: 'front',
      steerable: true,
    },
  );
  const cornerRL = createWheelCorner(world, rear, config, rearLeftHp, {
    coiloverAxis: 'rear',
  });
  const cornerRR = createWheelCorner(
    world,
    rear,
    config,
    mirrorFrontHardpoints(rearLeftHp),
    { coiloverAxis: 'rear' },
  );

  applyStaticCoiloverRest(
    config,
    cornerFL,
    cornerFR,
    cornerRL,
    cornerRR,
    frontHp,
    masses,
  );

  return {
    frontChassis: front,
    rearChassis: rear,
    torsion,
    steeringRack,
    corners: [cornerFL, cornerFR, cornerRL, cornerRR],
    frontHp,
  };
}

/** Balance coilover rest lengths for static load at assembly time. */
export function applyStaticCoiloverRest(
  config: VehicleConfig,
  fl: IWheelCorner,
  fr: IWheelCorner,
  rl: IWheelCorner,
  rr: IWheelCorner,
  frontHp: FrontCornerHardpoints,
  masses: { frontMass: number; rearMass: number },
): void {
  const frontInstalled = installedCoiloverLength(frontHp);
  const frontMr = estimateMotionRatio(frontHp);
  const frontWheelLoad = (masses.frontMass * GRAVITY_N) / 2;
  const frontRest = restLengthForStaticLoad(
    frontInstalled,
    frontWheelLoad,
    frontMr,
    config.coiloverFront.springStiffness,
  );
  fl.setCoiloverRestLength(frontRest);
  fr.setCoiloverRestLength(frontRest);

  const rearHp = rl.hp;
  const rearInstalled = installedCoiloverLength(rearHp);
  const rearMr = estimateMotionRatio(rearHp);
  const rearWheelLoad = (masses.rearMass * GRAVITY_N) / 2;
  const rearRest = restLengthForStaticLoad(
    rearInstalled,
    rearWheelLoad,
    rearMr,
    config.coiloverRear.springStiffness,
  );
  rl.setCoiloverRestLength(rearRest);
  rr.setCoiloverRestLength(rearRest);
}