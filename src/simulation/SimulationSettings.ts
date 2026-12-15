import { useSyncExternalStore } from 'react';
import { scheduleInspectorPersist } from '../lib/inspectorSettings';
import { bumpGeometryLayoutRevision } from '../physics/geometryLayoutRevision';

export type QualityPreset = 'low' | 'balanced' | 'high' | 'ultra' | 'custom';

export type PhysicsHz = 60 | 90 | 120 | 240 | 360 | 480 | 720 | 1000;
/** Fraction of realtime. 1 is realtime. */
export type SimSpeed = 1 | 0.5 | 0.25 | 0.125 | 0.1;

const SIM_SPEEDS: readonly SimSpeed[] = [1, 0.5, 0.25, 0.125, 0.1];

function snapSimSpeed(value: number): SimSpeed {
  if (!Number.isFinite(value)) return 1;
  let best: SimSpeed = 1;
  let bestDist = Infinity;
  for (const speed of SIM_SPEEDS) {
    const dist = Math.abs(speed - value);
    if (dist < bestDist) {
      best = speed;
      bestDist = dist;
    }
  }
  return best;
}

/** 0 leaves the display on the monitor refresh. */
export type FpsCap = 0 | 30 | 60 | 120 | 144;
export type ShadowMapSize = 512 | 1024 | 2048 | 4096;
export type ShadowMapFilter = 'basic' | 'pcf' | 'pcfsoft' | 'vsm';
export type SuspensionPhysicsMode = 'multibody' | 'simple';

export interface SimulationSettingsParams {
  preset: QualityPreset;
  /** Multibody: full linkage. Simple: prismatic strut, steer joint, and a spinning wheel. */
  suspensionPhysics: SuspensionPhysicsMode;
  physicsHz: PhysicsHz;
  /** 1 is realtime. Lower runs the world slower, with shorter steps so the real-time solver rate stays at physicsHz. */
  timeScale: SimSpeed;
  /** Display cap. 0 is unlimited. Physics rate is unchanged. */
  fpsCap: FpsCap;
  maxPhysicsStepsPerFrame: number;
  /** Cap single-frame delta passed to the physics accumulator (seconds). */
  maxFrameDeltaSec: number;
  pixelRatioCap: number;
  shadowsEnabled: boolean;
  shadowMapSize: ShadowMapSize;
  /** Filter used when sampling the shadow map. */
  shadowFilter: ShadowMapFilter;
  /** Depth bias. Negative pulls shadows toward the light (helps acne). */
  shadowBias: number;
  /** Extra bias along the surface normal (helps peter-panning vs acne). */
  shadowNormalBias: number;
  /** PCF / VSM blur radius in shadow-map texels. */
  shadowRadius: number;
  /** VSM blur tap count. Higher is softer and slower. */
  shadowBlurSamples: number;
  /** Half-size of the sun’s orthographic shadow volume, in metres. */
  shadowFrustumM: number;
  /** Keep the shadow volume centred on the chassis. */
  shadowFollow: boolean;
  fogEnabled: boolean;
  telemetryIntervalMs: number;
  paused: boolean;
}

export interface SimulationRuntimeStats {
  fps: number;
  physicsStepsLastFrame: number;
  physicsCatchUpAlpha: number;
}

export const SIMULATION_SETTINGS_DEFAULTS: SimulationSettingsParams = {
  preset: 'balanced',
  suspensionPhysics: 'multibody',
  physicsHz: 120,
  timeScale: 1,
  fpsCap: 0,
  maxPhysicsStepsPerFrame: 8,
  maxFrameDeltaSec: 1 / 30,
  pixelRatioCap: 1.5,
  shadowsEnabled: true,
  shadowMapSize: 1024,
  shadowFilter: 'pcfsoft',
  shadowBias: -0.0005,
  shadowNormalBias: 0.04,
  shadowRadius: 1,
  shadowBlurSamples: 8,
  shadowFrustumM: 40,
  shadowFollow: true,
  fogEnabled: true,
  telemetryIntervalMs: 50,
  paused: false,
};

const PRESET_PATCHES: Record<
  Exclude<QualityPreset, 'custom'>,
  SimulationSettingsParams
> = {
  low: {
    ...SIMULATION_SETTINGS_DEFAULTS,
    preset: 'low',
    physicsHz: 60,
    maxPhysicsStepsPerFrame: 4,
    pixelRatioCap: 1,
    shadowsEnabled: false,
    shadowMapSize: 512,
    shadowFilter: 'basic',
    shadowFrustumM: 24,
    shadowFollow: false,
    fogEnabled: false,
    telemetryIntervalMs: 100,
  },
  balanced: { ...SIMULATION_SETTINGS_DEFAULTS, preset: 'balanced' },
  high: {
    ...SIMULATION_SETTINGS_DEFAULTS,
    preset: 'high',
    physicsHz: 120,
    pixelRatioCap: 2,
    shadowMapSize: 2048,
    shadowFilter: 'pcfsoft',
    shadowFrustumM: 32,
    shadowFollow: true,
  },
  ultra: {
    ...SIMULATION_SETTINGS_DEFAULTS,
    preset: 'ultra',
    physicsHz: 240,
    maxPhysicsStepsPerFrame: 16,
    maxFrameDeltaSec: 1 / 60,
    pixelRatioCap: 2,
    shadowMapSize: 4096,
    shadowFilter: 'vsm',
    shadowRadius: 2,
    shadowBlurSamples: 16,
    shadowFrustumM: 24,
    shadowFollow: true,
    telemetryIntervalMs: 33,
  },
};

type Listener = () => void;

class SimulationSettingsStore {
  private data: SimulationSettingsParams = {
    ...SIMULATION_SETTINGS_DEFAULTS,
  };
  private stats: SimulationRuntimeStats = {
    fps: 0,
    physicsStepsLastFrame: 0,
    physicsCatchUpAlpha: 0,
  };
  private settingsListeners = new Set<Listener>();
  private statsListeners = new Set<Listener>();
  version = 0;

  get params(): SimulationSettingsParams {
    return this.data;
  }

  get runtimeStats(): SimulationRuntimeStats {
    return this.stats;
  }

  /** Simulated seconds advanced by one solver step. */
  get fixedTimestep(): number {
    return this.data.timeScale / this.data.physicsHz;
  }

  /** Real seconds between solver steps. Stays at 1/physicsHz at every sim speed. */
  get realTimestep(): number {
    return 1 / this.data.physicsHz;
  }

  set(patch: Partial<SimulationSettingsParams>, notifyPersist = true): void {
    const prevSuspension = this.data.suspensionPhysics;
    const timeScale = this.data.timeScale;
    if (patch.preset && patch.preset !== 'custom') {
      this.data = { ...PRESET_PATCHES[patch.preset], timeScale };
    } else {
      this.data = { ...this.data, ...patch, preset: 'custom' };
      if (patch.timeScale !== undefined) {
        this.data.timeScale = snapSimSpeed(patch.timeScale);
      }
    }
    if (this.data.suspensionPhysics !== prevSuspension) {
      bumpGeometryLayoutRevision();
    }
    this.version++;
    this.settingsListeners.forEach((l) => l());
    if (notifyPersist) {
      scheduleInspectorPersist({ simulation: { ...this.data } });
    }
  }

  applyPreset(preset: Exclude<QualityPreset, 'custom'>): void {
    const timeScale = this.data.timeScale;
    this.data = { ...PRESET_PATCHES[preset], timeScale };
    this.version++;
    this.settingsListeners.forEach((l) => l());
    scheduleInspectorPersist({ simulation: { ...this.data } });
  }

  importParams(params: Partial<SimulationSettingsParams>): void {
    const merged = { ...SIMULATION_SETTINGS_DEFAULTS, ...params };
    merged.timeScale = snapSimSpeed(merged.timeScale);
    this.data = merged;
    this.version++;
    this.settingsListeners.forEach((l) => l());
  }

  setRuntimeStats(patch: Partial<SimulationRuntimeStats>): void {
    this.stats = { ...this.stats, ...patch };
    this.statsListeners.forEach((l) => l());
  }

  subscribe = (listener: Listener): (() => void) => {
    this.settingsListeners.add(listener);
    return () => this.settingsListeners.delete(listener);
  };

  subscribeStats = (listener: Listener): (() => void) => {
    this.statsListeners.add(listener);
    return () => this.statsListeners.delete(listener);
  };

  getSnapshot = (): SimulationSettingsParams => this.data;
  getStatsSnapshot = (): SimulationRuntimeStats => this.stats;
}

export const simulationSettings = new SimulationSettingsStore();

export function useSimulationSettings(): SimulationSettingsParams {
  return useSyncExternalStore(
    simulationSettings.subscribe,
    simulationSettings.getSnapshot,
  );
}

export function useSimulationRuntimeStats(): SimulationRuntimeStats {
  return useSyncExternalStore(
    simulationSettings.subscribeStats,
    simulationSettings.getStatsSnapshot,
  );
}