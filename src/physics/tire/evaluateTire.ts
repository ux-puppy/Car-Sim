import type { VehicleConfig } from '../VehicleConfig';
import type { SurfaceProps } from './surfaces';

export interface TireEvalInput {
  normalForce: number;
  longVel: number;
  latVel: number;
  wheelOmega: number;
  radius: number;
  props: SurfaceProps;
  config: VehicleConfig;
  dt: number;
  prevLong: number;
  prevLat: number;
}

export interface TireEval {
  longitudinal: number;
  lateral: number;
  slipRatio: number;
  slipAngle: number;
}

const SLIP_FLOOR = 0.5;

export function evaluateTire(input: TireEvalInput): TireEval {
  const {
    normalForce,
    longVel,
    latVel,
    wheelOmega,
    radius,
    props,
    config,
    dt,
    prevLong,
    prevLat,
  } = input;

  if (normalForce <= 1) {
    return { longitudinal: 0, lateral: 0, slipRatio: 0, slipAngle: 0 };
  }

  const surface = wheelOmega * radius;
  const denom = Math.max(Math.abs(longVel), Math.abs(surface), SLIP_FLOOR);
  const slipRatio = Math.max(-2, Math.min(2, (surface - longVel) / denom));
  const slipAngle = Math.atan2(latVel, Math.max(Math.abs(longVel), SLIP_FLOOR));

  let fx = config.tire.longitudinalStiffness * slipRatio;
  let fy = -config.tire.corneringStiffness * Math.tan(slipAngle);

  if (Math.abs(longVel) > 0.15) {
    const rr =
      config.tire.rollingResistance *
      normalForce *
      radius *
      props.rollScale;
    fx -= Math.sign(longVel) * rr;
  }

  const mu = Math.max(0, config.tire.frictionCoefficient) * props.mu;
  const maxForce = mu * normalForce;
  const mag = Math.hypot(fx, fy);
  if (mag > maxForce && mag > 1e-6) {
    const scale = maxForce / mag;
    fx *= scale;
    fy *= scale;
  }

  const speed = Math.max(Math.hypot(longVel, latVel), 1);
  const length = Math.max(config.tire.relaxationLength, 0.02);
  const relax = 1 - Math.exp((-dt * speed) / length);
  fx = prevLong + (fx - prevLong) * relax;
  fy = prevLat + (fy - prevLat) * relax;

  return { longitudinal: fx, lateral: fy, slipRatio, slipAngle };
}
