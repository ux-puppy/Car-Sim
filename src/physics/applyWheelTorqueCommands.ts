import type { VehicleConfig } from './VehicleConfig';
import type { WheelTorqueCommand } from './Drivetrain';
import type { DoubleWishboneCorner } from './suspension/DoubleWishboneCorner';

/** Drivetrain order: FL, FR, RL, RR — map via optional `commandOffset` (rear bench uses 2). */
export function applyWheelTorqueCommands(
  corners: readonly DoubleWishboneCorner[],
  commands: WheelTorqueCommand[],
  config: VehicleConfig,
  dt: number,
  commandOffset = 0,
): void {
  const inertia = config.drivetrain.wheelRotationalInertia;
  for (let i = 0; i < corners.length; i++) {
    const corner = corners[i];
    if (!corner) continue;
    const c = commands[commandOffset + i] ?? { drive: 0, brake: 0 };
    corner.applyWheelTorque(c.drive, c.brake, inertia, dt);
  }
}