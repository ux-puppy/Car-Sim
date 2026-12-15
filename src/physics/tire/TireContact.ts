import type { SurfaceType } from '../../utils/Constants';

/** Shared by the slip model, the deform shader, and the debug view. */
export interface TireContact {
  inContact: boolean;
  normalForce: number;
  pointX: number;
  pointY: number;
  pointZ: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  /** Hub-local direction from the hub center toward the patch. */
  hubLocalX: number;
  hubLocalY: number;
  hubLocalZ: number;
  slipRatio: number;
  slipAngle: number;
  longForce: number;
  latForce: number;
  /** Smoothed 0–1 squash for the shader. */
  compression: number;
  surface: SurfaceType;
  prevLong: number;
  prevLat: number;
}

export function createTireContact(): TireContact {
  return {
    inContact: false,
    normalForce: 0,
    pointX: 0,
    pointY: 0,
    pointZ: 0,
    normalX: 0,
    normalY: 1,
    normalZ: 0,
    hubLocalX: 0,
    hubLocalY: -1,
    hubLocalZ: 0,
    slipRatio: 0,
    slipAngle: 0,
    longForce: 0,
    latForce: 0,
    compression: 0,
    surface: 'asphalt',
    prevLong: 0,
    prevLat: 0,
  };
}
