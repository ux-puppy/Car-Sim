import * as THREE from 'three';
import * as RAPIER from '@dimforge/rapier3d-compat';
import type { VehicleConfig } from '../physics/VehicleConfig';
import { chassisHalfExtents } from '../physics/suspension/HardpointsFromDimensions';
import { createChassisFrameMaterial } from './chassisFrameMaterial';

/** Stations along the shell. Enough to read a few degrees of chassis twist. */
const SEGMENTS = 12;
const STATIONS = SEGMENTS + 1;
const CORNERS = 4;

const CORNER_X = [1, -1, -1, 1];
const CORNER_Y = [1, 1, -1, -1];

const _rearPos = new THREE.Vector3();
const _frontPos = new THREE.Vector3();
const _rearQuat = new THREE.Quaternion();
const _frontQuat = new THREE.Quaternion();
const _sectionQuat = new THREE.Quaternion();
const _tail = new THREE.Vector3();
const _nose = new THREE.Vector3();
const _center = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _local = new THREE.Vector3();

/**
 * One shell spanning the rear section and the front section.
 * Stations slerp from the rear body orientation to the front body
 * orientation, so torsional twist shows up as a bent cuboid.
 */
export function fillBentCuboidPositions(
  positions: Float32Array,
  rearPos: THREE.Vector3,
  rearQuat: THREE.Quaternion,
  frontPos: THREE.Vector3,
  frontQuat: THREE.Quaternion,
  halfW: number,
  halfH: number,
  halfLen: number,
): void {
  _local.set(0, 0, -halfLen).applyQuaternion(rearQuat);
  _tail.copy(rearPos).add(_local);
  _local.set(0, 0, halfLen).applyQuaternion(frontQuat);
  _nose.copy(frontPos).add(_local);

  let offset = 0;
  for (let station = 0; station < STATIONS; station++) {
    const t = station / SEGMENTS;
    _sectionQuat.slerpQuaternions(rearQuat, frontQuat, t);
    _center.lerpVectors(_tail, _nose, t);
    _right.set(1, 0, 0).applyQuaternion(_sectionQuat);
    _up.set(0, 1, 0).applyQuaternion(_sectionQuat);

    for (let corner = 0; corner < CORNERS; corner++) {
      positions[offset++] =
        _center.x + CORNER_X[corner] * halfW * _right.x + CORNER_Y[corner] * halfH * _up.x;
      positions[offset++] =
        _center.y + CORNER_X[corner] * halfW * _right.y + CORNER_Y[corner] * halfH * _up.y;
      positions[offset++] =
        _center.z + CORNER_X[corner] * halfW * _right.z + CORNER_Y[corner] * halfH * _up.z;
    }
  }
}

function buildIndices(): Uint16Array {
  const index: number[] = [];
  for (let segment = 0; segment < SEGMENTS; segment++) {
    const a = segment * CORNERS;
    const b = a + CORNERS;
    for (let corner = 0; corner < CORNERS; corner++) {
      const next = (corner + 1) % CORNERS;
      index.push(a + corner, b + corner, b + next, a + corner, b + next, a + next);
    }
  }
  index.push(0, 1, 2, 0, 2, 3);
  const front = SEGMENTS * CORNERS;
  index.push(front, front + 2, front + 1, front, front + 3, front + 2);
  return new Uint16Array(index);
}

const RING_STRIDE = 4;

function fillEdgePositions(linePositions: Float32Array, positions: Float32Array): void {
  let offset = 0;
  const write = (station: number, corner: number) => {
    const src = (station * CORNERS + corner) * 3;
    linePositions[offset++] = positions[src];
    linePositions[offset++] = positions[src + 1];
    linePositions[offset++] = positions[src + 2];
  };

  for (let station = 0; station < STATIONS; station += RING_STRIDE) {
    for (let corner = 0; corner < CORNERS; corner++) {
      write(station, corner);
      write(station, (corner + 1) % CORNERS);
    }
  }
  for (let segment = 0; segment < SEGMENTS; segment++) {
    for (let corner = 0; corner < CORNERS; corner++) {
      write(segment, corner);
      write(segment + 1, corner);
    }
  }
}

export class ChassisRenderer {
  readonly root = new THREE.Group();
  private readonly positions: Float32Array;
  private readonly mesh: THREE.Mesh;
  private readonly linePositions: Float32Array;
  private readonly lines: THREE.LineSegments;
  private readonly halfW: number;
  private readonly halfH: number;
  private readonly halfLen: number;

  constructor(config: VehicleConfig) {
    const extents = chassisHalfExtents(config.dimensions);
    this.halfW = extents.halfW;
    this.halfH = extents.halfH;
    this.halfLen = extents.halfLen;

    this.positions = new Float32Array(STATIONS * CORNERS * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(buildIndices(), 1));

    this.mesh = new THREE.Mesh(geometry, createChassisFrameMaterial());
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 20;
    this.mesh.frustumCulled = false;

    const ringCount = Math.ceil(STATIONS / RING_STRIDE);
    const sectionEdges = ringCount * CORNERS;
    const lengthEdges = SEGMENTS * CORNERS;
    this.linePositions = new Float32Array((sectionEdges + lengthEdges) * 2 * 3);
    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(this.linePositions, 3),
    );
    this.lines = new THREE.LineSegments(
      lineGeometry,
      new THREE.LineBasicMaterial({
        color: 0xb8e8ff,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        fog: false,
      }),
    );
    this.lines.renderOrder = 21;
    this.lines.frustumCulled = false;

    this.root.add(this.mesh, this.lines);
  }

  update(frontChassis: RAPIER.RigidBody, rearChassis: RAPIER.RigidBody): void {
    const rearT = rearChassis.translation();
    const rearR = rearChassis.rotation();
    const frontT = frontChassis.translation();
    const frontR = frontChassis.rotation();
    _rearPos.set(rearT.x, rearT.y, rearT.z);
    _frontPos.set(frontT.x, frontT.y, frontT.z);
    _rearQuat.set(rearR.x, rearR.y, rearR.z, rearR.w);
    _frontQuat.set(frontR.x, frontR.y, frontR.z, frontR.w);

    fillBentCuboidPositions(
      this.positions,
      _rearPos,
      _rearQuat,
      _frontPos,
      _frontQuat,
      this.halfW,
      this.halfH,
      this.halfLen,
    );
    fillEdgePositions(this.linePositions, this.positions);

    const meshAttr = this.mesh.geometry.getAttribute('position');
    meshAttr.needsUpdate = true;
    const lineAttr = this.lines.geometry.getAttribute('position');
    lineAttr.needsUpdate = true;
  }
}
