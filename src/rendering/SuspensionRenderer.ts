import * as THREE from 'three';
import * as RAPIER from '@dimforge/rapier3d-compat';
import type { CornerLinkPoints } from '../physics/suspension/DoubleWishboneCorner';
import type { IWheelCorner } from '../physics/suspension/WheelCorner';
import type { VehicleConfig } from '../physics/VehicleConfig';
import {
  applyChassisShellLook,
  createChassisFrameMaterial,
} from './chassisFrameMaterial';
import { tyreSimUsesCage, vehicleConfig } from '../physics/VehicleConfig';
import { cylinderTyreCage } from '../physics/tire/pressureTyre';
import { softTyreLocalPositions, tyreCage } from '../physics/tire/softTyre';
import {
  bindTyreCage,
  createSoftCageMesh,
  createSolidCageMesh,
  updateSoftCageMesh,
  writeTyreCage,
} from './tyreCage';
import { createRoundedTyreGeometry } from './tyreSimMesh';
import { createTyreMesh, tyreDeformHandle } from './tyreVisual';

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

function hideRubberMaterials(root: THREE.Object3D): void {
  const handle = tyreDeformHandle(root);
  for (const material of handle?.rubber ?? []) {
    material.transparent = true;
    material.opacity = 0;
    material.depthWrite = false;
  }
}

const _contact = new THREE.Vector3();
const _force = new THREE.Vector3();
const _q = new THREE.Quaternion();

class CornerVisual {
  readonly root = new THREE.Group();
  private hubGroup: THREE.Group;
  private tyreRoot: THREE.Object3D;
  private simMesh: THREE.Mesh;
  private patch: THREE.Mesh;
  private normalArrow: THREE.ArrowHelper;
  private longArrow: THREE.ArrowHelper;
  private latArrow: THREE.ArrowHelper;
  private rods: Rod[] = [];
  private simView = false;
  private softMode = false;
  private pressureMode = false;
  private cylinderMesh: THREE.Mesh | null = null;

  constructor(
    config: VehicleConfig,
    materials: {
      armMat: THREE.Material;
      uprightMat: THREE.Material;
      coilMat: THREE.Material;
      tieRodMat: THREE.Material;
      hubMat: THREE.Material;
    },
    tyrePrototype: THREE.Object3D | null,
    leftSide: boolean,
  ) {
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
    this.tyreRoot = createTyreMesh(config, tyrePrototype, { leftSide });
    this.hubGroup.add(this.tyreRoot);
    this.softMode = tyreSimUsesCage(config.tire.simModel);
    this.pressureMode = config.tire.simModel === 'pressure';
    if (this.pressureMode) {
      const cage = cylinderTyreCage(config.tire);
      this.cylinderMesh = createSolidCageMesh(cage);
      this.hubGroup.add(this.cylinderMesh);
      hideRubberMaterials(this.tyreRoot);
      this.simMesh = createSoftCageMesh(cage);
    } else if (this.softMode) {
      const cage = tyreCage(config.tire);
      bindTyreCage(this.tyreRoot, cage);
      this.simMesh = createSoftCageMesh(cage);
    } else {
      const simGeo = createRoundedTyreGeometry(config.tire);
      this.simMesh = new THREE.Mesh(
        simGeo,
        new THREE.MeshBasicMaterial({
          color: 0x7ec8ff,
          wireframe: true,
          transparent: true,
          opacity: 0.85,
        }),
      );
    }
    this.simMesh.visible = false;
    this.hubGroup.add(this.simMesh);
    this.patch = new THREE.Mesh(
      new THREE.CircleGeometry(config.tire.width * 0.45, 16),
      new THREE.MeshBasicMaterial({
        color: 0xffcc66,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      }),
    );
    this.patch.visible = false;
    this.normalArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(),
      0.35,
      0x66ddff,
    );
    this.longArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(),
      0.4,
      0xff6644,
    );
    this.latArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(),
      0.4,
      0x66ff88,
    );
    this.normalArrow.visible = false;
    this.longArrow.visible = false;
    this.latArrow.visible = false;
    this.root.add(this.hubGroup, this.patch, this.normalArrow, this.longArrow, this.latArrow);
  }

  setSimView(on: boolean): void {
    this.simView = on;
    const handle = tyreDeformHandle(this.tyreRoot);
    for (const material of handle?.rubber ?? []) {
      const hide = on || this.pressureMode;
      material.transparent = hide;
      material.opacity = hide ? 0 : 1;
      material.depthWrite = !hide;
    }
    this.simMesh.visible = on;
    if (this.cylinderMesh) this.cylinderMesh.visible = !on;
    if (!on) {
      this.patch.visible = false;
      this.normalArrow.visible = false;
      this.longArrow.visible = false;
      this.latArrow.visible = false;
    }
  }

  update(corner: IWheelCorner): void {
    this.syncMesh(this.hubGroup, corner.hub);
    const handle = tyreDeformHandle(this.tyreRoot);
    const contact = corner.tireContact;
    if (handle) {
      handle.dir.set(contact.hubLocalX, contact.hubLocalY, contact.hubLocalZ);
      if (handle.dir.lengthSq() < 1e-8) handle.dir.set(0, -1, 0);
      const tire = vehicleConfig.tire;
      if (this.pressureMode && this.cylinderMesh) {
        handle.compress.value = 0;
        handle.bulge.value = 0;
        const cage = cylinderTyreCage(tire);
        const live = softTyreLocalPositions(corner.hub) ?? cage.rest;
        updateSoftCageMesh(this.cylinderMesh, live);
        this.cylinderMesh.geometry.computeVertexNormals();
        updateSoftCageMesh(this.simMesh, live);
      } else if (this.softMode) {
        handle.compress.value = 0;
        handle.bulge.value = 0;
        const cage = tyreCage(tire);
        const live = softTyreLocalPositions(corner.hub) ?? cage.rest;
        writeTyreCage(this.tyreRoot, cage, live);
        updateSoftCageMesh(this.simMesh, live);
      } else {
        const squash = Math.min(0.85, contact.compression * tire.deformGain);
        handle.compress.value = squash;
        handle.bulge.value = squash * tire.bulgeAmount;
        handle.sharpness.value = tire.patchSharpness;
        handle.innerRadius.value = handle.sectionRadius * tire.beadFraction;
      }
    }
    if (this.simView) {
      const show = contact.inContact || contact.compression > 0.01;
      this.patch.visible = show;
      this.normalArrow.visible = show;
      this.longArrow.visible = contact.inContact;
      this.latArrow.visible = contact.inContact;
      _contact.set(contact.pointX, contact.pointY, contact.pointZ);
      this.patch.position.copy(_contact);
      this.patch.lookAt(
        _contact.x + contact.normalX,
        _contact.y + contact.normalY,
        _contact.z + contact.normalZ,
      );
      this.normalArrow.position.copy(_contact);
      this.normalArrow.setDirection(
        _dir.set(contact.normalX, contact.normalY, contact.normalZ).normalize(),
      );
      const frame = corner.wheelFrame();
      const fr = frame.rotation();
      _q.set(fr.x, fr.y, fr.z, fr.w);
      const longLen = Math.min(0.8, Math.abs(contact.longForce) / 4000);
      const latLen = Math.min(0.8, Math.abs(contact.latForce) / 4000);
      this.longArrow.position.copy(_contact);
      _force.set(0, 0, Math.sign(contact.longForce) || 1).applyQuaternion(_q);
      this.longArrow.setDirection(_force);
      this.longArrow.setLength(Math.max(0.05, longLen));
      this.latArrow.position.copy(_contact);
      _force.set(Math.sign(contact.latForce) || 1, 0, 0).applyQuaternion(_q);
      this.latArrow.setDirection(_force);
      this.latArrow.setLength(Math.max(0.05, latLen));
    }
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
  tyrePrototype?: THREE.Object3D | null;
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
    const tyrePrototype = options.tyrePrototype ?? null;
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
      const cv = new CornerVisual(config, materials, tyrePrototype, i % 2 === 0);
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
    corners: IWheelCorner[],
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

  setTyreSimView(on: boolean): void {
    for (const visual of this.cornerVisuals) visual.setSimView(on);
  }

  private syncMesh(obj: THREE.Object3D, body: RAPIER.RigidBody): void {
    const t = body.translation();
    const r = body.rotation();
    obj.position.set(t.x, t.y, t.z);
    obj.quaternion.set(r.x, r.y, r.z, r.w);
  }
}