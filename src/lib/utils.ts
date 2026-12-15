import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Display a number with at most two fractional digits. */
export function formatNum(n: number, options?: { signed?: boolean }): string {
  const text = n.toLocaleString(undefined, {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  });
  if (options?.signed && n > 0) return `+${text}`;
  return text;
}

/** Always one decimal, no grouping — width-stable in a mono `ch` box. */
export function formatFixed1(n: number): string {
  if (!Number.isFinite(n)) return '0.0';
  return (Math.round(n * 10) / 10).toFixed(1);
}

/** Hub angular velocity (rad/s) → full rotations per second. */
export function omegaToRevPerSec(omegaRadS: number): number {
  return omegaRadS / (2 * Math.PI);
}