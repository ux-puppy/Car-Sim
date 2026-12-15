import * as RAPIER from '@dimforge/rapier3d-compat';
import type { CoiloverParams } from '../VehicleConfig';
import {
  chassisLocalToWorld,
  type Vec3,
} from './JointHelpers';

export interface SpringDamperTelemetry {
  length: number;
  compression: number;
  springForce: number;
  dampingForce: number;
  totalForce: number;
}

export interface SpringDamperAttachment {
  body: RAPIER.RigidBody;
  /** Point in chassis/body local space if body is chassis; else world at build then tracked local */
  localPoint: Vec3;
  isChassisLocal: boolean;
  chassisBody?: RAPIER.RigidBody;
}

export class SpringDamper {
  telemetry: SpringDamperTelemetry = {
    length: 0,
    compression: 0,
    springForce: 0,
    dampingForce: 0,
    totalForce: 0,
  };

  private restLength: number;

  private attachA: SpringDamperAttachment;
  private attachB: SpringDamperAttachment;
  private params: CoiloverParams;

  constructor(
    attachA: SpringDamperAttachment,
    attachB: SpringDamperAttachment,
    params: CoiloverParams,
    installedLength: number,
  ) {
    this.attachA = attachA;
    this.attachB = attachB;
    this.params = params;
    this.restLength =
      params.restLength > 0
        ? params.restLength
        : installedLength + params.preload / Math.max(params.springStiffness, 1);
  }

  updateParams(params: CoiloverParams): void {
    this.params = params;
  }

  setRestLength(length: number): void {
    this.restLength = length;
  }

  getRestLength(): number {
    return this.restLength;
  }

  private worldPoint(att: SpringDamperAttachment): Vec3 {
    const t = att.body.translation();
    const r = att.body.rotation();
    if (att.isChassisLocal && att.chassisBody) {
      const ct = att.chassisBody.translation();
      const cr = att.chassisBody.rotation();
      return chassisLocalToWorld(
        { x: ct.x, y: ct.y, z: ct.z },
        cr,
        att.localPoint,
      );
    }
    return chassisLocalToWorld({ x: t.x, y: t.y, z: t.z }, r, att.localPoint);
  }

  private pointVelocity(body: RAPIER.RigidBody, world: Vec3): Vec3 {
    const lv = body.linvel();
    const av = body.angvel();
    const com = body.worldCom();
    const rx = world.x - com.x;
    const ry = world.y - com.y;
    const rz = world.z - com.z;
    return {
      x: lv.x + av.y * rz - av.z * ry,
      y: lv.y + av.z * rx - av.x * rz,
      z: lv.z + av.x * ry - av.y * rx,
    };
  }

  apply(): void {
    const pA = this.worldPoint(this.attachA);
    const pB = this.worldPoint(this.attachB);
    const dx = pB.x - pA.x;
    const dy = pB.y - pA.y;
    const dz = pB.z - pA.z;
    const L = Math.hypot(dx, dy, dz);
    if (L < 1e-8) return;

    const nx = dx / L;
    const ny = dy / L;
    const nz = dz / L;

    const vA = this.pointVelocity(this.attachA.body, pA);
    const vB = this.pointVelocity(this.attachB.body, pB);
    const Ldot =
      (vB.x - vA.x) * nx + (vB.y - vA.y) * ny + (vB.z - vA.z) * nz;

    const k = this.params.springStiffness;
    const c = this.params.damping;
    const L0 = this.restLength;
    const extension = L - L0;
    const compression = Math.max(0, -extension);

    // Positive force = push the endpoints apart (compressed spring / closing damper).
    const springForce = -k * extension;
    const dampingForce = -c * Ldot;

    let bumpForce = 0;
    if (compression > this.params.maxCompression) {
      const over = compression - this.params.maxCompression;
      bumpForce += this.params.bumpStopStiffness * over;
    }
    if (extension > this.params.maxExtension) {
      const over = extension - this.params.maxExtension;
      bumpForce -= this.params.bumpStopStiffness * over;
    }

    const totalForce = springForce + dampingForce + bumpForce;
    const fx = totalForce * nx;
    const fy = totalForce * ny;
    const fz = totalForce * nz;

    this.attachA.body.addForceAtPoint(
      { x: -fx, y: -fy, z: -fz },
      pA,
      true,
    );
    this.attachB.body.addForceAtPoint(
      { x: fx, y: fy, z: fz },
      pB,
      true,
    );

    this.telemetry = {
      length: L,
      compression,
      springForce,
      dampingForce,
      totalForce,
    };
  }
}