import { simulationSettings } from '../../simulation/SimulationSettings';
import type { ChassisTorsion } from '../ChassisTorsion';
import type { SteeringRack } from '../SteeringRack';
import type { VehicleConfig } from '../VehicleConfig';
import type { DoubleWishboneCorner } from '../suspension/DoubleWishboneCorner';
import * as RAPIER from '@dimforge/rapier3d-compat';

export interface PostStepMechanicalLimitTargets {
  config: VehicleConfig;
  corners: readonly DoubleWishboneCorner[];
  steeringRack?: SteeringRack | null;
  torsion?: ChassisTorsion | null;
  frontChassis?: RAPIER.RigidBody | null;
  rearChassis?: RAPIER.RigidBody | null;
}

/** Hard mechanical caps after the Rapier step (rack, steer, coilover, twist). */
export function applyPostStepMechanicalLimits(
  targets: PostStepMechanicalLimitTargets,
): void {
  if (!simulationSettings.params.strictMechanicalLimits) return;

  const { config, corners, steeringRack, torsion, frontChassis, rearChassis } =
    targets;

  steeringRack?.enforceMechanicalLimits(config);
  for (const corner of corners) {
    corner.enforceMechanicalLimits(config);
  }
  if (torsion && frontChassis && rearChassis) {
    torsion.enforceMechanicalLimits(frontChassis, rearChassis, config);
  }
}