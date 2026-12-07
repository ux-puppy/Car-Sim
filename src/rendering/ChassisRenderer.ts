import * as THREE from 'three';
import * as RAPIER from '@dimforge/rapier3d-compat';
import type { VehicleConfig } from '../physics/VehicleConfig';
import {
  applyChassisShellLook,
  createChassisFrameMaterial,
} from './chassisFrameMaterial';

export class ChassisRenderer {
  readonly root = new THREE.Group();
  private frontMesh: THREE.Mesh;
  private rearMesh: THREE.Mesh;

  constructor(config: VehicleConfig) {
    const halfLen = config.dimensions.halfSectionLength;
    const halfW = config.dimensions.trackWidth * 0.55;
    const halfH = 0.45;

    this.frontMesh = new THREE.Mesh(
      new THREE.BoxGeometry(halfW * 2, halfH * 2, halfLen * 2),
      createChassisFrameMaterial(),
    );
    this.rearMesh = new THREE.Mesh(
      new THREE.BoxGeometry(halfW * 2, halfH * 2, halfLen * 2),
      createChassisFrameMaterial(),
    );
    applyChassisShellLook(this.frontMesh);
    applyChassisShellLook(this.rearMesh);

    this.root.add(this.frontMesh, this.rearMesh);
  }

  update(
    frontChassis: RAPIER.RigidBody,
    rearChassis: RAPIER.RigidBody,
  ): void {
    this.syncMesh(this.frontMesh, frontChassis);
    this.syncMesh(this.rearMesh, rearChassis);
  }

  private syncMesh(obj: THREE.Object3D, body: RAPIER.RigidBody): void {
    const t = body.translation();
    const r = body.rotation();
    obj.position.set(t.x, t.y, t.z);
    obj.quaternion.set(r.x, r.y, r.z, r.w);
  }
}