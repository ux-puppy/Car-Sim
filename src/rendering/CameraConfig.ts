import { useSyncExternalStore } from 'react';
import { scheduleInspectorPersist } from '../lib/inspectorSettings';

export interface ChaseCameraParams {
  distance: number;
  height: number;
  lookAhead: number;
  lookHeight: number;
  positionStiffness: number;
  positionDamping: number;
  /** Seconds for the camera heading to catch the car. */
  headingLag: number;
  /** Seconds for the look point to catch the aim point. */
  lookLag: number;
  orbitSensitivity: number;
  pitchMin: number;
  pitchMax: number;
  fov: number;
  /** Seconds after the last look input before the view returns, while moving. */
  resetDelay: number;
  /** Horizontal speed required before the return timer runs. */
  resetSpeedKmh: number;
  /** How quickly the manual look springs back, in 1/seconds. */
  returnStiffness: number;
  /** Extra chase distance (m) at speedPullRefKmh. Positive pulls back; negative moves in to offset lag. */
  speedPull: number;
  /** Speed at which Speed pull is fully applied. Faster than this keeps adding pull. */
  speedPullRefKmh: number;
  /** Chase and follow aim. Heading stays on the chassis. */
  wheelFocus: 'chassis' | 'FL' | 'FR' | 'RL' | 'RR';
}

export const CHASE_CAMERA_DEFAULTS: ChaseCameraParams = {
  distance: 7.5,
  height: 2.2,
  lookAhead: 4,
  lookHeight: 1,
  positionStiffness: 6,
  positionDamping: 4.5,
  headingLag: 0.35,
  lookLag: 0.2,
  orbitSensitivity: 0.004,
  pitchMin: -0.35,
  pitchMax: 0.8,
  fov: 55,
  resetDelay: 2.5,
  resetSpeedKmh: 8,
  returnStiffness: 2.5,
  speedPull: 3,
  speedPullRefKmh: 100,
  wheelFocus: 'chassis',
};

type Listener = () => void;

class ChaseCameraConfigStore {
  private data: ChaseCameraParams = { ...CHASE_CAMERA_DEFAULTS };
  private listeners = new Set<Listener>();

  get params(): ChaseCameraParams {
    return this.data;
  }

  set(patch: Partial<ChaseCameraParams>, notifyPersist = true): void {
    this.data = { ...this.data, ...patch };
    this.listeners.forEach((listener) => listener());
    if (notifyPersist) scheduleInspectorPersist();
  }

  importParams(params: Partial<ChaseCameraParams>): void {
    this.data = { ...CHASE_CAMERA_DEFAULTS, ...params };
    this.listeners.forEach((listener) => listener());
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): ChaseCameraParams => this.data;
}

export const chaseCameraConfig = new ChaseCameraConfigStore();

export function useChaseCameraParams(): ChaseCameraParams {
  return useSyncExternalStore(
    chaseCameraConfig.subscribe,
    chaseCameraConfig.getSnapshot,
  );
}
