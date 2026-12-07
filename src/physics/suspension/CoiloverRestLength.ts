/** Coilover rest length so design-pose static load is balanced: L0 = L_installed + (F / MR) / k */
export function restLengthForStaticLoad(
  installedLength: number,
  sprungLoadN: number,
  motionRatio: number,
  springStiffness: number,
): number {
  const mr = Math.max(motionRatio, 1e-3);
  const k = Math.max(springStiffness, 1);
  return installedLength + sprungLoadN / mr / k;
}