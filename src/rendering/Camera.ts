import * as THREE from 'three';
import type { SavedCameraState } from './CameraStorage';
import { chaseCameraConfig } from './CameraConfig';

export type CameraMode = 'follow' | 'orbit' | 'chase';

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
  private chaseReady = false;
  private laggedYaw = 0;
  private yawOffset = 0;
  private pitchOffset = 0;
  private lookOffset = new THREE.Vector3();
  private chasePos = new THREE.Vector3();
  private chaseVel = new THREE.Vector3();
  private lookPoint = new THREE.Vector3();
  private resetTimer = 0;
  /** While > 0, camera copies the target pose instead of springing / lerping. */
  private snapRemaining = 0;
  private readonly _forward = new THREE.Vector3();
  private readonly _desired = new THREE.Vector3();
  private readonly _lookDesired = new THREE.Vector3();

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

  /** Next chase update snaps onto the car instead of springing in from the previous view. */
  armChase(): void {
    this.chaseReady = false;
    this.yawOffset = 0;
    this.pitchOffset = 0;
    this.lookOffset.set(0, 0, 0);
    this.resetTimer = 0;
    this.chaseVel.set(0, 0, 0);
  }

  /** Hold the camera on the target pose (no lerp / spring) for a short settle. */
  snapToTarget(durationSec = 0.4): void {
    this.snapRemaining = Math.max(0, durationSec);
    this.chaseReady = false;
    this.chaseVel.set(0, 0, 0);
  }

  addChaseOrbit(dx: number, dy: number): void {
    const params = chaseCameraConfig.params;
    this.yawOffset -= dx * params.orbitSensitivity;
    this.pitchOffset = clamp(
      this.pitchOffset - dy * params.orbitSensitivity,
      params.pitchMin,
      params.pitchMax,
    );
    this.resetTimer = params.resetDelay;
  }

  addChasePan(dx: number, dy: number): void {
    this.perspective.updateMatrixWorld();
    this._right.setFromMatrixColumn(this.perspective.matrixWorld, 0).normalize();
    this._up.setFromMatrixColumn(this.perspective.matrixWorld, 1).normalize();
    const scale = chaseCameraConfig.params.distance * 0.0025;
    this.lookOffset.addScaledVector(this._right, -dx * scale);
    this.lookOffset.addScaledVector(this._up, dy * scale);
    this.resetTimer = chaseCameraConfig.params.resetDelay;
  }

  adjustChaseDistance(deltaY: number): void {
    const params = chaseCameraConfig.params;
    const distance = clamp(params.distance + deltaY * 0.005, 2, 30);
    chaseCameraConfig.set({ distance });
  }

  update(
    followPos: THREE.Vector3,
    followQuat: THREE.Quaternion,
    dt = 1 / 60,
    horizontalSpeedMs = 0,
    tight = false,
  ): void {
    const snapping = this.snapRemaining > 0;
    if (snapping) {
      this.snapRemaining = Math.max(0, this.snapRemaining - Math.max(0, dt));
    }
    if (this.mode === 'chase') {
      this.updateChase(followPos, followQuat, dt, horizontalSpeedMs, snapping, tight);
      return;
    }
    if (this.perspective.fov !== 55) {
      this.perspective.fov = 55;
      this.perspective.updateProjectionMatrix();
    }

    if (this.mode === 'follow' && this.linkPivotToBody) {
      const aim = this.aimPoint(followPos);
      const back = (tight ? new THREE.Vector3(0, 0.55, -2.2) : new THREE.Vector3(0, 2.8, -7.5)).applyQuaternion(followQuat);
      const desired = aim.clone().add(back);
      if (snapping) this.perspective.position.copy(desired);
      else this.perspective.position.lerp(desired, 0.08);
      const lookAt = aim.clone().add(new THREE.Vector3(0, tight ? 0.15 : 1, 0));
      this.perspective.lookAt(lookAt);
      return;
    }
    if (tight && snapping && this.orbitSpherical.radius > 4) {
      this.orbitSpherical.radius = 2.8;
    }

    if (this.linkPivotToBody) {
      const aim = this.aimPoint(followPos);
      if (snapping) this.orbitTarget.copy(aim);
      else this.orbitTarget.lerp(aim, 0.1);
    } else {
      this.orbitTarget.copy(this.freePivot);
    }
    this.orbitOffset.setFromSpherical(this.orbitSpherical);
    this.perspective.position.copy(this.orbitTarget).add(this.orbitOffset);
    this.perspective.lookAt(
      this.orbitTarget.x,
      this.orbitTarget.y + (tight ? 0.15 : 1),
      this.orbitTarget.z,
    );
  }

  private updateChase(
    followPos: THREE.Vector3,
    followQuat: THREE.Quaternion,
    dt: number,
    horizontalSpeedMs: number,
    snapping = false,
    tight = false,
  ): void {
    const params = chaseCameraConfig.params;
    const step = Math.min(0.05, Math.max(0, dt));
    if (this.perspective.fov !== params.fov) {
      this.perspective.fov = params.fov;
      this.perspective.updateProjectionMatrix();
    }

    this._forward.set(0, 0, 1).applyQuaternion(followQuat);
    const vehicleYaw = Math.atan2(this._forward.x, this._forward.z);
    if (!this.chaseReady || snapping) {
      this.laggedYaw = vehicleYaw;
      this.chaseReady = true;
      this.placeChase(followPos, params, true, 0, horizontalSpeedMs * 3.6, tight);
      return;
    }

    const headingAlpha = 1 - Math.exp(-step / Math.max(0.02, params.headingLag));
    this.laggedYaw = dampAngle(this.laggedYaw, vehicleYaw, headingAlpha);

    const speedKmh = horizontalSpeedMs * 3.6;
    if (speedKmh >= params.resetSpeedKmh) this.resetTimer -= step;
    if (this.resetTimer <= 0) {
      const back = 1 - Math.exp(-step * Math.max(0, params.returnStiffness));
      this.yawOffset += (0 - this.yawOffset) * back;
      this.pitchOffset += (0 - this.pitchOffset) * back;
      this.lookOffset.multiplyScalar(1 - back);
    }

    this.placeChase(followPos, params, false, step, speedKmh, tight);
  }

  private placeChase(
    followPos: THREE.Vector3,
    params: {
      distance: number;
      height: number;
      lookAhead: number;
      lookHeight: number;
      positionStiffness: number;
      positionDamping: number;
      lookLag: number;
      speedPull: number;
      speedPullRefKmh: number;
    },
    snap: boolean,
    step = 0,
    speedKmh = 0,
    tight = false,
  ): void {
    const extra =
      params.speedPull *
      (Math.max(0, speedKmh) / Math.max(1, params.speedPullRefKmh));
    const distance = tight ? 2.2 : clamp(params.distance + extra, 2, 40);
    const height = tight ? 0.45 : params.height;
    const lookAhead = tight ? 0 : params.lookAhead;
    const lookHeight = tight ? 0.12 : params.lookHeight;
    const yaw = this.laggedYaw + this.yawOffset;
    const pitch = this.pitchOffset;
    const horiz = distance * Math.cos(pitch);
    this._desired.set(
      followPos.x - Math.sin(yaw) * horiz,
      followPos.y + height + Math.sin(pitch) * distance,
      followPos.z - Math.cos(yaw) * horiz,
    );
    this._lookDesired.set(
      followPos.x + Math.sin(this.laggedYaw) * lookAhead,
      followPos.y + lookHeight,
      followPos.z + Math.cos(this.laggedYaw) * lookAhead,
    );
    this._lookDesired.add(this.lookOffset);

    if (snap) {
      this.chasePos.copy(this._desired);
      this.chaseVel.set(0, 0, 0);
      this.lookPoint.copy(this._lookDesired);
    } else {
      const errorX = this._desired.x - this.chasePos.x;
      const errorY = this._desired.y - this.chasePos.y;
      const errorZ = this._desired.z - this.chasePos.z;
      this.chaseVel.x +=
        (params.positionStiffness * errorX - params.positionDamping * this.chaseVel.x) * step;
      this.chaseVel.y +=
        (params.positionStiffness * errorY - params.positionDamping * this.chaseVel.y) * step;
      this.chaseVel.z +=
        (params.positionStiffness * errorZ - params.positionDamping * this.chaseVel.z) * step;
      this.chasePos.addScaledVector(this.chaseVel, step);
      const lookAlpha = 1 - Math.exp(-step / Math.max(0.02, params.lookLag));
      this.lookPoint.lerp(this._lookDesired, lookAlpha);
    }

    this.perspective.position.copy(this.chasePos);
    this.perspective.lookAt(this.lookPoint);
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function dampAngle(current: number, target: number, alpha: number): number {
  const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + delta * alpha;
}