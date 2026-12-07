import * as THREE from 'three';
import * as RAPIER from '@dimforge/rapier3d-compat';
import type {
  CornerLinkPoints,
  DoubleWishboneCorner,
} from '../physics/suspension/DoubleWishboneCorner';
import type { VehicleConfig } from '../physics/VehicleConfig';
import {
  applyChassisShellLook,
  createChassisFrameMaterial,
} from './chassisFrameMaterial';

type LinkKey = keyof CornerLinkPoints;

interface Rod {
  mesh: THREE.Mesh;
  from: LinkKey;
  to: LinkKey;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

class CornerVisual {
  readonly root = new THREE.Group();
  private hubGroup: THREE.Group;
  private rods: Rod[] = [];

  constructor(config: VehicleConfig, materials: {
    armMat: THREE.Material;
    uprightMat: THREE.Material;
    coilMat: THREE.Material;
    tieRodMat: THREE.Material;
    hubMat: THREE.Material;
  }) {
    const addRod = (
      from: LinkKey,
      to: LinkKey,
      radius: number,
      mat: THREE.Material,
    ) => {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, 1, 10),
        mat,
      );
      mesh.castShadow = true;
      this.root.add(mesh);
      this.rods.push({ mesh, from, to });
    };

    addRod('upperPivotFront', 'upperBall', 0.018, materials.armMat);
    addRod('upperPivotRear', 'upperBall', 0.018, materials.armMat);
    addRod('lowerPivotFront', 'lowerBall', 0.022, materials.armMat);
    addRod('lowerPivotRear', 'lowerBall', 0.022, materials.armMat);
    addRod('upperBall', 'lowerBall', 0.03, materials.uprightMat);
    addRod('upperBall', 'wheelCenter', 0.02, materials.uprightMat);
    addRod('lowerBall', 'wheelCenter', 0.02, materials.uprightMat);
    addRod('tieRodInner', 'tieRodOuter', 0.014, materials.tieRodMat);
    addRod('coilChassis', 'coilLower', 0.045, materials.coilMat);

    this.hubGroup = new THREE.Group();
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(
        config.tire.radius,
        config.tire.radius,
        config.tire.width,
        32,
      ),
      materials.hubMat,
    );
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(
        config.tire.radius * 0.55,
        config.tire.radius * 0.55,
        config.tire.width * 1.02,
        12,
      ),
      new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.5 }),
    );
    rim.rotation.z = Math.PI / 2;
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(config.tire.width * 1.06, config.tire.radius * 0.9, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xe05050 }),
    );
    spoke.position.y = config.tire.radius * 0.1;
    this.hubGroup.add(tire);
    this.hubGroup.add(rim);
    this.hubGroup.add(spoke);
    this.root.add(this.hubGroup);
  }

  update(corner: DoubleWishboneCorner): void {
    this.syncMesh(this.hubGroup, corner.hub);
    const pts = corner.worldLinkPoints();
    for (const rod of this.rods) {
      const p = pts[rod.from];
      const q = pts[rod.to];
      _a.set(p.x, p.y, p.z);
      _b.set(q.x, q.y, q.z);
      _dir.subVectors(_b, _a);
      const len = _dir.length();
      if (len < 1e-6) {
        rod.mesh.visible = false;
        continue;
      }
      rod.mesh.visible = true;
      rod.mesh.position.addVectors(_a, _b).multiplyScalar(0.5);
      rod.mesh.quaternion.setFromUnitVectors(_up, _dir.divideScalar(len));
      rod.mesh.scale.set(1, len, 1);
    }
  }

  private syncMesh(obj: THREE.Object3D, body: RAPIER.RigidBody): void {
    const t = body.translation();
    const r = body.rotation();
    obj.position.set(t.x, t.y, t.z);
    obj.quaternion.set(r.x, r.y, r.z, r.w);
  }
}

export interface SuspensionRendererOptions {
  drawStub?: boolean;
}

export class SuspensionRenderer {
  readonly root = new THREE.Group();
  private stubMesh: THREE.Mesh | null = null;
  private rackMesh: THREE.Mesh | null = null;
  private cornerVisuals: CornerVisual[] = [];
  private readonly drawStub: boolean;
  private readonly rackHalfSpan: number;

  constructor(
    config: VehicleConfig,
    cornerCount = 1,
    options: SuspensionRendererOptions = {},
  ) {
    this.drawStub = options.drawStub !== false;
    this.rackHalfSpan = cornerCount > 1 ? 0.2 : 0.12;
    const materials = {
      armMat: new THREE.MeshStandardMaterial({
        color: 0x8a96a3,
        metalness: 0.5,
        roughness: 0.45,
      }),
      uprightMat: new THREE.MeshStandardMaterial({
        color: 0xc0874a,
        metalness: 0.4,
        roughness: 0.5,
      }),
      coilMat: new THREE.MeshStandardMaterial({
        color: 0xd8b13a,
        metalness: 0.3,
        roughness: 0.4,
      }),
      tieRodMat: new THREE.MeshStandardMaterial({
        color: 0x6fa8dc,
        metalness: 0.5,
        roughness: 0.4,
      }),
      hubMat: new THREE.MeshStandardMaterial({
        color: 0x1a1a1a,
        roughness: 0.9,
      }),
    };

    const stubW = cornerCount > 1 ? 2.4 : 1;
    const stubD = cornerCount > 1 ? 1.6 : 1.6;
    if (this.drawStub) {
      this.stubMesh = new THREE.Mesh(
        new THREE.BoxGeometry(stubW, 0.4, stubD),
        createChassisFrameMaterial(),
      );
      applyChassisShellLook(this.stubMesh);
      this.root.add(this.stubMesh);
    }

    for (let i = 0; i < cornerCount; i++) {
      const cv = new CornerVisual(config, materials);
      this.cornerVisuals.push(cv);
      this.root.add(cv.root);
    }

    this.rackMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, this.rackHalfSpan * 2, 10),
      materials.tieRodMat,
    );
    this.rackMesh.rotation.z = Math.PI / 2;
    this.rackMesh.castShadow = true;
    this.rackMesh.visible = false;
    this.root.add(this.rackMesh);
  }

  update(
    chassisStub: RAPIER.RigidBody,
    corners: DoubleWishboneCorner[],
    steeringRack: RAPIER.RigidBody | null = null,
  ): void {
    if (this.stubMesh) {
      this.syncMesh(this.stubMesh, chassisStub);
    }
    if (this.rackMesh) {
      if (steeringRack) {
        this.rackMesh.visible = true;
        this.syncMesh(this.rackMesh, steeringRack);
      } else {
        this.rackMesh.visible = false;
      }
    }
    for (let i = 0; i < this.cornerVisuals.length; i++) {
      const corner = corners[i];
      if (corner) {
        this.cornerVisuals[i].update(corner);
      }
    }
  }

  private syncMesh(obj: THREE.Object3D, body: RAPIER.RigidBody): void {
    const t = body.translation();
    const r = body.rotation();
    obj.position.set(t.x, t.y, t.z);
    obj.quaternion.set(r.x, r.y, r.z, r.w);
  }
}