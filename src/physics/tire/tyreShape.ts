/** Outer size stays at the configured radius and width. Roundness only moves the shoulder. */
export interface TyreRoundCylinder {
  halfHeight: number;
  radius: number;
  border: number;
  outerRadius: number;
  outerHalfWidth: number;
}

export function tyreRoundCylinder(tire: {
  radius: number;
  width: number;
  shoulderRoundness: number;
}): TyreRoundCylinder {
  const outerRadius = Math.max(0.05, tire.radius);
  const outerHalfWidth = Math.max(0.02, tire.width / 2);
  const roundness = Math.max(0, Math.min(1, tire.shoulderRoundness));
  const maxBorder = Math.min(outerRadius * 0.85, outerHalfWidth * 0.92);
  const border = Math.max(0.004, roundness * maxBorder);
  return {
    halfHeight: Math.max(0.008, outerHalfWidth - border),
    radius: Math.max(0.02, outerRadius - border),
    border,
    outerRadius,
    outerHalfWidth,
  };
}
