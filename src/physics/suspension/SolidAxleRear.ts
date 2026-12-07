import * as RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { VehicleConfig } from '../VehicleConfig';
import {
  chassisLocalToWorld,
  worldDirToBodyLocal,
  worldToBodyLocal,
  type Vec3,
} from './JointHelpers';
import {
  axleHousingCom,
  defaultRearHardpoints,
  estimateRearMotionRatio,
  installedCoiloverLength,
  linkCom,
  type RearSuspensionHardpoints,
} from './RearSuspensionGeometry';
import { SpringDamper } from './SpringDamper';
import { applyBodyMass, STAGE3_MASSES } from './MassBudget';
import { wheelCollisionGroups } from '../../utils/Constants';
import { applyHubTorque, dampCoastWheelSpin } from '../HubDrive';
import { chassisForwardSpeedMs } from '../Drivetrain';

const WORLD_X: Vec3 = { x: 1, y: 0, z: 0 };
const UPRIGHT_SPIN_AXIS: Vec3 = { x: 1, y: 0, z: 0 };
const _qU = new THREE.Quaternion();
const _qH = new THREE.Quaternion();
const _qTwist = new THREE.Quaternion();
const _qLocked = new THREE.Quaternion();
const _qRel = new THREE.Quaternion();
const _qRelV = new THREE.Vector3();
const _twistV = new THREE.Vector3();
const _axleWorld = new THREE.Vector3();

export interface RearLinkPoints {
  upperLinkChassisLeft: Vec3;
  upperLinkAxleLeft: Vec3;
  upperLinkChassisRight: Vec3;
  upperLinkAxleRight: Vec3;
  lowerLinkChassisLeft: Vec3;
  lowerLinkAxleLeft: Vec3;
  lowerLinkChassisRight: Vec3;
  lowerLinkAxleRight: Vec3;
  panhardChassis: Vec3;
  panhardAxle: Vec3;
  coiloverChassisLeft: Vec3;
  coiloverAxleLeft: Vec3;
  coiloverChassisRight: Vec3;
  coiloverAxleRight: Vec3;
  wheelCenterLeft: Vec3;
  wheelCenterRight: Vec3;
}

interface LocalPoint {
  body: RAPIER.RigidBody;
  local: Vec3;
}

export interface RearAxleTelemetryState {
  axleRollDeg: number;
  leftWheelTravelMm: number;
  rightWheelTravelMm: number;
  leftCoiloverCompressionMm: number;
  rightCoiloverCompressionMm: number;
  leftSpringForce: number;
  rightSpringForce: number;
  leftDampingForce: number;
  rightDampingForce: number;
  leftHubOmega: number;
  rightHubOmega: number;
  motionRatio: number;
  designAxleY: number;
  leftDriveTorque: number;
  leftBrakeTorque: number;
  rightDriveTorque: number;
  rightBrakeTorque: number;
}

export class SolidAxleRear {
  readonly hp: RearSuspensionHardpoints;
  readonly axleHousing: RAPIER.RigidBody;
  readonly upperLinkLeft: RAPIER.RigidBody;
  readonly upperLinkRight: RAPIER.RigidBody;
  readonly lowerLinkLeft: RAPIER.RigidBody;
  readonly lowerLinkRight: RAPIER.RigidBody;
  readonly panhard: RAPIER.RigidBody;
  readonly hubLeft: RAPIER.RigidBody;
  readonly hubRight: RAPIER.RigidBody;
  readonly coiloverLeft: SpringDamper;
  readonly coiloverRight: SpringDamper;
  readonly motionRatio: number;
  readonly designWheelYLeft: number;
  readonly designWheelYRight: number;

  readonly telemetry: RearAxleTelemetryState = {
    axleRollDeg: 0,
    leftWheelTravelMm: 0,
    rightWheelTravelMm: 0,
    leftCoiloverCompressionMm: 0,
    rightCoiloverCompressionMm: 0,
    leftSpringForce: 0,
    rightSpringForce: 0,
    leftDampingForce: 0,
    rightDampingForce: 0,
    leftHubOmega: 0,
    rightHubOmega: 0,
    motionRatio: 1,
    designAxleY: 0,
    leftDriveTorque: 0,
    leftBrakeTorque: 0,
    rightDriveTorque: 0,
    rightBrakeTorque: 0,
  };

  private world: RAPIER.World;
  private readonly chassisBody: RAPIER.RigidBody;
  private linkPoints!: Record<keyof RearLinkPoints, LocalPoint>;
  private designPoses: { body: RAPIER.RigidBody; pos: Vec3 }[] = [];
  constructor(
    world: RAPIER.World,
    chassisBody: RAPIER.RigidBody,
    config: VehicleConfig,
    hp: RearSuspensionHardpoints = defaultRearHardpoints(),
  ) {
    this.world = world;
    this.chassisBody = chassisBody;
    this.hp = hp;
    this.motionRatio = estimateRearMotionRatio(hp);

    const ct = chassisBody.translation();
    const cpos = { x: ct.x, y: ct.y, z: ct.z };
    const cr = chassisBody.rotation();

    const wAxleCom = chassisLocalToWorld(cpos, cr, axleHousingCom(hp));
    this.designWheelYLeft = chassisLocalToWorld(
      cpos,
      cr,
      hp.wheelCenterLeft,
    ).y;
    this.designWheelYRight = chassisLocalToWorld(
      cpos,
      cr,
      hp.wheelCenterRight,
    ).y;
    this.telemetry.designAxleY = wAxleCom.y;

    const w = (local: Vec3): Vec3 =>
      chassisLocalToWorld(cpos, cr, local);

    this.axleHousing = this.makeBody(wAxleCom);
    this.upperLinkLeft = this.makeBody(
      w(linkCom(hp.upperLinkChassisLeft, hp.upperLinkAxleLeft)),
    );
    this.upperLinkRight = this.makeBody(
      w(linkCom(hp.upperLinkChassisRight, hp.upperLinkAxleRight)),
    );
    this.lowerLinkLeft = this.makeBody(
      w(linkCom(hp.lowerLinkChassisLeft, hp.lowerLinkAxleLeft)),
    );
    this.lowerLinkRight = this.makeBody(
      w(linkCom(hp.lowerLinkChassisRight, hp.lowerLinkAxleRight)),
    );
    this.panhard = this.makeBody(w(linkCom(hp.panhardChassis, hp.panhardAxle)));
    this.hubLeft = this.makeBody(w(hp.wheelCenterLeft));
    this.hubRight = this.makeBody(w(hp.wheelCenterRight));

    applyBodyMass(this.axleHousing, STAGE3_MASSES.axleHousing);
    applyBodyMass(this.upperLinkLeft, STAGE3_MASSES.trailingLink);
    applyBodyMass(this.upperLinkRight, STAGE3_MASSES.trailingLink);
    applyBodyMass(this.lowerLinkLeft, STAGE3_MASSES.trailingLink);
    applyBodyMass(this.lowerLinkRight, STAGE3_MASSES.trailingLink);
    applyBodyMass(this.panhard, STAGE3_MASSES.panhardRod);
    applyBodyMass(this.hubLeft, STAGE3_MASSES.hubTire);
    applyBodyMass(this.hubRight, STAGE3_MASSES.hubTire);

    this.addWheelCollider(this.hubLeft, config);
    this.addWheelCollider(this.hubRight, config);

    this.jointSpherical(chassisBody, this.upperLinkLeft, w(hp.upperLinkChassisLeft));
    this.jointSpherical(this.upperLinkLeft, this.axleHousing, w(hp.upperLinkAxleLeft));
    this.jointSpherical(chassisBody, this.upperLinkRight, w(hp.upperLinkChassisRight));
    this.jointSpherical(this.upperLinkRight, this.axleHousing, w(hp.upperLinkAxleRight));
    this.jointSpherical(chassisBody, this.lowerLinkLeft, w(hp.lowerLinkChassisLeft));
    this.jointSpherical(this.lowerLinkLeft, this.axleHousing, w(hp.lowerLinkAxleLeft));
    this.jointSpherical(chassisBody, this.lowerLinkRight, w(hp.lowerLinkChassisRight));
    this.jointSpherical(this.lowerLinkRight, this.axleHousing, w(hp.lowerLinkAxleRight));
    this.jointSpherical(chassisBody, this.panhard, w(hp.panhardChassis));
    this.jointSpherical(this.panhard, this.axleHousing, w(hp.panhardAxle));
    this.jointRevoluteHub(this.axleHousing, this.hubLeft, w(hp.wheelCenterLeft));
    this.jointRevoluteHub(this.axleHousing, this.hubRight, w(hp.wheelCenterRight));

    const lp = (body: RAPIER.RigidBody, worldPt: Vec3): LocalPoint => {
      const t = body.translation();
      return {
        body,
        local: worldToBodyLocal({ x: t.x, y: t.y, z: t.z }, body.rotation(), worldPt),
      };
    };

    this.linkPoints = {
      upperLinkChassisLeft: lp(chassisBody, w(hp.upperLinkChassisLeft)),
      upperLinkAxleLeft: lp(this.axleHousing, w(hp.upperLinkAxleLeft)),
      upperLinkChassisRight: lp(chassisBody, w(hp.upperLinkChassisRight)),
      upperLinkAxleRight: lp(this.axleHousing, w(hp.upperLinkAxleRight)),
      lowerLinkChassisLeft: lp(chassisBody, w(hp.lowerLinkChassisLeft)),
      lowerLinkAxleLeft: lp(this.axleHousing, w(hp.lowerLinkAxleLeft)),
      lowerLinkChassisRight: lp(chassisBody, w(hp.lowerLinkChassisRight)),
      lowerLinkAxleRight: lp(this.axleHousing, w(hp.lowerLinkAxleRight)),
      panhardChassis: lp(chassisBody, w(hp.panhardChassis)),
      panhardAxle: lp(this.axleHousing, w(hp.panhardAxle)),
      coiloverChassisLeft: lp(chassisBody, w(hp.coiloverChassisLeft)),
      coiloverAxleLeft: lp(this.axleHousing, w(hp.coiloverAxleLeft)),
      coiloverChassisRight: lp(chassisBody, w(hp.coiloverChassisRight)),
      coiloverAxleRight: lp(this.axleHousing, w(hp.coiloverAxleRight)),
      wheelCenterLeft: lp(this.hubLeft, w(hp.wheelCenterLeft)),
      wheelCenterRight: lp(this.hubRight, w(hp.wheelCenterRight)),
    };

    for (const body of this.allDynamicBodies()) {
      const t = body.translation();
      this.designPoses.push({ body, pos: { x: t.x, y: t.y, z: t.z } });
    }

    const installedL = installedCoiloverLength(
      hp.coiloverChassisLeft,
      hp.coiloverAxleLeft,
    );
    const installedR = installedCoiloverLength(
      hp.coiloverChassisRight,
      hp.coiloverAxleRight,
    );

    const rearCoil = {
      ...config.coiloverRear,
      restLength: 0,
    };

    this.coiloverLeft = new SpringDamper(
      {
        body: chassisBody,
        localPoint: hp.coiloverChassisLeft,
        isChassisLocal: true,
        chassisBody,
      },
      {
        body: this.axleHousing,
        localPoint: worldToBodyLocal(
          this.axleHousing.translation(),
          this.axleHousing.rotation(),
          w(hp.coiloverAxleLeft),
        ),
        isChassisLocal: false,
      },
      rearCoil,
      installedL,
    );

    this.coiloverRight = new SpringDamper(
      {
        body: chassisBody,
        localPoint: hp.coiloverChassisRight,
        isChassisLocal: true,
        chassisBody,
      },
      {
        body: this.axleHousing,
        localPoint: worldToBodyLocal(
          this.axleHousing.translation(),
          this.axleHousing.rotation(),
          w(hp.coiloverAxleRight),
        ),
        isChassisLocal: false,
      },
      rearCoil,
      installedR,
    );

    this.telemetry.motionRatio = this.motionRatio;
  }

  private makeBody(pos: Vec3): RAPIER.RigidBody {
    return this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setCanSleep(false)
        .setLinearDamping(0)
        .setAngularDamping(0.05),
    );
  }

  private addWheelCollider(
    hub: RAPIER.RigidBody,
    config: VehicleConfig,
  ): void {
    const r = config.tire.radius;
    const w = config.tire.width;
    const border = 0.02;
    const collider = RAPIER.ColliderDesc.roundCylinder(
      w / 2,
      Math.max(0.05, r - border),
      border,
    )
      .setDensity(0)
      .setFriction(config.tire.frictionCoefficient)
      .setRestitution(0.05)
      .setCollisionGroups(wheelCollisionGroups);
    const quat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      Math.PI / 2,
    );
    collider.setRotation({
      x: quat.x,
      y: quat.y,
      z: quat.z,
      w: quat.w,
    });
    this.world.createCollider(collider, hub);
  }

  private jointSpherical(
    a: RAPIER.RigidBody,
    b: RAPIER.RigidBody,
    pivotWorld: Vec3,
  ): void {
    const at = a.translation();
    const ar = a.rotation();
    const bt = b.translation();
    const br = b.rotation();
    const anchor1 = worldToBodyLocal(
      { x: at.x, y: at.y, z: at.z },
      ar,
      pivotWorld,
    );
    const anchor2 = worldToBodyLocal(
      { x: bt.x, y: bt.y, z: bt.z },
      br,
      pivotWorld,
    );
    const j = this.world.createImpulseJoint(
      RAPIER.JointData.spherical(anchor1, anchor2),
      a,
      b,
      true,
    );
    j.setContactsEnabled(false);
  }

  private jointRevoluteHub(
    axle: RAPIER.RigidBody,
    hub: RAPIER.RigidBody,
    pivotWorld: Vec3,
    axisWorld: Vec3 = WORLD_X,
  ): void {
    const ut = axle.translation();
    const ur = axle.rotation();
    const ht = hub.translation();
    const hr = hub.rotation();
    const anchor1 = worldToBodyLocal(
      { x: ut.x, y: ut.y, z: ut.z },
      ur,
      pivotWorld,
    );
    const anchor2 = worldToBodyLocal(
      { x: ht.x, y: ht.y, z: ht.z },
      hr,
      pivotWorld,
    );
    const axis1 = worldDirToBodyLocal(ur, axisWorld);
    const axis2 = worldDirToBodyLocal(hr, axisWorld);
    const j = this.world.createImpulseJoint(
      RAPIER.JointData.revoluteWithAxes(anchor1, anchor2, axis1, axis2),
      axle,
      hub,
      true,
    );
    j.setContactsEnabled(false);
  }

  private wheelAxisWorld(axle: RAPIER.RigidBody): { x: number; y: number; z: number } {
    const ur = axle.rotation();
    _qU.set(ur.x, ur.y, ur.z, ur.w).normalize();
    _axleWorld
      .set(UPRIGHT_SPIN_AXIS.x, UPRIGHT_SPIN_AXIS.y, UPRIGHT_SPIN_AXIS.z)
      .applyQuaternion(_qU)
      .normalize();
    return { x: _axleWorld.x, y: _axleWorld.y, z: _axleWorld.z };
  }

  applyWheelTorques(
    leftDrive: number,
    leftBrake: number,
    rightDrive: number,
    rightBrake: number,
    wheelInertia: number,
    dt: number,
  ): void {
    applySolidAxleRearWheelTorques(
      this,
      leftDrive,
      leftBrake,
      rightDrive,
      rightBrake,
      wheelInertia,
      dt,
    );
  }

  private enforceHubSpinLock(
    hub: RAPIER.RigidBody,
    axle: RAPIER.RigidBody,
    config: VehicleConfig,
    coasting: boolean,
    chassisLongitudinalSpeedMs: number,
  ): void {
    const ur = axle.rotation();
    const hr = hub.rotation();
    _qU.set(ur.x, ur.y, ur.z, ur.w).normalize();
    _qH.set(hr.x, hr.y, hr.z, hr.w).normalize();
    _qRel.copy(_qU).invert().multiply(_qH);
    _qRelV.set(_qRel.x, _qRel.y, _qRel.z);
    _twistV
      .set(UPRIGHT_SPIN_AXIS.x, UPRIGHT_SPIN_AXIS.y, UPRIGHT_SPIN_AXIS.z)
      .multiplyScalar(_qRelV.dot(_twistV));
    _qTwist.set(_twistV.x, _twistV.y, _twistV.z, _qRel.w).normalize();
    _qLocked.copy(_qU).multiply(_qTwist);
    hub.setRotation(
      { x: _qLocked.x, y: _qLocked.y, z: _qLocked.z, w: _qLocked.w },
      true,
    );
    this.wheelAxisWorld(axle);
    const av = hub.angvel();
    const spinOmega =
      av.x * _axleWorld.x + av.y * _axleWorld.y + av.z * _axleWorld.z;
    hub.setAngvel(
      {
        x: _axleWorld.x * spinOmega,
        y: _axleWorld.y * spinOmega,
        z: _axleWorld.z * spinOmega,
      },
      true,
    );
    dampCoastWheelSpin(
      hub,
      { x: _axleWorld.x, y: _axleWorld.y, z: _axleWorld.z },
      config,
      coasting,
      chassisLongitudinalSpeedMs,
    );
  }

  applyCoilovers(config: VehicleConfig): void {
    const rearCoil = { ...config.coiloverRear, restLength: 0 };
    this.coiloverLeft.updateParams(rearCoil);
    this.coiloverRight.updateParams(rearCoil);
    this.coiloverLeft.apply();
    this.coiloverRight.apply();
  }

  enforceHubSpinLocks(config: VehicleConfig, coasting: boolean): void {
    const chassisLongSpeedMs = chassisForwardSpeedMs(this.chassisBody);

    this.enforceHubSpinLock(
      this.hubLeft,
      this.axleHousing,
      config,
      coasting,
      chassisLongSpeedMs,
    );
    this.enforceHubSpinLock(
      this.hubRight,
      this.axleHousing,
      config,
      coasting,
      chassisLongSpeedMs,
    );
  }

  updateTelemetry(): void {
    const axleRot = this.axleHousing.rotation();
    const q = new THREE.Quaternion(axleRot.x, axleRot.y, axleRot.z, axleRot.w);
    const e = new THREE.Euler().setFromQuaternion(q, 'ZYX');
    this.telemetry.axleRollDeg = (e.z * 180) / Math.PI;

    const hL = this.hubLeft.translation();
    const hR = this.hubRight.translation();
    this.telemetry.leftWheelTravelMm =
      (hL.y - this.designWheelYLeft) * 1000;
    this.telemetry.rightWheelTravelMm =
      (hR.y - this.designWheelYRight) * 1000;

    const ctL = this.coiloverLeft.telemetry;
    const ctR = this.coiloverRight.telemetry;
    this.telemetry.leftCoiloverCompressionMm = ctL.compression * 1000;
    this.telemetry.rightCoiloverCompressionMm = ctR.compression * 1000;
    this.telemetry.leftSpringForce = ctL.springForce;
    this.telemetry.rightSpringForce = ctR.springForce;
    this.telemetry.leftDampingForce = ctL.dampingForce;
    this.telemetry.rightDampingForce = ctR.dampingForce;

    for (const [hub, key] of [
      [this.hubLeft, 'leftHubOmega'],
      [this.hubRight, 'rightHubOmega'],
    ] as const) {
      const hubRot = hub.rotation();
      const hq = new THREE.Quaternion(
        hubRot.x,
        hubRot.y,
        hubRot.z,
        hubRot.w,
      );
      const hubAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(hq);
      const av = hub.angvel();
      this.telemetry[key] =
        av.x * hubAxis.x + av.y * hubAxis.y + av.z * hubAxis.z;
    }
  }

  allDynamicBodies(): RAPIER.RigidBody[] {
    return [
      this.axleHousing,
      this.upperLinkLeft,
      this.upperLinkRight,
      this.lowerLinkLeft,
      this.lowerLinkRight,
      this.panhard,
      this.hubLeft,
      this.hubRight,
    ];
  }

  worldLinkPoints(): RearLinkPoints {
    const out = {} as RearLinkPoints;
    for (const key of Object.keys(this.linkPoints) as (keyof RearLinkPoints)[]) {
      const { body, local } = this.linkPoints[key];
      const t = body.translation();
      out[key] = chassisLocalToWorld(
        { x: t.x, y: t.y, z: t.z },
        body.rotation(),
        local,
      );
    }
    return out;
  }

  resetPose(): void {
    for (const { body, pos } of this.designPoses) {
      body.setTranslation(pos, true);
      body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
  }
}

/** Module function avoids stale prototype after Vite HMR on the class. */
export function applySolidAxleRearWheelTorques(
  rear: SolidAxleRear,
  leftDrive: number,
  leftBrake: number,
  rightDrive: number,
  rightBrake: number,
  wheelInertia: number,
  dt: number,
): void {
  const ur = rear.axleHousing.rotation();
  _qU.set(ur.x, ur.y, ur.z, ur.w).normalize();
  _axleWorld
    .set(UPRIGHT_SPIN_AXIS.x, UPRIGHT_SPIN_AXIS.y, UPRIGHT_SPIN_AXIS.z)
    .applyQuaternion(_qU)
    .normalize();
  const axis = { x: _axleWorld.x, y: _axleWorld.y, z: _axleWorld.z };
  const left = applyHubTorque(
    rear.hubLeft,
    axis,
    leftDrive,
    leftBrake,
    wheelInertia,
    dt,
  );
  const right = applyHubTorque(
    rear.hubRight,
    axis,
    rightDrive,
    rightBrake,
    wheelInertia,
    dt,
  );
  rear.telemetry.leftDriveTorque = left.drive;
  rear.telemetry.leftBrakeTorque = left.brake;
  rear.telemetry.rightDriveTorque = right.drive;
  rear.telemetry.rightBrakeTorque = right.brake;
}
