import type * as RAPIER from '@dimforge/rapier3d-compat';

/** Bleed idle creep from the rear linkage solver without applying drive torque. */
export function bleedCoastChassisDrift(
  bodies: readonly RAPIER.RigidBody[],
  coasting: boolean,
): void {
  if (!coasting) return;
  for (const body of bodies) {
    const v = body.linvel();
    const horizontal = Math.hypot(v.x, v.z);
    if (horizontal < 0.06) {
      body.setLinvel({ x: 0, y: v.y, z: 0 }, true);
    }
  }
}