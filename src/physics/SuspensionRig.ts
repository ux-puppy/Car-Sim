import * as RAPIER from '@dimforge/rapier3d-compat';
import type { TelemetryBuffer } from '../telemetry/Telemetry';
import type { DoubleWishboneCorner } from './suspension/DoubleWishboneCorner';
import type { SolidAxleRear } from './suspension/SolidAxleRear';
import type { ChassisTorsion } from './ChassisTorsion';
import type { SteeringRack } from './SteeringRack';
import type { RollingRoad } from './road/RollingRoad';
import type { VehicleInput } from '../input/InputController';

export type RigKind =
  | 'quarterCar'
  | 'frontAxle'
  | 'rearAxle'
  | 'fullVehicle'
  | 'freeRoam';

export interface SuspensionRig {
  readonly kind: RigKind;
  readonly startY: number;
  readonly rigAnchor: RAPIER.RigidBody | null;
  /** Bench stub or front chassis (camera follow). */
  readonly chassisStub: RAPIER.RigidBody;
  readonly frontChassis: RAPIER.RigidBody | null;
  readonly rearChassis: RAPIER.RigidBody | null;
  readonly torsion: ChassisTorsion | null;
  readonly corners: readonly DoubleWishboneCorner[];
  readonly cornerLabels: readonly string[];
  readonly rearAxle: SolidAxleRear | null;
  readonly steeringRack: SteeringRack | null;
  readonly roads: RollingRoad[];
  setDriverInput(input: VehicleInput): void;
  setRoadHeight(index: number, h: number): void;
  getRoadHeights(): number[];
  fixedUpdate(dt: number, telemetry: TelemetryBuffer): void;
  reset(): void;
  allDynamicBodies(): RAPIER.RigidBody[];
}