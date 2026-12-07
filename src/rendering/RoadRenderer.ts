import * as THREE from 'three';
import { ROAD_SURFACE_Y, type RollingRoad } from '../physics/road/RollingRoad';

const SKIRT_BOTTOM = -0.25;
const STRIPE_SPACING = 2;
const STRIPE_WIDTH = 0.18;

export class RoadRenderer {
  readonly root = new THREE.Group();
  private road: RollingRoad;
  private surface: THREE.Mesh;
  private skirts: THREE.Mesh;
  private builtVersion = -1;

  constructor(road: RollingRoad) {
    this.road = road;
    this.surface = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.95,
        metalness: 0,
      }),
    );
    this.surface.receiveShadow = true;
    this.skirts = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshStandardMaterial({
        color: 0x2a2f35,
        roughness: 0.8,
        side: THREE.DoubleSide,
      }),
    );
    this.root.add(this.surface, this.skirts);
  }

  private rebuild(): void {
    const { vertices, indices, rows, columns } = this.road;

    const colors = new Float32Array(vertices.length);
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < columns; j++) {
        const v = i * columns + j;
        const y = vertices[v * 3 + 1] - ROAD_SURFACE_Y;
        const z = vertices[v * 3 + 2];
        const phase = ((z % STRIPE_SPACING) + STRIPE_SPACING) % STRIPE_SPACING;
        const stripe = phase < STRIPE_WIDTH;
        const edge = j === 0 || j === columns - 1;
        // Asphalt tinted by height so bumps read lighter and dips darker.
        let shade = 0.27 + THREE.MathUtils.clamp(y * 2.5, -0.12, 0.15);
        if (stripe) shade = 0.55;
        if (edge) shade = 0.85;
        colors[v * 3] = shade;
        colors[v * 3 + 1] = shade;
        colors[v * 3 + 2] = shade * (edge ? 0.75 : 1.04);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(vertices.slice(), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(new THREE.BufferAttribute(indices.slice(), 1));
    geo.computeVertexNormals();
    this.surface.geometry.dispose();
    this.surface.geometry = geo;

    const skirtPos = new Float32Array(rows * 4 * 3);
    const skirtIdx: number[] = [];
    for (const [side, j] of [
      [0, 0],
      [1, columns - 1],
    ] as const) {
      for (let i = 0; i < rows; i++) {
        const src = (i * columns + j) * 3;
        const top = (side * rows * 2 + i * 2) * 3;
        skirtPos[top] = vertices[src];
        skirtPos[top + 1] = vertices[src + 1];
        skirtPos[top + 2] = vertices[src + 2];
        skirtPos[top + 3] = vertices[src];
        skirtPos[top + 4] = SKIRT_BOTTOM;
        skirtPos[top + 5] = vertices[src + 2];
        if (i < rows - 1) {
          const a = side * rows * 2 + i * 2;
          skirtIdx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
        }
      }
    }
    const skirtGeo = new THREE.BufferGeometry();
    skirtGeo.setAttribute('position', new THREE.BufferAttribute(skirtPos, 3));
    skirtGeo.setIndex(skirtIdx);
    skirtGeo.computeVertexNormals();
    this.skirts.geometry.dispose();
    this.skirts.geometry = skirtGeo;

    this.builtVersion = this.road.version;
  }

  update(): void {
    if (this.builtVersion !== this.road.version) this.rebuild();
    const t = this.road.body.translation();
    this.root.position.set(t.x, t.y, t.z);
  }
}
