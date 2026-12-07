import type { PhysicsWorld } from './PhysicsWorld';
import type { VehicleConfig } from './VehicleConfig';
import { FrontAxleBench } from './FrontAxleBench';
import { FullVehicleBench } from './FullVehicleBench';
import { RearAxleBench } from './RearAxleBench';
import { TestBench } from './TestBench';
import { FreeRoamVehicle } from './FreeRoamVehicle';
import type { RigKind, SuspensionRig } from './SuspensionRig';

export function createSuspensionRig(
  kind: RigKind,
  physicsWorld: PhysicsWorld,
  config: VehicleConfig,
): SuspensionRig {
  if (kind === 'freeRoam') {
    return new FreeRoamVehicle(physicsWorld, config);
  }
  if (kind === 'frontAxle') {
    return new FrontAxleBench(physicsWorld, config);
  }
  if (kind === 'rearAxle') {
    return new RearAxleBench(physicsWorld, config);
  }
  if (kind === 'fullVehicle') {
    return new FullVehicleBench(physicsWorld, config);
  }
  return new TestBench(physicsWorld, config);
}