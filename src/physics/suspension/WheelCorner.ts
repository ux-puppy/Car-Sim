import * as RAPIER from '@dimforge/rapier3d-compat';
import type { VehicleConfig } from '../VehicleConfig';
import type {
  CornerLinkPoints,
  CornerTelemetryState,
} from './DoubleWishboneCorner';
import type { FrontCornerHardpoints } from './SuspensionGeometry';
import type { SpringDamperTelemetry } from './SpringDamper';
import type { TireContact } from '../tire/TireContact';

/** Shared API for multibody and simple wheel corners (rendering + telemetry). */
export interface IWheelCorner {
  readonly hp: FrontCornerHardpoints;
  readonly hub: RAPIER.RigidBody;
  /** Knuckle or upright. Rolling direction is its local +Z, axle is local +X. */
  wheelFrame(): RAPIER.RigidBody;
  readonly tireContact: TireContact;
  /** Spring state in coilover units. Multibody reads the damper; the strut fills this from its joint motor. */
  readonly coiloverTelemetry: SpringDamperTelemetry;
  /** Rest length in coilover metres (same units as the multibody spring). */
  setCoiloverRestLength(length: number): void;
  readonly motionRatio: number;
  readonly telemetry: CornerTelemetryState;
  applyCoilover(config: VehicleConfig): void;
  applyWheelTorque(
    driveTorque: number,
    brakeTorqueRequest: number,
    wheelInertia: number,
    dt: number,
  ): void;
  enforceHubSpinLock(options?: {
    coasting?: boolean;
    config?: VehicleConfig;
    chassisLongitudinalSpeedMs?: number;
    dt?: number;
  }): void;
  updateTelemetry(): void;
  resetPose(): void;
  recaptureSteerReference(): void;
  allDynamicBodies(): RAPIER.RigidBody[];
  worldLinkPoints(): CornerLinkPoints;
  setSteerAngleDeg?(angleDeg: number): void;
}