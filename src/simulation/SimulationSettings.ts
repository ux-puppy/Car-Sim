import { useSyncExternalStore } from 'react';
import { scheduleInspectorPersist } from '../lib/inspectorSettings';

export type QualityPreset = 'low' | 'balanced' | 'high' | 'ultra' | 'custom';

export type PhysicsHz = 60 | 90 | 120 | 240;
export type ShadowMapSize = 512 | 1024 | 2048;

export interface SimulationSettingsParams {
  preset: QualityPreset;
  physicsHz: PhysicsHz;
  maxPhysicsStepsPerFrame: number;
  /** Cap single-frame delta passed to the physics accumulator (seconds). */
  maxFrameDeltaSec: number;
  pixelRatioCap: number;
  shadowsEnabled: boolean;
  shadowMapSize: ShadowMapSize;
  fogEnabled: boolean;
  telemetryIntervalMs: number;
  paused: boolean;
  /** Post-step projection for rack, steer, coilover, and chassis twist. */
  strictMechanicalLimits: boolean;
}

export interface SimulationRuntimeStats {
  fps: number;
  physicsStepsLastFrame: number;
  physicsCatchUpAlpha: number;
}

export const SIMULATION_SETTINGS_DEFAULTS: SimulationSettingsParams = {
  preset: 'balanced',
  physicsHz: 120,
  maxPhysicsStepsPerFrame: 8,
  maxFrameDeltaSec: 1 / 30,
  pixelRatioCap: 1.5,
  shadowsEnabled: true,
  shadowMapSize: 1024,
  fogEnabled: true,
  telemetryIntervalMs: 50,
  paused: false,
  strictMechanicalLimits: true,
};

const PRESET_PATCHES: Record<
  Exclude<QualityPreset, 'custom'>,
  SimulationSettingsParams
> = {
  low: {
    preset: 'low',
    physicsHz: 60,
    maxPhysicsStepsPerFrame: 4,
    maxFrameDeltaSec: 1 / 30,
    pixelRatioCap: 1,
    shadowsEnabled: false,
    shadowMapSize: 512,
    fogEnabled: false,
    telemetryIntervalMs: 100,
    paused: false,
    strictMechanicalLimits: true,
  },
  balanced: { ...SIMULATION_SETTINGS_DEFAULTS, preset: 'balanced' },
  high: {
    preset: 'high',
    physicsHz: 120,
    maxPhysicsStepsPerFrame: 8,
    maxFrameDeltaSec: 1 / 30,
    pixelRatioCap: 2,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    fogEnabled: true,
    telemetryIntervalMs: 50,
    paused: false,
    strictMechanicalLimits: true,
  },
  ultra: {
    preset: 'ultra',
    physicsHz: 240,
    maxPhysicsStepsPerFrame: 16,
    maxFrameDeltaSec: 1 / 60,
    pixelRatioCap: 2,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    fogEnabled: true,
    telemetryIntervalMs: 33,
    paused: false,
    strictMechanicalLimits: true,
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

  get fixedTimestep(): number {
    return 1 / this.data.physicsHz;
  }

  set(patch: Partial<SimulationSettingsParams>, notifyPersist = true): void {
    if (patch.preset && patch.preset !== 'custom') {
      this.data = { ...PRESET_PATCHES[patch.preset] };
    } else {
      this.data = { ...this.data, ...patch, preset: 'custom' };
    }
    this.version++;
    this.settingsListeners.forEach((l) => l());
    if (notifyPersist) {
      scheduleInspectorPersist({ simulation: { ...this.data } });
    }
  }

  applyPreset(preset: Exclude<QualityPreset, 'custom'>): void {
    this.data = { ...PRESET_PATCHES[preset] };
    this.version++;
    this.settingsListeners.forEach((l) => l());
    scheduleInspectorPersist({ simulation: { ...this.data } });
  }

  importParams(params: Partial<SimulationSettingsParams>): void {
    this.data = { ...SIMULATION_SETTINGS_DEFAULTS, ...params };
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