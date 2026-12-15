import * as THREE from 'three';
import * as RAPIER from '@dimforge/rapier3d-compat';
import type { IWheelCorner } from '../physics/suspension/WheelCorner';
export interface SuspensionDebugFlags {
  hardpoints: boolean;
  linkLines: boolean;
  ballJoints: boolean;
  coiloverAxis: boolean;
  wheelCenter: boolean;
  springForces: boolean;
  tyreSimMesh: boolean;
}

export const defaultSuspensionDebugFlags: SuspensionDebugFlags = {
  hardpoints: true,
  linkLines: true,
  ballJoints: true,
  coiloverAxis: true,
  wheelCenter: true,
  springForces: false,
  tyreSimMesh: false,
};

class CornerDebugLayer {
  readonly root = new THREE.Group();
  private points: THREE.Mesh[] = [];
  private lines: THREE.Line[] = [];
  private arrows: THREE.ArrowHelper[] = [];
  private wheelPointMat: THREE.MeshBasicMaterial;

  constructor(pointColor = 0x44ccff) {
    this.wheelPointMat = new THREE.MeshBasicMaterial({ color: 0xffaa00 });
    for (let i = 0; i < 12; i++) {
      const pt = new THREE.Mesh(
        new THREE.SphereGeometry(0.035, 8, 8),
        new THREE.MeshBasicMaterial({ color: pointColor }),
      );
      this.points.push(pt);
      this.root.add(pt);
    }
    const lineMat = new THREE.LineBasicMaterial({ color: 0x88ffaa });
    for (let i = 0; i < 8; i++) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]);
      const line = new THREE.Line(geo, lineMat);
      this.lines.push(line);
      this.root.add(line);
    }
  }

  clearArrows(): void {
    for (const a of this.arrows) {
      this.root.remove(a);
      a.dispose();
    }
    this.arrows = [];
  }

  update(corner: IWheelCorner, flags: SuspensionDebugFlags): void {
    this.clearArrows();
    const lp = corner.worldLinkPoints();

    const pts = [
      lp.upperPivotFront,
      lp.upperPivotRear,
      lp.upperBall,
      lp.lowerPivotFront,
      lp.lowerPivotRear,
      lp.lowerBall,
      lp.coilChassis,
      lp.coilLower,
      lp.wheelCenter,
      lp.tieRodOuter,
      lp.tieRodInner,
      lp.upperBall,
    ];

    this.points.forEach((m, i) => {
      m.visible = flags.hardpoints || flags.ballJoints;
      if (pts[i]) m.position.set(pts[i].x, pts[i].y, pts[i].z);
    });

    const segments = flags.linkLines
      ? [
          [pts[0], pts[2]],
          [pts[1], pts[2]],
          [pts[3], pts[5]],
          [pts[4], pts[5]],
          [pts[2], pts[5]],
          [pts[6], pts[7]],
          [pts[9], pts[10]],
          [pts[8], pts[5]],
        ]
      : [];

    this.lines.forEach((line, i) => {
      const seg = segments[i];
      line.visible = !!seg;
      if (!seg) return;
      const attr = line.geometry.attributes.position as THREE.BufferAttribute;
      attr.setXYZ(0, seg[0].x, seg[0].y, seg[0].z);
      attr.setXYZ(1, seg[1].x, seg[1].y, seg[1].z);
      attr.needsUpdate = true;
    });

    if (flags.coiloverAxis && pts[6] && pts[7]) {
      const mid = new THREE.Vector3(
        (pts[6].x + pts[7].x) / 2,
        (pts[6].y + pts[7].y) / 2,
        (pts[6].z + pts[7].z) / 2,
      );
      const dir = new THREE.Vector3(
        pts[7].x - pts[6].x,
        pts[7].y - pts[6].y,
        pts[7].z - pts[6].z,
      ).normalize();
      const ah = new THREE.ArrowHelper(dir, mid, 0.5, 0xffaa44);
      this.arrows.push(ah);
      this.root.add(ah);
    }

    if (flags.springForces && corner.coiloverTelemetry.totalForce > 10) {
      const p = pts[6];
      const dir = new THREE.Vector3(
        pts[7].x - pts[6].x,
        pts[7].y - pts[6].y,
        pts[7].z - pts[6].z,
      ).normalize();
      const scale = corner.coiloverTelemetry.totalForce * 0.00015;
      const ah = new THREE.ArrowHelper(
        dir,
        new THREE.Vector3(p.x, p.y, p.z),
        Math.min(1.5, scale),
        0xff6644,
      );
      this.arrows.push(ah);
      this.root.add(ah);
    }

    const hub = corner.hub.translation();
    if (flags.wheelCenter) {
      this.points[8].position.set(hub.x, hub.y, hub.z);
      this.points[8].material = this.wheelPointMat;
    }
  }
}

export class SuspensionDebugRenderer {
  readonly root = new THREE.Group();
  private layers: CornerDebugLayer[] = [];

  constructor(cornerCount = 1) {
    const colors = [0x44ccff, 0x6699ff];
    for (let i = 0; i < cornerCount; i++) {
      const layer = new CornerDebugLayer(colors[i % colors.length]);
      this.layers.push(layer);
      this.root.add(layer.root);
    }
  }

  update(
    chassis: RAPIER.RigidBody,
    corners: IWheelCorner[],
    flags: SuspensionDebugFlags,
  ): void {
    void chassis;
    for (let i = 0; i < this.layers.length; i++) {
      const corner = corners[i];
      if (corner) {
        this.layers[i].update(corner, flags);
      }
    }
  }
}