import type { SurfaceType } from '../../utils/Constants';

export interface SurfaceProps {
  /** Combined with the tyre friction coefficient. */
  mu: number;
  /** Scales rolling resistance. */
  rollScale: number;
  /** Scales visual squash. Asphalt is the smallest. */
  deformScale: number;
}

export const SURFACE_PROPS: Record<SurfaceType, SurfaceProps> = {
  asphalt: { mu: 1, rollScale: 1, deformScale: 0.35 },
  dirt: { mu: 0.7, rollScale: 1.6, deformScale: 0.75 },
  gravel: { mu: 0.6, rollScale: 1.8, deformScale: 0.85 },
  wet: { mu: 0.45, rollScale: 1.2, deformScale: 0.55 },
  ice: { mu: 0.12, rollScale: 0.6, deformScale: 0.5 },
};

export function surfaceProps(surface: SurfaceType): SurfaceProps {
  return SURFACE_PROPS[surface] ?? SURFACE_PROPS.asphalt;
}
