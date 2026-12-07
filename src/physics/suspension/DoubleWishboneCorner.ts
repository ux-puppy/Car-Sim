import * as RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { VehicleConfig } from '../VehicleConfig';
import {
  bodyRotationZRelativeToChassis,
  chassisLocalToWorld,
  worldDirToBodyLocal,
  worldToBodyLocal,
  type Vec3,
} from './JointHelpers';
import {
  defaultFrontLeftHardpoints,
  estimateMotionRatio,
  installedCoiloverLength,
  lowerArmCom,
  upperArmCom,
  uprightCom,
  type FrontCornerHardpoints,
} from './SuspensionGeometry';
import { SpringDamper } from './SpringDamper';
import { applyBodyMass, STAGE1_MASSES } from './MassBudget';
import { wheelCollisionGroups } from '../../utils/Constants';
import { applyHubTorque, dampCoastWheelSpin } from '../HubDrive';

const WORLD_Z: Vec3 = { x: 0, y: 0, z: 1 };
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
const _qChassis = new THREE.Quaternion();
const _qHub = new THREE.Quaternion();
const _hubForward = new THREE.Vector3();
const _qCorr = new THREE.Quaternion();
const _chassisUp = new THREE.Vector3();
/** Arm hinge travel from the design pose (rad); keeps arms out of the over-centre toggle pose. */
const ARM_TRAVEL_LIMIT = 0.5;
const TIE_ROD_MASS = 1.5;

export interface CornerLinkPoints {
  upperPivotFront: Vec3;
  upperPivotRear: Vec3;
  upperBall: Vec3;
  lowerPivotFront: Vec3;
  lowerPivotRear: Vec3;
  lowerBall: Vec3;
  coilLower: Vec3;
  coilChassis: Vec3;
  tieRodInner: Vec3;
  tieRodOuter: Vec3;
  wheelCenter: Vec3;
}

interface LocalPoint {
  body: RAPIER.RigidBody;
  local: Vec3;
}
export interface CornerTelemetryState {
  upperArmAngleDeg: number;
  lowerArmAngleDeg: number;
  wheelTravelMm: number;
  camberDeg: number;
  coiloverCompressionMm: number;
  springForce: number;
  dampingForce: number;
  motionRatio: number;
  wheelRate: number;
  hubOmega: number;
  designWheelY: number;
  steerAngleDeg: number;
  driveTorque: number;
  brakeTorque: number;
}

export type CornerCoiloverAxis = 'front' | 'rear';

export class DoubleWishboneCorner {
  readonly hp: FrontCornerHardpoints;
  readonly coiloverAxis: CornerCoiloverAxis;
  readonly upperArm: RAPIER.RigidBody;
  readonly lowerArm: RAPIER.RigidBody;
  readonly upright: RAPIER.RigidBody;
  readonly hub: RAPIER.RigidBody;
  readonly tieRod: RAPIER.RigidBody;
  readonly coilover: SpringDamper;
  readonly motionRatio: number;
  readonly designWheelWorld: Vec3;

  private chassisBody: RAPIER.RigidBody;
  private world: RAPIER.World;
  private steerRefYawRad = 0;
  private linkPoints!: Record<keyof CornerLinkPoints, LocalPoint>;
  private designPoses: { body: RAPIER.RigidBody; pos: Vec3 }[] = [];
  readonly telemetry: CornerTelemetryState = {
    upperArmAngleDeg: 0,
    lowerArmAngleDeg: 0,
    wheelTravelMm: 0,
    camberDeg: 0,
    coiloverCompressionMm: 0,
    springForce: 0,
    dampingForce: 0,
    motionRatio: 0,
    wheelRate: 0,
    hubOmega: 0,
    designWheelY: 0,
    steerAngleDeg: 0,
    driveTorque: 0,
    brakeTorque: 0,
  };

  constructor(
    world: RAPIER.World,
    chassisBody: RAPIER.RigidBody,
    config: VehicleConfig,
    hp: FrontCornerHardpoints = defaultFrontLeftHardpoints(),
    steeringRack?: RAPIER.RigidBody,
    coiloverAxis: CornerCoiloverAxis = 'front',
  ) {
    this.world = world;
    this.chassisBody = chassisBody;
    this.hp = hp;
    this.coiloverAxis = coiloverAxis;
    this.motionRatio = estimateMotionRatio(hp);

    const coiloverParams =
      coiloverAxis === 'rear' ? config.coiloverRear : config.coiloverFront;

    const ct = chassisBody.translation();
    const cpos = { x: ct.x, y: ct.y, z: ct.z };
    const cr = chassisBody.rotation();

    const wUpperCom = chassisLocalToWorld(cpos, cr, upperArmCom(hp));
    const wLowerCom = chassisLocalToWorld(cpos, cr, lowerArmCom(hp));
    const wUprightCom = chassisLocalToWorld(cpos, cr, uprightCom(hp));
    this.designWheelWorld = chassisLocalToWorld(cpos, cr, hp.wheelCenter);
    this.telemetry.designWheelY = this.designWheelWorld.y;

    this.upperArm = this.makeBody(wUpperCom);
    this.lowerArm = this.makeBody(wLowerCom);
    this.upright = this.makeBody(wUprightCom);
    this.hub = this.makeBody(this.designWheelWorld);
    const wTieInner = chassisLocalToWorld(cpos, cr, hp.tieRodRack);
    const wTieOuter = chassisLocalToWorld(cpos, cr, hp.tieRodUpright);
    this.tieRod = this.makeBody({
      x: (wTieInner.x + wTieOuter.x) / 2,
      y: (wTieInner.y + wTieOuter.y) / 2,
      z: (wTieInner.z + wTieOuter.z) / 2,
    });

    applyBodyMass(this.upperArm, STAGE1_MASSES.upperArm);
    applyBodyMass(this.lowerArm, STAGE1_MASSES.lowerArm);
    applyBodyMass(this.upright, STAGE1_MASSES.upright);
    applyBodyMass(this.hub, STAGE1_MASSES.hubTire);
    applyBodyMass(this.tieRod, TIE_ROD_MASS);
    this.tieRod.setAngularDamping(2);

    this.addWheelCollider(config);

    const wUpperPivot = chassisLocalToWorld(cpos, cr, hp.upperArmPivotFront);
    const wLowerPivot = chassisLocalToWorld(cpos, cr, hp.lowerArmPivotFront);
    const wUpperBall = chassisLocalToWorld(cpos, cr, hp.upperBallJoint);
    const wLowerBall = chassisLocalToWorld(cpos, cr, hp.lowerBallJoint);

    this.jointRevoluteChassisArm(
      chassisBody,
      this.upperArm,
      wUpperPivot,
      WORLD_Z,
    );
    this.jointRevoluteChassisArm(
      chassisBody,
      this.lowerArm,
      wLowerPivot,
      WORLD_Z,
    );
    this.jointSpherical(this.upperArm, this.upright, wUpperBall);
    this.jointSpherical(this.lowerArm, this.upright, wLowerBall);
    const tieParent = steeringRack ?? chassisBody;
    this.jointSpherical(tieParent, this.tieRod, wTieInner);
    this.jointSpherical(this.tieRod, this.upright, wTieOuter);
    this.jointRevoluteHub(this.upright, this.hub, this.designWheelWorld, WORLD_X);

    const wCoilLower = chassisLocalToWorld(cpos, cr, hp.coiloverLowerArm);
    const wCoilChassis = chassisLocalToWorld(cpos, cr, hp.coiloverChassis);
    const lp = (body: RAPIER.RigidBody, world: Vec3): LocalPoint => {
      const t = body.translation();
      return {
        body,
        local: worldToBodyLocal({ x: t.x, y: t.y, z: t.z }, body.rotation(), world),
      };
    };
    this.linkPoints = {
      upperPivotFront: lp(this.upperArm, wUpperPivot),
      upperPivotRear: lp(
        this.upperArm,
        chassisLocalToWorld(cpos, cr, hp.upperArmPivotRear),
      ),
      upperBall: lp(this.upperArm, wUpperBall),
      lowerPivotFront: lp(this.lowerArm, wLowerPivot),
      lowerPivotRear: lp(
        this.lowerArm,
        chassisLocalToWorld(cpos, cr, hp.lowerArmPivotRear),
      ),
      lowerBall: lp(this.lowerArm, wLowerBall),
      coilLower: lp(this.lowerArm, wCoilLower),
      coilChassis: lp(chassisBody, wCoilChassis),
      tieRodInner: lp(this.tieRod, wTieInner),
      tieRodOuter: lp(this.tieRod, wTieOuter),
      wheelCenter: lp(this.hub, this.designWheelWorld),
    };
    for (const body of this.allDynamicBodies()) {
      const t = body.translation();
      this.designPoses.push({ body, pos: { x: t.x, y: t.y, z: t.z } });
    }
    const lt = this.lowerArm.translation();
    const lr = this.lowerArm.rotation();
    const coilLowerLocal = worldToBodyLocal(
      { x: lt.x, y: lt.y, z: lt.z },
      lr,
      wCoilLower,
    );

    const installed = installedCoiloverLength(hp);
    this.coilover = new SpringDamper(
      {
        body: chassisBody,
        localPoint: hp.coiloverChassis,
        isChassisLocal: true,
        chassisBody,
      },
      {
        body: this.lowerArm,
        localPoint: coilLowerLocal,
        isChassisLocal: false,
      },
      coiloverParams,
      installed,
    );

    this.telemetry.motionRatio = this.motionRatio;
    this.telemetry.wheelRate =
      coiloverParams.springStiffness * this.motionRatio ** 2;

    this.captureSteerReference();
  }

  private captureSteerReference(): void {
    this.steerRefYawRad = this.hubYawRadInChassis();
  }

  private hubYawRadInChassis(): number {
    const cr = this.chassisBody.rotation();
    const hr = this.hub.rotation();
    _qChassis.set(cr.x, cr.y, cr.z, cr.w).normalize();
    _qHub.set(hr.x, hr.y, hr.z, hr.w).normalize();
    _hubForward.set(0, 0, 1).applyQuaternion(_qHub);
    _hubForward.applyQuaternion(_qChassis.clone().invert());
    const lenSq = _hubForward.x * _hubForward.x + _hubForward.z * _hubForward.z;
    if (lenSq < 1e-10) return 0;
    return Math.atan2(_hubForward.x, _hubForward.z);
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

  private addWheelCollider(config: VehicleConfig): void {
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
    this.world.createCollider(collider, this.hub);
  }

  private jointRevoluteChassisArm(
    chassis: RAPIER.RigidBody,
    arm: RAPIER.RigidBody,
    pivotWorld: Vec3,
    axisWorld: Vec3,
  ): void {
    const ct = chassis.translation();
    const cr = chassis.rotation();
    const at = arm.translation();
    const ar = arm.rotation();
    const anchor1 = worldToBodyLocal(
      { x: ct.x, y: ct.y, z: ct.z },
      cr,
      pivotWorld,
    );
    const anchor2 = worldToBodyLocal({ x: at.x, y: at.y, z: at.z }, ar, pivotWorld);
    const axis1 = worldDirToBodyLocal(cr, axisWorld);
    const axis2 = worldDirToBodyLocal(ar, axisWorld);
    const jd = RAPIER.JointData.revoluteWithAxes(
      anchor1,
      anchor2,
      axis1,
      axis2,
    );
    jd.limitsEnabled = true;
    jd.limits = [-ARM_TRAVEL_LIMIT, ARM_TRAVEL_LIMIT];
    const j = this.world.createImpulseJoint(jd, chassis, arm, true);
    j.setContactsEnabled(false);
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
    upright: RAPIER.RigidBody,
    hub: RAPIER.RigidBody,
    pivotWorld: Vec3,
    axisWorld: Vec3,
  ): void {
    const ut = upright.translation();
    const ur = upright.rotation();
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
      upright,
      hub,
      true,
    );
    j.setContactsEnabled(false);
  }

  private coiloverParams(config: VehicleConfig) {
    return this.coiloverAxis === 'rear'
      ? config.coiloverRear
      : config.coiloverFront;
  }

  applyCoilover(config: VehicleConfig): void {
    const params = this.coiloverParams(config);
    this.coilover.updateParams(params);
    this.coilover.apply();
    this.telemetry.wheelRate = params.springStiffness * this.motionRatio ** 2;
  }

  /** World spin axis (wheel roll), from upright orientation. */
  wheelAxisWorld(out: THREE.Vector3): THREE.Vector3 {
    const ur = this.upright.rotation();
    _qU.set(ur.x, ur.y, ur.z, ur.w).normalize();
    return out
      .set(UPRIGHT_SPIN_AXIS.x, UPRIGHT_SPIN_AXIS.y, UPRIGHT_SPIN_AXIS.z)
      .applyQuaternion(_qU)
      .normalize();
  }

  applyWheelTorque(
    driveTorque: number,
    brakeTorqueRequest: number,
    wheelInertia: number,
    dt: number,
  ): void {
    const axis = this.wheelAxisWorld(_axleWorld);
    const applied = applyHubTorque(
      this.hub,
      axis,
      driveTorque,
      brakeTorqueRequest,
      wheelInertia,
      dt,
    );
    this.telemetry.driveTorque = applied.drive;
    this.telemetry.brakeTorque = applied.brake;
  }

  /**
   * Revolute joint keeps spin about the axle; tire contact can still leak off-axis rotation.
   * Project hub orientation onto twist-about-upright-X and keep only spin angular velocity.
   */
  enforceHubSpinLock(options?: {
    coasting?: boolean;
    config?: VehicleConfig;
    chassisLongitudinalSpeedMs?: number;
  }): void {
    const ur = this.upright.rotation();
    const hr = this.hub.rotation();
    _qU.set(ur.x, ur.y, ur.z, ur.w).normalize();
    _qH.set(hr.x, hr.y, hr.z, hr.w).normalize();

    _qRel.copy(_qU).invert().multiply(_qH);
    _qRelV.set(_qRel.x, _qRel.y, _qRel.z);
    _twistV
      .set(UPRIGHT_SPIN_AXIS.x, UPRIGHT_SPIN_AXIS.y, UPRIGHT_SPIN_AXIS.z)
      .multiplyScalar(_qRelV.dot(_twistV));
    _qTwist.set(_twistV.x, _twistV.y, _twistV.z, _qRel.w).normalize();

    _qLocked.copy(_qU).multiply(_qTwist);
    this.hub.setRotation(
      { x: _qLocked.x, y: _qLocked.y, z: _qLocked.z, w: _qLocked.w },
      true,
    );

    this.wheelAxisWorld(_axleWorld);
    const av = this.hub.angvel();
    const spinOmega =
      av.x * _axleWorld.x + av.y * _axleWorld.y + av.z * _axleWorld.z;
    this.hub.setAngvel(
      {
        x: _axleWorld.x * spinOmega,
        y: _axleWorld.y * spinOmega,
        z: _axleWorld.z * spinOmega,
      },
      true,
    );

    if (
      options?.coasting &&
      options.config &&
      options.chassisLongitudinalSpeedMs !== undefined
    ) {
      dampCoastWheelSpin(
        this.hub,
        _axleWorld,
        options.config,
        true,
        options.chassisLongitudinalSpeedMs,
      );
    }
  }

  enforceMechanicalLimits(config: VehicleConfig): void {
    this.coilover.enforceTravelLimits();
    this.enforceSteerAngleLimit(config);
  }

  private enforceSteerAngleLimit(config: VehicleConfig): void {
    const max = config.drivetrain.maxSteerAngle;
    let yaw = this.hubYawRadInChassis() - this.steerRefYawRad;
    if (Math.abs(yaw) > max) {
      const clamped = Math.max(-max, Math.min(max, yaw));
      const correction = clamped - yaw;
      const cr = this.chassisBody.rotation();
      _qChassis.set(cr.x, cr.y, cr.z, cr.w).normalize();
      _chassisUp.set(0, 1, 0).applyQuaternion(_qChassis).normalize();
      _qCorr.setFromAxisAngle(_chassisUp, correction);
      const hr = this.hub.rotation();
      _qHub.set(hr.x, hr.y, hr.z, hr.w).normalize();
      _qHub.premultiply(_qCorr).normalize();
      this.hub.setRotation(
        { x: _qHub.x, y: _qHub.y, z: _qHub.z, w: _qHub.w },
        true,
      );
      yaw = clamped;
    }
    this.dampSteerVelocityAtLimit(max, yaw);
  }

  private dampSteerVelocityAtLimit(max: number, yaw: number): void {
    if (Math.abs(yaw) < max - 1e-5) return;
    const cr = this.chassisBody.rotation();
    _qChassis.set(cr.x, cr.y, cr.z, cr.w).normalize();
    _chassisUp.set(0, 1, 0).applyQuaternion(_qChassis).normalize();
    const av = this.hub.angvel();
    const spinAboutUp =
      av.x * _chassisUp.x + av.y * _chassisUp.y + av.z * _chassisUp.z;
    const deepening =
      (yaw >= max - 1e-5 && spinAboutUp > 0) ||
      (yaw <= -max + 1e-5 && spinAboutUp < 0);
    if (!deepening) return;
    this.hub.setAngvel(
      {
        x: av.x - _chassisUp.x * spinAboutUp,
        y: av.y - _chassisUp.y * spinAboutUp,
        z: av.z - _chassisUp.z * spinAboutUp,
      },
      true,
    );
  }

  updateTelemetry(): void {
    const cr = this.chassisBody.rotation();
    this.telemetry.upperArmAngleDeg =
      (bodyRotationZRelativeToChassis(this.upperArm.rotation(), cr) * 180) /
      Math.PI;
    this.telemetry.lowerArmAngleDeg =
      (bodyRotationZRelativeToChassis(this.lowerArm.rotation(), cr) * 180) /
      Math.PI;

    const hubPos = this.hub.translation();
    this.telemetry.wheelTravelMm =
      (hubPos.y - this.telemetry.designWheelY) * 1000;

    const hubRot = this.hub.rotation();
    const q = new THREE.Quaternion(
      hubRot.x,
      hubRot.y,
      hubRot.z,
      hubRot.w,
    );
    // Spin axis is invariant under wheel rotation; its vertical tilt is the camber angle.
    const hubAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    this.telemetry.camberDeg =
      (Math.asin(THREE.MathUtils.clamp(hubAxis.y, -1, 1)) * 180) / Math.PI;

    const ct = this.coilover.telemetry;
    this.telemetry.coiloverCompressionMm = ct.compression * 1000;
    this.telemetry.springForce = ct.springForce;
    this.telemetry.dampingForce = ct.dampingForce;

    const av = this.hub.angvel();
    this.telemetry.hubOmega =
      av.x * hubAxis.x + av.y * hubAxis.y + av.z * hubAxis.z;

    const yaw = this.hubYawRadInChassis();
    this.telemetry.steerAngleDeg =
      ((yaw - this.steerRefYawRad) * 180) / Math.PI;
  }

  allDynamicBodies(): RAPIER.RigidBody[] {
    return [this.upperArm, this.lowerArm, this.upright, this.hub, this.tieRod];
  }

  /** Current world positions of every joint / attachment, following the bodies. */
  worldLinkPoints(): CornerLinkPoints {
    const out = {} as CornerLinkPoints;
    for (const key of Object.keys(this.linkPoints) as (keyof CornerLinkPoints)[]) {
      const { body, local } = this.linkPoints[key];
      const t = body.translation();
      out[key] = chassisLocalToWorld({ x: t.x, y: t.y, z: t.z }, body.rotation(), local);
    }
    return out;
  }

  /** Restore every link to its design pose (chassis must already be back at its start pose). */
  resetPose(): void {
    for (const { body, pos } of this.designPoses) {
      body.setTranslation(pos, true);
      body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
  }
}