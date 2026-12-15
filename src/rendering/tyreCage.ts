import * as THREE from 'three';
import type { TyreCage } from '../physics/tire/softTyre';

interface CageBinding {
  mesh: THREE.Mesh;
  original: Float32Array;
  tri: Int16Array;
  bary: Float32Array;
  sx: number;
  sy: number;
  sz: number;
}

const bindings = new WeakMap<THREE.Object3D, CageBinding[]>();

function isRubberName(name: string): boolean {
  const n = name.toLowerCase();
  if (n.includes('rim') || n.includes('marker')) return false;
  return n.includes('tyre') || n.includes('tire') || n.includes('rubber');
}

function rubberMask(mesh: THREE.Mesh): Uint8Array | null {
  const geo = mesh.geometry;
  const position = geo.getAttribute('position');
  if (!position) return null;
  const mask = new Uint8Array(position.count);
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const index = geo.getIndex();
  let any = false;
  if (geo.groups.length > 0 && index) {
    for (const group of geo.groups) {
      const mat = mats[group.materialIndex ?? 0];
      if (!isRubberName(`${mesh.name} ${mat?.name ?? ''}`)) continue;
      const end = group.start + group.count;
      for (let i = group.start; i < end; i++) {
        mask[index.getX(i)] = 1;
        any = true;
      }
    }
  } else if (isRubberName(`${mesh.name} ${mats[0]?.name ?? ''}`)) {
    mask.fill(1);
    any = true;
  }
  return any ? mask : null;
}

/** Closest point on a triangle. u, v, w weight A, B, C. */
function closestBary(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
): { u: number; v: number; w: number; distSq: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const acx = cx - ax;
  const acy = cy - ay;
  const acz = cz - az;
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  const finish = (u: number, v: number, w: number) => {
    const x = u * ax + v * bx + w * cx - px;
    const y = u * ay + v * by + w * cy - py;
    const z = u * az + v * bz + w * cz - pz;
    return { u, v, w, distSq: x * x + y * y + z * z };
  };
  if (d1 <= 0 && d2 <= 0) return finish(1, 0, 0);
  const bpx = px - bx;
  const bpy = py - by;
  const bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return finish(0, 1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return finish(1 - v, v, 0);
  }
  const cpx = px - cx;
  const cpy = py - cy;
  const cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return finish(0, 0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return finish(1 - w, 0, w);
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return finish(0, 1 - w, w);
  }
  const sum = va + vb + vc;
  if (sum === 0) return finish(1, 0, 0);
  const denom = 1 / sum;
  const v = vb * denom;
  const w = vc * denom;
  return finish(1 - v - w, v, w);
}

export function bindTyreCage(root: THREE.Object3D, cage: TyreCage): void {
  const sx = root.scale.x || 1;
  const sy = root.scale.y || 1;
  const sz = root.scale.z || 1;
  const bound: CageBinding[] = [];
  const triCount = cage.indices.length / 3;
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const mask = rubberMask(child);
    if (!mask) return;
    const geometry = child.geometry.clone();
    child.geometry = geometry;
    const position = geometry.getAttribute('position');
    const count = position.count;
    const original = new Float32Array(count * 3);
    const tri = new Int16Array(count * 3);
    const bary = new Float32Array(count * 3);
    tri.fill(-1);
    for (let i = 0; i < count; i++) {
      original[i * 3] = position.getX(i);
      original[i * 3 + 1] = position.getY(i);
      original[i * 3 + 2] = position.getZ(i);
      if (!mask[i]) continue;
      const px = original[i * 3] * sx;
      const py = original[i * 3 + 1] * sy;
      const pz = original[i * 3 + 2] * sz;
      let best = 0.2 * 0.2;
      let bu = 1;
      let bv = 0;
      let bw = 0;
      let bi = -1;
      for (let t = 0; t < triCount; t++) {
        const ia = cage.indices[t * 3] * 3;
        const ib = cage.indices[t * 3 + 1] * 3;
        const ic = cage.indices[t * 3 + 2] * 3;
        const hit = closestBary(
          px,
          py,
          pz,
          cage.rest[ia],
          cage.rest[ia + 1],
          cage.rest[ia + 2],
          cage.rest[ib],
          cage.rest[ib + 1],
          cage.rest[ib + 2],
          cage.rest[ic],
          cage.rest[ic + 1],
          cage.rest[ic + 2],
        );
        if (hit.distSq < best) {
          best = hit.distSq;
          bu = hit.u;
          bv = hit.v;
          bw = hit.w;
          bi = t;
        }
      }
      if (bi < 0) continue;
      tri[i * 3] = cage.indices[bi * 3];
      tri[i * 3 + 1] = cage.indices[bi * 3 + 1];
      tri[i * 3 + 2] = cage.indices[bi * 3 + 2];
      bary[i * 3] = bu;
      bary[i * 3 + 1] = bv;
      bary[i * 3 + 2] = bw;
    }
    child.frustumCulled = false;
    const sphere = geometry.boundingSphere?.clone() ?? new THREE.Sphere();
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    if (geometry.boundingSphere) {
      sphere.copy(geometry.boundingSphere);
      sphere.radius *= 1.35;
      geometry.boundingSphere = sphere;
    }
    bound.push({ mesh: child, original, tri, bary, sx, sy, sz });
  });
  bindings.set(root, bound);
}

export function writeTyreCage(root: THREE.Object3D, cage: TyreCage, positions: Float32Array): void {
  const bound = bindings.get(root);
  if (!bound) return;
  for (const binding of bound) {
    const attr = binding.mesh.geometry.getAttribute('position');
    const arr = attr.array as Float32Array;
    arr.set(binding.original);
    const { tri, bary, sx, sy, sz } = binding;
    for (let i = 0; i < tri.length / 3; i++) {
      const a = tri[i * 3];
      if (a < 0) continue;
      const b = tri[i * 3 + 1];
      const c = tri[i * 3 + 2];
      const u = bary[i * 3];
      const v = bary[i * 3 + 1];
      const w = bary[i * 3 + 2];
      const restX = u * cage.rest[a * 3] + v * cage.rest[b * 3] + w * cage.rest[c * 3];
      const restY = u * cage.rest[a * 3 + 1] + v * cage.rest[b * 3 + 1] + w * cage.rest[c * 3 + 1];
      const restZ = u * cage.rest[a * 3 + 2] + v * cage.rest[b * 3 + 2] + w * cage.rest[c * 3 + 2];
      const defX = u * positions[a * 3] + v * positions[b * 3] + w * positions[c * 3];
      const defY = u * positions[a * 3 + 1] + v * positions[b * 3 + 1] + w * positions[c * 3 + 1];
      const defZ = u * positions[a * 3 + 2] + v * positions[b * 3 + 2] + w * positions[c * 3 + 2];
      arr[i * 3] += (defX - restX) / sx;
      arr[i * 3 + 1] += (defY - restY) / sy;
      arr[i * 3 + 2] += (defZ - restZ) / sz;
    }
    attr.needsUpdate = true;
  }
}

export function createSolidCageMesh(cage: TyreCage): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(cage.rest.slice(), 3));
  geo.setIndex(new THREE.BufferAttribute(cage.indices, 1));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

export function createSoftCageMesh(cage: TyreCage): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(cage.rest.slice(), 3));
  geo.setIndex(new THREE.BufferAttribute(cage.indices, 1));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      color: 0x7ec8ff,
      wireframe: true,
      transparent: true,
      opacity: 0.85,
    }),
  );
  mesh.frustumCulled = false;
  return mesh;
}

export function updateSoftCageMesh(mesh: THREE.Mesh, positions: Float32Array): void {
  const attr = mesh.geometry.getAttribute('position');
  const arr = attr.array as Float32Array;
  if (arr.length !== positions.length) return;
  arr.set(positions);
  attr.needsUpdate = true;
}
