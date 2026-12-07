import type { CornerTelemetryState } from './suspension/DoubleWishboneCorner';
import type { RearAxleTelemetryState } from './suspension/SolidAxleRear';

/** Legacy rear-axle telemetry card — map RL/RR (or rear-bench pair) corner states. */
export function rearAxleTelemetryFromCorners(
  left: CornerTelemetryState,
  right: CornerTelemetryState,
  axleRollDeg = 0,
): RearAxleTelemetryState {
  return {
    axleRollDeg,
    leftWheelTravelMm: left.wheelTravelMm,
    rightWheelTravelMm: right.wheelTravelMm,
    leftCoiloverCompressionMm: left.coiloverCompressionMm,
    rightCoiloverCompressionMm: right.coiloverCompressionMm,
    leftSpringForce: left.springForce,
    rightSpringForce: right.springForce,
    leftDampingForce: left.dampingForce,
    rightDampingForce: right.dampingForce,
    leftHubOmega: left.hubOmega,
    rightHubOmega: right.hubOmega,
    motionRatio: left.motionRatio,
    designAxleY: left.designWheelY,
    leftDriveTorque: left.driveTorque,
    leftBrakeTorque: left.brakeTorque,
    rightDriveTorque: right.driveTorque,
    rightBrakeTorque: right.brakeTorque,
  };
}