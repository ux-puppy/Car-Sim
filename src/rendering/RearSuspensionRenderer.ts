import * as THREE from 'three';
import * as RAPIER from '@dimforge/rapier3d-compat';
import type {
  RearLinkPoints,
  SolidAxleRear,
} from '../physics/suspension/SolidAxleRear';
import type { VehicleConfig } from '../physics/VehicleConfig';
import {
  applyChassisShellLook,
  createChassisFrameMaterial,
} from './chassisFrameMaterial';

type LinkKey = keyof RearLinkPoints;

interface Rod {
  mesh: THREE.Mesh;
  from: LinkKey;
  to: LinkKey;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export interface RearSuspensionRendererOptions {
  drawStub?: boolean;
}

export class RearSuspensionRenderer {
  readonly root = new THREE.Group();
  private stubMesh: THREE.Mesh | null = null;
  private readonly drawStub: boolean;
  private axleMesh: THREE.Mesh;
  private hubLeft: THREE.Group;
  private hubRight: THREE.Group;
  private rods: Rod[] = [];

  constructor(
    config: VehicleConfig,
    options: RearSuspensionRendererOptions = {},
  ) {
    this.drawStub = options.drawStub !== false;
    const linkMat = new THREE.MeshStandardMaterial({
      color: 0x7a8a96,
      metalness: 0.45,
      roughness: 0.5,
    });
    const panhardMat = new THREE.MeshStandardMaterial({
      color: 0x6fa8dc,
      metalness: 0.5,
      roughness: 0.4,
    });
    const coilMat = new THREE.MeshStandardMaterial({
      color: 0xd8b13a,
      metalness: 0.3,
      roughness: 0.4,
    });
    const axleMat = new THREE.MeshStandardMaterial({
      color: 0x4a4a52,
      metalness: 0.55,
      roughness: 0.45,
    });
    const hubMat = new THREE.MeshStandardMaterial({
      color: 0x1a1a1a,
      roughness: 0.9,
    });

    if (this.drawStub) {
      this.stubMesh = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 0.4, 1.7),
        createChassisFrameMaterial(),
      );
      applyChassisShellLook(this.stubMesh);
      this.root.add(this.stubMesh);
    }

    this.axleMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 0.18, 0.22),
      axleMat,
    );
    this.axleMesh.castShadow = true;
    this.root.add(this.axleMesh);

    const addRod = (from: LinkKey, to: LinkKey, radius: number, mat: THREE.Material) => {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, 1, 10),
        mat,
      );
      mesh.castShadow = true;
      this.root.add(mesh);
      this.rods.push({ mesh, from, to });
    };

    addRod('upperLinkChassisLeft', 'upperLinkAxleLeft', 0.016, linkMat);
    addRod('upperLinkChassisRight', 'upperLinkAxleRight', 0.016, linkMat);
    addRod('lowerLinkChassisLeft', 'lowerLinkAxleLeft', 0.02, linkMat);
    addRod('lowerLinkChassisRight', 'lowerLinkAxleRight', 0.02, linkMat);
    addRod('panhardChassis', 'panhardAxle', 0.015, panhardMat);
    addRod('coiloverChassisLeft', 'coiloverAxleLeft', 0.042, coilMat);
    addRod('coiloverChassisRight', 'coiloverAxleRight', 0.042, coilMat);

    const makeHub = () => {
      const g = new THREE.Group();
      const tire = new THREE.Mesh(
        new THREE.CylinderGeometry(
          config.tire.radius,
          config.tire.radius,
          config.tire.width,
          32,
        ),
        hubMat,
      );
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(config.tire.width * 1.06, config.tire.radius * 0.9, 0.04),
        new THREE.MeshStandardMaterial({ color: 0x50a0e0 }),
      );
      spoke.position.y = config.tire.radius * 0.1;
      g.add(tire);
      g.add(spoke);
      return g;
    };
    this.hubLeft = makeHub();
    this.hubRight = makeHub();
    this.root.add(this.hubLeft, this.hubRight);
  }

  update(chassisStub: RAPIER.RigidBody, rear: SolidAxleRear): void {
    if (this.stubMesh) {
      this.syncMesh(this.stubMesh, chassisStub);
    }
    this.syncMesh(this.axleMesh, rear.axleHousing);
    this.syncMesh(this.hubLeft, rear.hubLeft);
    this.syncMesh(this.hubRight, rear.hubRight);

    const pts = rear.worldLinkPoints();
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