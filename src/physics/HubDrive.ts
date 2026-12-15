import * as RAPIER from '@dimforge/rapier3d-compat';

export function applyHubTorque(
  hub: RAPIER.RigidBody,
  axisWorld: { x: number; y: number; z: number },
  driveTorque: number,
  brakeTorqueRequest: number,
  wheelInertia: number,
  dt: number,
): { drive: number; brake: number } {
  const av = hub.angvel();
  const spinOmega =
    av.x * axisWorld.x + av.y * axisWorld.y + av.z * axisWorld.z;
  let brakeApplied = 0;
  if (brakeTorqueRequest > 0 && Math.abs(spinOmega) > 1e-6) {
    const maxBrake =
      dt > 1e-8 ? (Math.abs(spinOmega) * wheelInertia) / dt : 0;
    brakeApplied = Math.min(brakeTorqueRequest, maxBrake);
    const sign = spinOmega >= 0 ? -1 : 1;
    const torque = sign * brakeApplied;
    hub.addTorque(
      {
        x: axisWorld.x * torque,
        y: axisWorld.y * torque,
        z: axisWorld.z * torque,
      },
      true,
    );
  }
  const spinStopRadS = 0.15;
  if (brakeTorqueRequest > 0 && Math.abs(spinOmega) < spinStopRadS) {
    hub.setAngvel(
      {
        x: av.x - axisWorld.x * spinOmega,
        y: av.y - axisWorld.y * spinOmega,
        z: av.z - axisWorld.z * spinOmega,
      },
      true,
    );
  }
  if (Math.abs(driveTorque) > 1e-9) {
    hub.addTorque(
      {
        x: axisWorld.x * driveTorque,
        y: axisWorld.y * driveTorque,
        z: axisWorld.z * driveTorque,
      },
      true,
    );
  }
  return { drive: driveTorque, brake: brakeApplied };
}