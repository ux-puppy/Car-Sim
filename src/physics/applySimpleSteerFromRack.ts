import type { VehicleConfig } from './VehicleConfig';
import { effectiveRackTravelM } from './SteeringRack';
import type { SteeringRack } from './SteeringRack';
import type { IWheelCorner } from './suspension/WheelCorner';
import { isSimpleSuspension } from './suspension/createWheelCorner';

/** Map rack displacement to front steer angles in simple suspension mode. */
export function applySimpleSteerFromRack(
  rack: SteeringRack,
  corners: readonly IWheelCorner[],
  config: VehicleConfig,
): void {
  if (!isSimpleSuspension()) return;
  const travelM = effectiveRackTravelM(config);
  if (travelM < 1e-5) return;
  const maxDeg = (config.drivetrain.maxSteerAngle * 180) / Math.PI;
  const norm = rack.rackOffsetAlongXmm() / (travelM * 1000);
  const steerDeg = norm * maxDeg;
  // Both strut hinges are about chassis up, so the same angle yaws both wheels
  // the same way. A negated right angle toes them instead of steering.
  corners[0]?.setSteerAngleDeg?.(steerDeg);
  corners[1]?.setSteerAngleDeg?.(steerDeg);
}