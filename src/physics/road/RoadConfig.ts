import { useSyncExternalStore } from 'react';
import { scheduleInspectorPersist } from '../../lib/inspectorSettings';
import {
  ROAD_DEFAULTS,
  ROAD_GEOMETRY_KEYS,
  presetParams,
  type RoadParams,
  type RoadPreset,
} from './RoadProfile';

type Listener = () => void;

class RoadConfigStore {
  private data: RoadParams = { ...ROAD_DEFAULTS };
  private listeners = new Set<Listener>();
  /** Bumped whenever a parameter that changes the road surface changes. */
  geometryVersion = 0;

  get params(): RoadParams {
    return this.data;
  }

  set(patch: Partial<RoadParams>, notifyPersist = true): void {
    const next = { ...this.data, ...patch };
    if (ROAD_GEOMETRY_KEYS.some((k) => next[k] !== this.data[k])) {
      this.geometryVersion++;
    }
    this.data = next;
    this.listeners.forEach((l) => l());
    if (notifyPersist) {
      scheduleInspectorPersist();
    }
  }

  importParams(params: Partial<RoadParams>): void {
    this.set({ ...ROAD_DEFAULTS, ...params }, false);
    scheduleInspectorPersist();
  }

  applyPreset(preset: RoadPreset): void {
    this.set(presetParams(preset));
  }

  resetGeometry(): void {
    this.set(presetParams('flat'));
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): RoadParams => this.data;
}

export const roadConfig = new RoadConfigStore();

export function useRoadParams(): RoadParams {
  return useSyncExternalStore(roadConfig.subscribe, roadConfig.getSnapshot);
}
