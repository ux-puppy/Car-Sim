import * as THREE from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import type { VehicleConfig } from '../physics/VehicleConfig';

const TYRE_PATH = '/models/';

function defaultMat(name: string): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial();
  mat.name = name;
  return mat;
}

function fallbackTyreMesh(config: VehicleConfig): THREE.Group {
  const g = new THREE.Group();
  const geo = new THREE.CylinderGeometry(
    config.tire.radius,
    config.tire.radius,
    config.tire.width,
    32,
  );
  geo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(geo, defaultMat('Tyre'));
  tire.name = 'Tyre';
  tire.castShadow = true;
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(
      config.tire.radius * 0.55,
      config.tire.radius * 0.55,
      config.tire.width * 1.02,
      12,
    ),
    defaultMat('Rim'),
  );
  rim.geometry.rotateZ(Math.PI / 2);
  rim.name = 'Rim';
  g.add(tire, rim);
  return g;
}

export interface TyreDeformHandle {
  dir: THREE.Vector3;
  compress: { value: number };
  bulge: { value: number };
  mirror: { value: number };
  innerRadius: { value: number };
  sharpness: { value: number };
  /** Unscaled tread radius in mesh space. Bead line is a fraction of this. */
  sectionRadius: number;
  rubber: THREE.Material[];
}

const deformHandles = new WeakMap<THREE.Object3D, TyreDeformHandle>();

export function tyreDeformHandle(root: THREE.Object3D): TyreDeformHandle | undefined {
  return deformHandles.get(root);
}

function isRubberName(name: string): boolean {
  const n = name.toLowerCase();
  if (n.includes('rim') || n.includes('marker')) return false;
  return n.includes('tyre') || n.includes('tire') || n.includes('rubber');
}

function attachDeformShader(material: THREE.MeshStandardMaterial, handle: TyreDeformHandle): void {
  const uniforms = {
    uContactDir: { value: handle.dir },
    uCompress: handle.compress,
    uBulge: handle.bulge,
    uInnerRadius: handle.innerRadius,
    uMirror: handle.mirror,
    uSharpness: handle.sharpness,
  };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uContactDir = uniforms.uContactDir;
    shader.uniforms.uCompress = uniforms.uCompress;
    shader.uniforms.uBulge = uniforms.uBulge;
    shader.uniforms.uInnerRadius = uniforms.uInnerRadius;
    shader.uniforms.uMirror = uniforms.uMirror;
    shader.uniforms.uSharpness = uniforms.uSharpness;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uContactDir;
uniform float uCompress;
uniform float uBulge;
uniform float uInnerRadius;
uniform float uMirror;
uniform float uSharpness;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec3 cdir = normalize(uContactDir);
cdir.x *= uMirror;
float radial = length(transformed.yz);
float tread = smoothstep(uInnerRadius, uInnerRadius * 1.08 + 1e-4, radial);
vec3 radialDir = vec3(0.0, transformed.y, transformed.z);
float rlen = max(length(radialDir), 1e-5);
radialDir /= rlen;
float facing = pow(max(0.0, dot(radialDir, cdir)), max(uSharpness, 0.5));
float dent = facing * tread;
transformed -= cdir * (uCompress * radial * dent);
float side = transformed.x >= 0.0 ? 1.0 : -1.0;
transformed.x += side * uBulge * radial * dent;`,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      `#include <normal_fragment_begin>
vec3 bent = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
if (dot(bent, vViewPosition) < 0.0) bent = -bent;
normal = bent;`,
    );
  };
  const previous = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => `${previous ? previous() : ''}|tyre-deform-v3`;
  material.needsUpdate = true;
}

function bindDeform(root: THREE.Object3D, sectionRadius: number, mirror: number): void {
  const handle: TyreDeformHandle = {
    dir: new THREE.Vector3(0, -1, 0),
    compress: { value: 0 },
    bulge: { value: 0 },
    mirror: { value: mirror },
    innerRadius: { value: sectionRadius * 0.55 },
    sharpness: { value: 4 },
    sectionRadius,
    rubber: [],
  };
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const source = child.material;
    const list = Array.isArray(source) ? source : [source];
    const materials = list.map((mat) => {
      const cloned = mat.clone();
      if (
        isRubberName(`${child.name} ${cloned.name}`) &&
        cloned instanceof THREE.MeshStandardMaterial
      ) {
        attachDeformShader(cloned, handle);
        handle.rubber.push(cloned);
      }
      return cloned;
    });
    child.material = Array.isArray(source) ? materials : materials[0];
  });
  deformHandles.set(root, handle);
}

let prototypePromise: Promise<THREE.Object3D | null> | null = null;

export function loadTyrePrototype(): Promise<THREE.Object3D | null> {
  if (!prototypePromise) {
    prototypePromise = (async () => {
      const obj = await new OBJLoader().setPath(TYRE_PATH).loadAsync('Tyre.obj');

      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj);
      const center = box.getCenter(new THREE.Vector3());

      obj.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        child.castShadow = true;
        child.receiveShadow = true;
        child.geometry = child.geometry.clone();
        child.geometry.translate(-center.x, -center.y, -center.z);
        const src = child.material;
        const names = Array.isArray(src)
          ? src.map((m) => m.name ?? '')
          : [src?.name ?? child.name ?? ''];
        if (Array.isArray(src)) {
          child.material = names.map((n) => defaultMat(n || 'Tyre'));
        } else {
          child.material = defaultMat(names[0] || 'Tyre');
        }
      });
      obj.position.set(0, 0, 0);
      obj.updateMatrixWorld(true);
      return obj;
    })().catch((err) => {
      console.warn('Tyre OBJ failed to load; using cylinder wheels.', err);
      return null;
    });
  }
  return prototypePromise;
}

export function createTyreMesh(
  config: VehicleConfig,
  prototype: THREE.Object3D | null,
  options: { leftSide?: boolean } = {},
): THREE.Object3D {
  if (!prototype) {
    const mesh = fallbackTyreMesh(config);
    if (options.leftSide) mesh.scale.x = -1;
    bindDeform(mesh, config.tire.radius, options.leftSide ? -1 : 1);
    return mesh;
  }

  const box = new THREE.Box3().setFromObject(prototype);
  const size = box.getSize(new THREE.Vector3());
  const radial = Math.max(size.y, size.z, 1e-4);
  const width = Math.max(size.x, 1e-4);
  const radiusScale = (config.tire.radius * 2) / radial;
  const widthScale = config.tire.width / width;

  const mesh = prototype.clone(true);
  mesh.scale.set(
    options.leftSide ? -widthScale : widthScale,
    radiusScale,
    radiusScale,
  );
  mesh.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  const unscaledRadius = radial * 0.5;
  bindDeform(mesh, unscaledRadius, options.leftSide ? -1 : 1);
  return mesh;
}
