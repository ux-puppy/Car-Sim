export const GRAVITY = -9.81;
export const FIXED_TIMESTEP = 1 / 120;
export const MAX_FRAME_DELTA = 1 / 30;
export const MAX_PHYSICS_STEPS_PER_FRAME = 8;

export const GROUP_TERRAIN = 0x0001;
export const GROUP_CHASSIS = 0x0002;
export const GROUP_SUSPENSION = 0x0004;
export const GROUP_WHEEL = 0x0008;

const ALL_VEHICLE =
  GROUP_CHASSIS | GROUP_SUSPENSION | GROUP_WHEEL;

export const terrainCollisionGroups =
  (ALL_VEHICLE) << 16 | GROUP_TERRAIN;
export const chassisCollisionGroups =
  GROUP_TERRAIN << 16 | GROUP_CHASSIS;
/** Linkage parts: only terrain in filter — use no colliders on arms in stage 1 */
export const suspensionCollisionGroups =
  GROUP_TERRAIN << 16 | GROUP_SUSPENSION;
export const wheelCollisionGroups =
  GROUP_TERRAIN << 16 | GROUP_WHEEL;

export const WHEEL_NAMES = ['FL', 'FR', 'RL', 'RR'] as const;
export type WheelName = (typeof WHEEL_NAMES)[number];

export const SURFACE_FRICTION: Record<string, number> = {
  asphalt: 1.0,
  dirt: 0.7,
  gravel: 0.6,
  wet: 0.45,
  ice: 0.12,
};

export type SurfaceType = keyof typeof SURFACE_FRICTION;