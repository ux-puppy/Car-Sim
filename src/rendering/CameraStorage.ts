import type { CameraMode } from './Camera';
import type { RigKind } from '../physics/SuspensionRig';

export const CAMERA_PERSIST_KEY = 'car-sim-camera-persist';
export const CAMERA_LINK_KEY = 'car-sim-camera-link';
export const CAMERA_STATE_KEY = 'car-sim-camera-state-v1';

export interface SavedCameraState {
  version: 1;
  mode: CameraMode;
  linkPivotToBody: boolean;
  freePivot: { x: number; y: number; z: number };
  chassisPivotOffset: { x: number; y: number; z: number };
  spherical: { radius: number; phi: number; theta: number };
}

export function readPersistCamera(): boolean {
  try {
    return localStorage.getItem(CAMERA_PERSIST_KEY) === '1';
  } catch {
    return false;
  }
}

export function writePersistCamera(enabled: boolean): void {
  try {
    localStorage.setItem(CAMERA_PERSIST_KEY, enabled ? '1' : '0');
  } catch {
    /* ignore */
  }
}

export function readLinkPivotToBody(): boolean {
  try {
    const v = localStorage.getItem(CAMERA_LINK_KEY);
    if (v === null) return true;
    return v === '1';
  } catch {
    return true;
  }
}

export function writeLinkPivotToBody(linked: boolean): void {
  try {
    localStorage.setItem(CAMERA_LINK_KEY, linked ? '1' : '0');
  } catch {
    /* ignore */
  }
}

export function loadSavedCameraState(): SavedCameraState | null {
  try {
    const raw = localStorage.getItem(CAMERA_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedCameraState;
    if (parsed?.version !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCameraState(state: SavedCameraState): void {
  try {
    localStorage.setItem(CAMERA_STATE_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

let sessionCamera: { rig: RigKind; state: SavedCameraState } | null = null;

/** Keep the last view across a same-rig scene rebuild (body size, axles, …). */
export function rememberSessionCamera(rig: RigKind, state: SavedCameraState): void {
  sessionCamera = { rig, state };
}

export function peekSessionCamera(rig: RigKind): SavedCameraState | null {
  if (!sessionCamera || sessionCamera.rig !== rig) return null;
  return sessionCamera.state;
}