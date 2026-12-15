import type { TorsionTelemetry } from '../physics/ChassisTorsion';
import type { SteeringTelemetry } from '../physics/SteeringRack';
import type { CornerTelemetryState } from '../physics/suspension/DoubleWishboneCorner';
import type { RearAxleTelemetryState } from '../physics/suspension/SolidAxleRear';

export interface VehicleTelemetry {
  speedKmh: number;
  mass: number;
  longVelocity: number;
  latVelocity: number;
  steerAngleDeg: number;
}

export interface ChassisOrientationTelemetry {
  frontPitchDeg: number;
  frontRollDeg: number;
  rearPitchDeg: number;
  rearRollDeg: number;
  stubPitchDeg?: number;
  stubRollDeg?: number;
}

export interface CornerTelemetryEntry {
  label: string;
  state: CornerTelemetryState;
}

export interface BenchTelemetry {
  chassisStubY: number;
  /** Per-belt vertical road offset (m). */
  roadHeights: number[];
  validationLoadN: number;
  stubRollDeg: number;
}

export interface DrivingTelemetry {
  throttle: number;
  reverse: number;
  brake: number;
  handbrake: number;
  /** 1-based forward gear, or -1 in reverse. */
  gearForward: number;
  gearLabel: string;
  gearLimitKmh: number;
  totalDriveTorque: number;
}

export interface RoadTelemetry {
  speedKmh: number;
  wheelSpeedKmh: number;
  slipRatio: number;
  distance: number;
  surfaceHeightMm: number;
}

export interface TelemetrySnapshot {
  mode: 'bench' | 'vehicle';
  vehicle: VehicleTelemetry;
  corners: CornerTelemetryEntry[];
  rearAxle: RearAxleTelemetryState | null;
  bench: BenchTelemetry | null;
  road: RoadTelemetry | null;
  torsion: TorsionTelemetry;
  steering: SteeringTelemetry | null;
  driving: DrivingTelemetry | null;
  chassis: ChassisOrientationTelemetry;
  travelHistory: number[];
  /** Hub angular velocity history, one series per wheel (rad/s). */
  wheelOmegaHistory: number[][];
}

export class TelemetryBuffer {
  private historySize = 180;
  travelHistory: number[] = [];
  wheelOmegaHistory: number[][] = [];

  snapshot: TelemetrySnapshot = {
    mode: 'bench',
    vehicle: {
      speedKmh: 0,
      mass: 510,
      longVelocity: 0,
      latVelocity: 0,
      steerAngleDeg: 0,
    },
    corners: [],
    rearAxle: null,
    bench: null,
    road: null,
    torsion: {
      twistAngleRad: 0,
      twistAngleDeg: 0,
      maxTwistAngleDeg: 8,
      twistRate: 0,
      restoringTorque: 0,
    },
    steering: null,
    driving: null,
    chassis: {
      frontPitchDeg: 0,
      frontRollDeg: 0,
      rearPitchDeg: 0,
      rearRollDeg: 0,
    },
    travelHistory: [],
    wheelOmegaHistory: [],
  };

  pushTravelSample(wheelTravelMm: number): void {
    this.travelHistory.push(wheelTravelMm);
    if (this.travelHistory.length > this.historySize) {
      this.travelHistory.shift();
    }
  }

  pushWheelOmegaSample(omegas: number[]): void {
    if (this.wheelOmegaHistory.length !== omegas.length) {
      this.wheelOmegaHistory = omegas.map(() => []);
    }
    for (let i = 0; i < omegas.length; i++) {
      const series = this.wheelOmegaHistory[i]!;
      series.push(omegas[i]!);
      if (series.length > this.historySize) series.shift();
    }
  }

  copyToSnapshot(): TelemetrySnapshot {
    return {
      ...this.snapshot,
      corners: this.snapshot.corners.map((c) => ({
        label: c.label,
        state: { ...c.state },
      })),
      rearAxle: this.snapshot.rearAxle ? { ...this.snapshot.rearAxle } : null,
      bench: this.snapshot.bench
        ? {
            ...this.snapshot.bench,
            roadHeights: [...this.snapshot.bench.roadHeights],
          }
        : null,
      road: this.snapshot.road ? { ...this.snapshot.road } : null,
      steering: this.snapshot.steering ? { ...this.snapshot.steering } : null,
      driving: this.snapshot.driving ? { ...this.snapshot.driving } : null,
      travelHistory: [...this.travelHistory],
      wheelOmegaHistory: this.wheelOmegaHistory.map((s) => [...s]),
    };
  }
}