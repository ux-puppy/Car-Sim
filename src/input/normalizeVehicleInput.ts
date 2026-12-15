import type { VehicleInput } from './InputController';

/** Coerce partial or legacy poll results so reverse/throttle always reach the drivetrain. */
export function normalizeVehicleInput(input: VehicleInput): VehicleInput {
  const throttle = input.throttle ?? 0;
  const reverse = input.reverse ?? 0;
  const brake = input.brake ?? 0;
  const steer = input.steer ?? 0;
  const handbrake = input.handbrake ?? 0;
  return {
    throttle: Math.max(0, Math.min(1, throttle)),
    reverse: Math.max(0, Math.min(1, reverse)),
    brake: Math.max(0, Math.min(1, brake)),
    steer: Math.max(-1, Math.min(1, steer)),
    handbrake: Math.max(0, Math.min(1, handbrake)),
    reset: Boolean(input.reset),
    toggleReverse: Boolean(input.toggleReverse),
    shiftUp: Boolean(input.shiftUp),
    shiftDown: Boolean(input.shiftDown),
  };
}