import * as RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { tyreSimUsesCage, type CoiloverParams, type VehicleConfig } from '../VehicleConfig';
import { applyHubTorque } from '../HubDrive';
import { createTireContact } from '../tire/TireContact';
import { tyreRoundCylinder } from '../tire/tyreShape';
import type { CornerCoiloverAxis, CornerTelemetryState } from './DoubleWishboneCorner';
import { chassisLocalToWorld, type Vec3 } from './JointHelpers';
import {
  estimateMotionRatio,
  installedCoiloverLength,
  type FrontCornerHardpoints,
} from './SuspensionGeometry';
import type { SpringDamperTelemetry } from './SpringDamper';
import { applyBodyMass, SIMPLE_CORNER_MASSES } from './MassBudget';
import { wheelCollisionGroups } from '../../utils/Constants';
import { syntheticWishboneLinkPoints } from './syntheticWishboneLinkPoints';
import type { IWheelCorner } from './WheelCorner';

const UP = { x: 0, y: 1, z: 0 };
const AXLE = { x: 1, y: 0, z: 0 };
const ORIGIN = { x: 0, y: 0, z: 0 };

/** Steer position motor. High enough to track the rack against tyre scrub. */
const STEER_STIFFNESS = 25_000;
const STEER_DAMPING = 1_800;
const STEER_MAX_TORQUE = 12_000;
const SPRING_MAX_FORCE = 250_000;

const _qChassis = new THREE.Quaternion();
const _qBody = new THREE.Quaternion();
const _up = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _axleWorld = new THREE.Vector3();

/**
 * Solver-enforced strut. Front: chassis -prismatic- carrier -revolute- knuckle
 * -revolute- wheel. Rear skips the carrier and the steer joint.
 * The prismatic motor is the spring; wheel spin is the only free rotation on
 * the hub, so it cannot feed the damper or the steer reading.
 */
export class StrutWheelCorner implements IWheelCorner {
  readonly hp: FrontCornerHardpoints;
  readonly hub: RAPIER.RigidBody;
  readonly tireContact = createTireContact();
  wheelFrame(): RAPIER.RigidBody {
    return this.knuckle;
  }
  readonly motionRatio: number;
  readonly coiloverTelemetry: SpringDamperTelemetry = {
    length: 0,
    compression: 0,
    springForce: 0,
    dampingForce: 0,
    totalForce: 0,
  };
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
    normalForce: 0,
    slipRatio: 0,
    slipAngleDeg: 0,
    longForce: 0,
    latForce: 0,
  };

  private readonly world: RAPIER.World;
  private readonly chassisBody: RAPIER.RigidBody;
  private readonly coiloverAxis: CornerCoiloverAxis;
  private readonly steerable: boolean;
  private readonly knuckle: RAPIER.RigidBody;
  private readonly carrier: RAPIER.RigidBody | null;
  private readonly springJoint: RAPIER.PrismaticImpulseJoint;
  private readonly steerJoint: RAPIER.RevoluteImpulseJoint | null;
  private readonly installedCoilover: number;
  private readonly designPoses: {
    body: RAPIER.RigidBody;
    pos: Vec3;
    rot: RAPIER.Rotation;
  }[] = [];

  private motorTarget = 0;
  private kWheel = 0;
  private cWheel = 0;
  private kCoil = 0;
  private cCoil = 0;
  private travelUp = 0.2;
  private travelDown = 0.15;
  private maxSteerRad = 0.6;
  private steerAngleDeg = 0;
  private steerRefYawRad = 0;

  constructor(
    world: RAPIER.World,
    chassisBody: RAPIER.RigidBody,
    config: VehicleConfig,
    hp: FrontCornerHardpoints,
    options: {
      coiloverAxis?: CornerCoiloverAxis;
      steerable?: boolean;
    } = {},
  ) {
    this.world = world;
    this.chassisBody = chassisBody;
    this.hp = hp;
    this.coiloverAxis = options.coiloverAxis ?? 'front';
    this.steerable = options.steerable ?? false;
    this.motionRatio = estimateMotionRatio(hp);
    this.installedCoilover = installedCoiloverLength(hp);
    this.telemetry.motionRatio = this.motionRatio;

    const ct = chassisBody.translation();
    const cr = chassisBody.rotation();
    const hubWorld = chassisLocalToWorld(
      { x: ct.x, y: ct.y, z: ct.z },
      cr,
      hp.wheelCenter,
    );
    this.telemetry.designWheelY = hubWorld.y;
    const rot: RAPIER.Rotation = { x: cr.x, y: cr.y, z: cr.z, w: cr.w };

    const knuckleMass = this.steerable
      ? SIMPLE_CORNER_MASSES.knuckle
      : SIMPLE_CORNER_MASSES.knuckle + SIMPLE_CORNER_MASSES.carrier;

    if (this.steerable) {
      this.carrier = this.makeBody(hubWorld, rot);
      applyBodyMass(this.carrier, SIMPLE_CORNER_MASSES.carrier);
      this.springJoint = this.prismatic(chassisBody, this.carrier, hp.wheelCenter);
      this.knuckle = this.makeBody(hubWorld, rot);
      applyBodyMass(this.knuckle, knuckleMass);
      this.steerJoint = this.revolute(this.carrier, this.knuckle, UP);
    } else {
      this.carrier = null;
      this.steerJoint = null;
      this.knuckle = this.makeBody(hubWorld, rot);
      applyBodyMass(this.knuckle, knuckleMass);
      this.springJoint = this.prismatic(chassisBody, this.knuckle, hp.wheelCenter);
    }

    this.hub = this.makeBody(hubWorld, rot);
    this.hub.setAdditionalMassProperties(
      SIMPLE_CORNER_MASSES.wheel,
      ORIGIN,
      {
        x: config.drivetrain.wheelRotationalInertia,
        y: SIMPLE_CORNER_MASSES.wheel * 0.12,
        z: SIMPLE_CORNER_MASSES.wheel * 0.12,
      },
      { x: 0, y: 0, z: 0, w: 1 },
      true,
    );
    this.addWheelCollider(config);
    this.revolute(this.knuckle, this.hub, AXLE);

    for (const body of this.allDynamicBodies()) {
      const t = body.translation();
      const r = body.rotation();
      this.designPoses.push({
        body,
        pos: { x: t.x, y: t.y, z: t.z },
        rot: { x: r.x, y: r.y, z: r.z, w: r.w },
      });
    }

    this.applyCoilover(config);
    const params = this.coiloverParams(config);
    const initialRest =
      params.restLength > 0 ? params.restLength : this.installedCoilover;
    this.setCoiloverRestLength(initialRest);
    this.captureSteerReference();
  }

  private makeBody(pos: Vec3, rot: RAPIER.Rotation): RAPIER.RigidBody {
    return this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setRotation(rot)
        .setCanSleep(false)
        .setLinearDamping(0.02)
        .setAngularDamping(0.05),
    );
  }

  private prismatic(
    parent: RAPIER.RigidBody,
    child: RAPIER.RigidBody,
    parentAnchor: Vec3,
  ): RAPIER.PrismaticImpulseJoint {
    const joint = this.world.createImpulseJoint(
      RAPIER.JointData.prismatic(parentAnchor, ORIGIN, UP),
      parent,
      child,
      true,
    ) as RAPIER.PrismaticImpulseJoint;
    joint.setContactsEnabled(false);
    return joint;
  }

  private revolute(
    parent: RAPIER.RigidBody,
    child: RAPIER.RigidBody,
    axis: Vec3,
  ): RAPIER.RevoluteImpulseJoint {
    const joint = this.world.createImpulseJoint(
      RAPIER.JointData.revolute(ORIGIN, ORIGIN, axis),
      parent,
      child,
      true,
    ) as RAPIER.RevoluteImpulseJoint;
    joint.setContactsEnabled(false);
    return joint;
  }

  private addWheelCollider(config: VehicleConfig): void {
    const shape = tyreRoundCylinder(config.tire);
    const collider = RAPIER.ColliderDesc.roundCylinder(
      shape.halfHeight,
      shape.radius,
      shape.border,
    )
      .setDensity(0)
      .setFriction(0)
      .setSensor(tyreSimUsesCage(config.tire.simModel))
      .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
      .setContactForceEventThreshold(0)
      .setRestitution(0.05)
      .setCollisionGroups(wheelCollisionGroups);
    const quat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      Math.PI / 2,
    );
    collider.setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w });
    this.world.createCollider(collider, this.hub);
  }

  private coiloverParams(config: VehicleConfig): CoiloverParams {
    return this.coiloverAxis === 'rear'
      ? config.coiloverRear
      : config.coiloverFront;
  }

  setSteerAngleDeg(angleDeg: number): void {
    this.steerAngleDeg = angleDeg;
  }

  setCoiloverRestLength(length: number): void {
    const mr = Math.max(this.motionRatio, 1e-3);
    // Longer coilover rest pushes the wheel down: negative along chassis up.
    this.motorTarget = -(length - this.installedCoilover) / mr;
    this.pushSpringMotor();
  }

  applyCoilover(config: VehicleConfig): void {
    const params = this.coiloverParams(config);
    const mr = Math.max(this.motionRatio, 1e-3);
    this.kCoil = params.springStiffness;
    this.cCoil = params.damping;
    this.kWheel = params.springStiffness * mr * mr;
    this.cWheel = params.damping * mr * mr;
    this.travelUp = params.maxCompression / mr;
    this.travelDown = params.maxExtension / mr;
    this.maxSteerRad = Math.max(0.05, config.drivetrain.maxSteerAngle);
    this.telemetry.wheelRate = this.kWheel;
    this.pushSpringMotor();
    this.pushSteerMotor();
  }

  private pushSpringMotor(): void {
    const min = -this.travelDown;
    const max = this.travelUp;
    this.springJoint.setLimits(min, max);
    this.springJoint.configureMotorModel(RAPIER.MotorModel.ForceBased);
    this.springJoint.setMotorMaxForce(SPRING_MAX_FORCE);
    const target = THREE.MathUtils.clamp(this.motorTarget, min, max);
    this.springJoint.configureMotorPosition(target, this.kWheel, this.cWheel);
  }

  private pushSteerMotor(): void {
    if (!this.steerJoint) return;
    const max = this.maxSteerRad;
    this.steerJoint.setLimits(-max, max);
    this.steerJoint.configureMotorModel(RAPIER.MotorModel.ForceBased);
    this.steerJoint.setMotorMaxForce(STEER_MAX_TORQUE);
    const target = THREE.MathUtils.clamp(
      (this.steerAngleDeg * Math.PI) / 180,
      -max,
      max,
    );
    this.steerJoint.configureMotorPosition(target, STEER_STIFFNESS, STEER_DAMPING);
  }

  wheelAxisWorld(out: THREE.Vector3): THREE.Vector3 {
    const kr = this.knuckle.rotation();
    _qBody.set(kr.x, kr.y, kr.z, kr.w).normalize();
    return out.set(AXLE.x, AXLE.y, AXLE.z).applyQuaternion(_qBody).normalize();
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

  enforceHubSpinLock(_options?: {
    coasting?: boolean;
    config?: VehicleConfig;
    chassisLongitudinalSpeedMs?: number;
    dt?: number;
  }): void {}

  private chassisUp(out: THREE.Vector3): THREE.Vector3 {
    const cr = this.chassisBody.rotation();
    _qChassis.set(cr.x, cr.y, cr.z, cr.w).normalize();
    return out.set(0, 1, 0).applyQuaternion(_qChassis);
  }

  /** Travel along chassis up. Positive is bump (wheel closer to the body). */
  private suspensionTravel(): { s: number; sDot: number } {
    const up = this.chassisUp(_up);
    const ct = this.chassisBody.translation();
    const cr = this.chassisBody.rotation();
    const anchor = chassisLocalToWorld(
      { x: ct.x, y: ct.y, z: ct.z },
      cr,
      this.hp.wheelCenter,
    );
    const ht = this.hub.translation();
    const s =
      (ht.x - anchor.x) * up.x +
      (ht.y - anchor.y) * up.y +
      (ht.z - anchor.z) * up.z;

    const hv = this.pointVelocity(this.hub, ht);
    const cv = this.pointVelocity(this.chassisBody, anchor);
    const sDot =
      (hv.x - cv.x) * up.x + (hv.y - cv.y) * up.y + (hv.z - cv.z) * up.z;
    return { s, sDot };
  }

  private pointVelocity(
    body: RAPIER.RigidBody,
    world: { x: number; y: number; z: number },
  ): Vec3 {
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

  private knuckleYawRad(): number {
    const cr = this.chassisBody.rotation();
    const kr = this.knuckle.rotation();
    _qChassis.set(cr.x, cr.y, cr.z, cr.w).normalize();
    _qBody.set(kr.x, kr.y, kr.z, kr.w).normalize();
    _fwd.set(0, 0, 1).applyQuaternion(_qBody);
    _fwd.applyQuaternion(_qChassis.clone().invert());
    const lenSq = _fwd.x * _fwd.x + _fwd.z * _fwd.z;
    if (lenSq < 1e-10) return 0;
    return Math.atan2(_fwd.x, _fwd.z);
  }

  private captureSteerReference(): void {
    this.steerRefYawRad = this.knuckleYawRad();
  }

  recaptureSteerReference(): void {
    this.captureSteerReference();
  }

  updateTelemetry(): void {
    const hubPos = this.hub.translation();
    this.telemetry.wheelTravelMm =
      (hubPos.y - this.telemetry.designWheelY) * 1000;

    const kr = this.knuckle.rotation();
    _qBody.set(kr.x, kr.y, kr.z, kr.w).normalize();
    const axle = new THREE.Vector3(1, 0, 0).applyQuaternion(_qBody);
    this.telemetry.camberDeg =
      (Math.asin(THREE.MathUtils.clamp(axle.y, -1, 1)) * 180) / Math.PI;

    const mr = Math.max(this.motionRatio, 1e-3);
    const { s, sDot } = this.suspensionTravel();
    // Coilover shortens as the wheel bumps, and the motor rest sits below design.
    const compression = (s - this.motorTarget) * mr;
    const springForce = this.kCoil * compression;
    const dampingForce = this.cCoil * mr * sDot;
    this.coiloverTelemetry.length = this.installedCoilover - s * mr;
    this.coiloverTelemetry.compression = Math.max(0, compression);
    this.coiloverTelemetry.springForce = springForce;
    this.coiloverTelemetry.dampingForce = dampingForce;
    this.coiloverTelemetry.totalForce = springForce + dampingForce;

    this.telemetry.coiloverCompressionMm = compression * 1000;
    this.telemetry.springForce = springForce;
    this.telemetry.dampingForce = dampingForce;
    this.telemetry.upperArmAngleDeg = 0;
    this.telemetry.lowerArmAngleDeg = 0;

    const av = this.hub.angvel();
    this.telemetry.hubOmega =
      av.x * axle.x + av.y * axle.y + av.z * axle.z;

    const yaw = this.knuckleYawRad();
    // Positive rotation about chassis up points the wheel left, which atan2 reports negative.
    this.telemetry.steerAngleDeg =
      ((-(yaw - this.steerRefYawRad)) * 180) / Math.PI;
  }

  allDynamicBodies(): RAPIER.RigidBody[] {
    return this.carrier
      ? [this.carrier, this.knuckle, this.hub]
      : [this.knuckle, this.hub];
  }

  worldLinkPoints() {
    return syntheticWishboneLinkPoints(this.chassisBody, this.hp, this.hub);
  }

  resetPose(): void {
    for (const { body, pos, rot } of this.designPoses) {
      body.setTranslation(pos, true);
      body.setRotation(rot, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    this.steerAngleDeg = 0;
    this.pushSteerMotor();
    this.captureSteerReference();
  }
}
