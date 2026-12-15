import { useSyncExternalStore } from 'react';
import type { SurfaceType } from '../../utils/Constants';
import { scheduleInspectorPersist } from '../../lib/inspectorSettings';

export interface TerrainPlaneParams {
  /** Half-size of the square driving plane in metres (full width = 2×). */
  halfExtentM: number;
  meshSubdivisions: number;
  surface: SurfaceType;
  /** Peak height of the fractal noise, in metres. */
  noiseAmplitudeM: number;
  /** Wavelength of the first noise octave, in metres. */
  noiseFeatureSizeM: number;
  noiseOctaves: number;
  noisePersistence: number;
  noiseLacunarity: number;
  /** How far a second 3D sample slides the sample point, in metres. */
  noiseWarpM: number;
  /** Third coordinate of the noise volume. */
  noiseLayer: number;
  /** Radius around the origin that blends back to flat ground. */
  flatPadRadiusM: number;
}

export const TERRAIN_PLANE_DEFAULTS: TerrainPlaneParams = {
  halfExtentM: 50,
  meshSubdivisions: 128,
  surface: 'asphalt',
  noiseAmplitudeM: 6,
  noiseFeatureSizeM: 24,
  noiseOctaves: 5,
  noisePersistence: 0.5,
  noiseLacunarity: 2,
  noiseWarpM: 12,
  noiseLayer: 0,
  flatPadRadiusM: 12,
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