import { clamp } from '../utils/MathUtils';

export interface TireInput {
  normalForce: number;
  surfaceFriction: number;
  longVel: number;
  latVel: number;
  wheelOmega: number;
  effectiveRadius: number;
  tireGrip: number;
  longStiffness: number;
  corneringStiffness: number;
  dt: number;
  prevLongForce: number;
  prevLatForce: number;
  relaxationLength: number;
}

export interface TireForces {
  longitudinal: number;
  lateral: number;
  slipRatio: number;
  slipAngle: number;
}

export interface ITireModel {
  evaluate(input: TireInput): TireForces;
}

export class BrushTireModel implements ITireModel {
  evaluate(input: TireInput): TireForces {
    const {
      normalForce,
      surfaceFriction,
      longVel,
      latVel,
      wheelOmega,
      effectiveRadius,
      tireGrip,
      longStiffness,
      corneringStiffness,
      dt,
      prevLongForce,
      prevLatForce,
      relaxationLength,
    } = input;

    if (normalForce <= 0) {
      return { longitudinal: 0, lateral: 0, slipRatio: 0, slipAngle: 0 };
    }

    const wheelSurfaceVel = effectiveRadius * wheelOmega;
    const denomSlip = Math.max(
      Math.abs(longVel),
      Math.abs(wheelSurfaceVel),
      0.5,
    );
    let slipRatio = (wheelSurfaceVel - longVel) / denomSlip;
    slipRatio = clamp(slipRatio, -2, 2);

    const slipAngle = Math.atan2(
      latVel,
      Math.max(Math.abs(longVel), 0.5),
    );

    let fx = longStiffness * slipRatio;
    let fy = -corneringStiffness * Math.tan(slipAngle);

    const mu = tireGrip * surfaceFriction;
    const maxForce = mu * normalForce;
    const mag = Math.hypot(fx, fy);
    if (mag > maxForce && mag > 1e-6) {
      const scale = maxForce / mag;
      fx *= scale;
      fy *= scale;
    }

    const relax = clamp(dt / Math.max(relaxationLength, 0.01), 0, 1);
    fx = prevLongForce + (fx - prevLongForce) * relax;
    fy = prevLatForce + (fy - prevLatForce) * relax;

    return { longitudinal: fx, lateral: fy, slipRatio, slipAngle };
  }
}