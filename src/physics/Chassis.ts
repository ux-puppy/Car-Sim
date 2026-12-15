import * as RAPIER from '@dimforge/rapier3d-compat';
import { chassisCollisionGroups } from '../utils/Constants';
import type { VehicleConfig } from './VehicleConfig';
import { chassisHalfExtents } from './suspension/HardpointsFromDimensions';

export interface ChassisPair {
  front: RAPIER.RigidBody;
  rear: RAPIER.RigidBody;
}

export interface ChassisMassOverride {
  frontMass: number;
  rearMass: number;
}

export function createChassisBodies(
  world: RAPIER.World,
  config: VehicleConfig,
  spawn: { x: number; y: number; z: number },
  massOverride?: ChassisMassOverride,
  bodyCenterY?: number,
): ChassisPair {
  const { halfW, halfH, halfLen } = chassisHalfExtents(config.dimensions);

  const cy =
    bodyCenterY !== undefined ? bodyCenterY : spawn.y + 1.2;
  const frontDesc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(spawn.x, cy, spawn.z + halfLen)
    .setCanSleep(false)
    .setLinearDamping(0.05)
    .setAngularDamping(0.2);
  const rearDesc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(spawn.x, cy, spawn.z - halfLen)
    .setCanSleep(false)
    .setLinearDamping(0.05)
    .setAngularDamping(0.2);

  const front = world.createRigidBody(frontDesc);
  const rear = world.createRigidBody(rearDesc);

  const frontCollider = RAPIER.ColliderDesc.cuboid(halfW, halfH, halfLen)
    .setDensity(0)
    .setCollisionGroups(chassisCollisionGroups);
  const rearCollider = RAPIER.ColliderDesc.cuboid(halfW, halfH, halfLen)
    .setDensity(0)
    .setCollisionGroups(chassisCollisionGroups);

  world.createCollider(frontCollider, front);
  world.createCollider(rearCollider, rear);

  const fm = massOverride?.frontMass ?? config.dimensions.frontMass;
  const rm = massOverride?.rearMass ?? config.dimensions.rearMass;
  const comYOffset = -0.15;
  front.setAdditionalMassProperties(
    fm,
    { x: 0, y: comYOffset, z: 0 },
    { x: fm * 2.2, y: fm * 3.5, z: fm * 4.5 },
    { x: 0, y: 0, z: 0, w: 1 },
    true,
  );
  rear.setAdditionalMassProperties(
    rm,
    { x: 0, y: comYOffset, z: 0 },
    { x: rm * 2.2, y: rm * 3.5, z: rm * 4.5 },
    { x: 0, y: 0, z: 0, w: 1 },
    true,
  );

  return { front, rear };
}