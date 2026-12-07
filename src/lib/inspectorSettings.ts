import type { SuspensionDebugFlags } from '../rendering/SuspensionDebugRenderer';
import type { RigKind } from '../physics/SuspensionRig';
import type { VehicleConfigSnapshot } from '../physics/VehicleConfig';
import type { RoadParams } from '../physics/road/RoadProfile';
import type { TerrainPlaneParams } from '../physics/terrain/TerrainPlaneConfig';
import type { SimulationSettingsParams } from '../simulation/SimulationSettings';

export const INSPECTOR_SETTINGS_KEY = 'car-sim-inspector-settings-v1';

export type InspectorTab =
  | 'parameters'
  | 'road'
  | 'telemetry'
  | 'debug'
  | 'performance';

export interface PersistedInspectorSettings {
  version: 1;
  rigKind?: RigKind;
  inspectorTab?: InspectorTab;
  vehicle?: VehicleConfigSnapshot;
  road?: RoadParams;
  terrain?: Partial<TerrainPlaneParams>;
  debug?: SuspensionDebugFlags;
  simulation?: Partial<SimulationSettingsParams>;
  roadHeightsByRig?: Partial<Record<RigKind, number[]>>;
}

type PersistSources = {
  vehicle: () => VehicleConfigSnapshot;
  road: () => RoadParams;
  terrain: () => TerrainPlaneParams;
  simulation: () => SimulationSettingsParams;
};

let sources: PersistSources | null = null;
let pending: Partial<PersistedInspectorSettings> = {};
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

export function bindInspectorPersistSources(next: PersistSources): void {
  sources = next;
}

export function readInspectorSettings(): PersistedInspectorSettings | null {
  try {
    const raw = localStorage.getItem(INSPECTOR_SETTINGS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedInspectorSettings;
    if (parsed?.version !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeInspectorSettings(settings: PersistedInspectorSettings): void {
  try {
    localStorage.setItem(INSPECTOR_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* ignore quota / private mode */
  }
}

export function flushInspectorPersist(): void {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  const existing = readInspectorSettings();
  const next: PersistedInspectorSettings = {
    version: 1,
    ...existing,
    ...pending,
    roadHeightsByRig: {
      ...existing?.roadHeightsByRig,
      ...pending?.roadHeightsByRig,
    },
  };
  if (sources) {
    next.vehicle = sources.vehicle();
    next.road = sources.road();
    next.terrain = sources.terrain();
    next.simulation = sources.simulation();
  }
  writeInspectorSettings(next);
  pending = {};
}

export function scheduleInspectorPersist(
  patch?: Partial<PersistedInspectorSettings>,
): void {
  if (patch) {
    pending = { ...pending, ...patch };
  }
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    flushInspectorPersist();
  }, 200);
}