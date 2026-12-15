import * as RAPIER from '@dimforge/rapier3d-compat';
import type { VehicleConfig } from '../VehicleConfig';
import { simulationSettings } from '../../simulation/SimulationSettings';
import { DoubleWishboneCorner } from './DoubleWishboneCorner';
import { StrutWheelCorner } from './StrutWheelCorner';
import type { CornerCoiloverAxis } from './DoubleWishboneCorner';
import type { FrontCornerHardpoints } from './SuspensionGeometry';
import type { IWheelCorner } from './WheelCorner';

export function isSimpleSuspension(): boolean {
  return simulationSettings.params.suspensionPhysics === 'simple';
}

export function createWheelCorner(
  world: RAPIER.World,
  chassisBody: RAPIER.RigidBody,
  config: VehicleConfig,
  hp: FrontCornerHardpoints,
  options: {
    coiloverAxis?: CornerCoiloverAxis;
    steerable?: boolean;
    steeringRack?: RAPIER.RigidBody;
  } = {},
): IWheelCorner {
  if (isSimpleSuspension()) {
    return new StrutWheelCorner(world, chassisBody, config, hp, {
      coiloverAxis: options.coiloverAxis,
      steerable: options.steerable ?? Boolean(options.steeringRack),
    });
  }
  return new DoubleWishboneCorner(
    world,
    chassisBody,
    config,
    hp,
    options.steeringRack,
    options.coiloverAxis ?? 'front',
  );
}