import * as THREE from 'three';
import type { SavedCameraState } from './CameraStorage';

export type CameraMode = 'follow' | 'orbit';

export class SimCamera {
  readonly perspective = new THREE.PerspectiveCamera(55, 1, 0.1, 250);
  readonly orbitTarget = new THREE.Vector3();
  private orbitOffset = new THREE.Vector3(8, 5, 10);
  private orbitSpherical = new THREE.Spherical(12, Math.PI / 4, 0.6);
  private targetOffset = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _up = new THREE.Vector3();
  private readonly _aim = new THREE.Vector3();
  /** World-space orbit pivot when unlinked from the chassis. */
  readonly freePivot = new THREE.Vector3();
  /** When true, the orbit pivot follows the chassis (plus chassisPivotOffset). */
  linkPivotToBody = true;
  mode: CameraMode = 'follow';

  constructor() {
    this.perspective.position.set(0, 4, 10);
  }

  resize(aspect: number): void {
    this.perspective.aspect = aspect;
    this.perspective.updateProjectionMatrix();
  }

  /** Blender-style rotate view (MMB drag): orbit around the pivot, including below horizon. */
  setOrbitFromPointer(dx: number, dy: number): void {
    const sens = 0.004;
    this.orbitSpherical.theta -= dx * sens;
    this.orbitSpherical.phi = Math.max(
      0.02,
      Math.min(Math.PI - 0.02, this.orbitSpherical.phi - dy * sens),
    );
  }

  zoom(delta: number): void {
    this.orbitSpherical.radius = Math.max(
      2,
      Math.min(80, this.orbitSpherical.radius + delta * 0.05),
    );
  }

  /** Scroll wheel: dolly and shift pivot toward the cursor (Blender zoom-to-mouse). */
  zoomWheel(deltaY: number, ndcX: number, ndcY: number): void {
    const before = this.orbitSpherical.radius;
    this.zoom(deltaY * 0.28);
    const dolly = this.orbitSpherical.radius - before;
    this.shiftPivotTowardNdc(ndcX, ndcY, dolly * 0.12);
  }

  /** Ctrl + MMB vertical drag: up zooms in, down zooms out. */
  zoomFromDrag(dy: number): void {
    this.zoom(-dy * 0.35);
  }

  /** Shift + MMB drag: pan in the view plane. */
  pan(dx: number, dy: number): void {
    this.perspective.updateMatrixWorld();
    this._right.setFromMatrixColumn(this.perspective.matrixWorld, 0).normalize();
    this._up.setFromMatrixColumn(this.perspective.matrixWorld, 1).normalize();
    const scale = this.orbitSpherical.radius * 0.0025;
    const deltaRight = -dx * scale;
    const deltaUp = dy * scale;
    if (this.linkPivotToBody) {
      this.targetOffset.addScaledVector(this._right, deltaRight);
      this.targetOffset.addScaledVector(this._up, deltaUp);
    } else {
      this.freePivot.addScaledVector(this._right, deltaRight);
      this.freePivot.addScaledVector(this._up, deltaUp);
    }
  }

  private shiftPivotTowardNdc(ndcX: number, ndcY: number, amount: number): void {
    if (Math.abs(amount) < 1e-6) return;
    this.perspective.updateMatrixWorld();
    this._right.setFromMatrixColumn(this.perspective.matrixWorld, 0).normalize();
    this._up.setFromMatrixColumn(this.perspective.matrixWorld, 1).normalize();
    if (this.linkPivotToBody) {
      this.targetOffset.addScaledVector(this._right, ndcX * amount);
      this.targetOffset.addScaledVector(this._up, ndcY * amount);
    } else {
      this.freePivot.addScaledVector(this._right, ndcX * amount);
      this.freePivot.addScaledVector(this._up, ndcY * amount);
    }
  }

  setLinkPivotToBody(linked: boolean, followPos?: THREE.Vector3): void {
    if (linked === this.linkPivotToBody) return;
    if (!linked) {
      this.freePivot.copy(this.orbitTarget);
      if (this.mode === 'follow') {
        this.mode = 'orbit';
      }
    } else if (followPos) {
      this.targetOffset.copy(this.freePivot).sub(followPos);
    }
    this.linkPivotToBody = linked;
  }

  reset(target: THREE.Vector3): void {
    this.orbitTarget.copy(target);
    this.freePivot.copy(target);
    this.targetOffset.set(0, 0, 0);
    this.orbitSpherical.set(12, Math.PI / 3, 0.5);
  }

  captureState(): SavedCameraState {
    return {
      version: 1,
      mode: this.mode,
      linkPivotToBody: this.linkPivotToBody,
      freePivot: {
        x: this.freePivot.x,
        y: this.freePivot.y,
        z: this.freePivot.z,
      },
      chassisPivotOffset: {
        x: this.targetOffset.x,
        y: this.targetOffset.y,
        z: this.targetOffset.z,
      },
      spherical: {
        radius: this.orbitSpherical.radius,
        phi: this.orbitSpherical.phi,
        theta: this.orbitSpherical.theta,
      },
    };
  }

  applyState(state: SavedCameraState): void {
    this.mode = state.mode;
    this.linkPivotToBody = state.linkPivotToBody;
    this.freePivot.set(state.freePivot.x, state.freePivot.y, state.freePivot.z);
    this.targetOffset.set(
      state.chassisPivotOffset.x,
      state.chassisPivotOffset.y,
      state.chassisPivotOffset.z,
    );
    this.orbitSpherical.radius = state.spherical.radius;
    this.orbitSpherical.phi = state.spherical.phi;
    this.orbitSpherical.theta = state.spherical.theta;
    this.orbitTarget.copy(this.freePivot);
  }

  private aimPoint(followPos: THREE.Vector3): THREE.Vector3 {
    return this._aim.copy(followPos).add(this.targetOffset);
  }

  update(followPos: THREE.Vector3, followQuat: THREE.Quaternion): void {
    if (this.mode === 'follow' && this.linkPivotToBody) {
      const aim = this.aimPoint(followPos);
      const back = new THREE.Vector3(0, 2.8, -7.5).applyQuaternion(followQuat);
      const desired = aim.clone().add(back);
      this.perspective.position.lerp(desired, 0.08);
      const lookAt = aim.clone().add(new THREE.Vector3(0, 1, 0));
      this.perspective.lookAt(lookAt);
      return;
    }

    if (this.linkPivotToBody) {
      this.orbitTarget.lerp(this.aimPoint(followPos), 0.1);
    } else {
      this.orbitTarget.copy(this.freePivot);
    }
    this.orbitOffset.setFromSpherical(this.orbitSpherical);
    this.perspective.position.copy(this.orbitTarget).add(this.orbitOffset);
    this.perspective.lookAt(
      this.orbitTarget.x,
      this.orbitTarget.y + 1,
      this.orbitTarget.z,
    );
  }
}