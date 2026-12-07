import { useSyncExternalStore } from 'react';
import type { SurfaceType } from '../../utils/Constants';
import { scheduleInspectorPersist } from '../../lib/inspectorSettings';

export interface TerrainPlaneParams {
  /** Half-size of the square driving plane in metres (full width = 2×). */
  halfExtentM: number;
  meshSubdivisions: number;
  surface: SurfaceType;
}

export const TERRAIN_PLANE_DEFAULTS: TerrainPlaneParams = {
  halfExtentM: 50,
  meshSubdivisions: 128,
  surface: 'asphalt',
};

type Listener = () => void;

class TerrainPlaneConfigStore {
  private data: TerrainPlaneParams = { ...TERRAIN_PLANE_DEFAULTS };
  private listeners = new Set<Listener>();
  version = 0;

  get params(): TerrainPlaneParams {
    return this.data;
  }

  set(patch: Partial<TerrainPlaneParams>, notifyPersist = true): void {
    this.data = { ...this.data, ...patch };
    this.version++;
    this.listeners.forEach((l) => l());
    if (notifyPersist) scheduleInspectorPersist();
  }

  importParams(params: Partial<TerrainPlaneParams>): void {
    this.set({ ...TERRAIN_PLANE_DEFAULTS, ...params }, false);
    scheduleInspectorPersist();
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): TerrainPlaneParams => this.data;
}

export const terrainPlaneConfig = new TerrainPlaneConfigStore();

export function useTerrainPlaneParams(): TerrainPlaneParams {
  return useSyncExternalStore(
    terrainPlaneConfig.subscribe,
    terrainPlaneConfig.getSnapshot,
  );
}