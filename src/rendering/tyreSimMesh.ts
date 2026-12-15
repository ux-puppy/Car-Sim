import * as THREE from 'three';
import { tyreRoundCylinder } from '../physics/tire/tyreShape';

/** Revolved rounded section, axle along local X, matching the wheel collider. */
export function createRoundedTyreGeometry(tire: {
  radius: number;
  width: number;
  shoulderRoundness: number;
}): THREE.LatheGeometry {
  const shape = tyreRoundCylinder(tire);
  const { outerRadius, outerHalfWidth, border } = shape;
  const halfFlat = Math.max(0.001, outerHalfWidth - border);
  const shoulderRadial = Math.max(0.001, outerRadius - border);
  const bead = outerRadius * 0.58;
  const steps = 12;
  const points: THREE.Vector2[] = [];

  points.push(new THREE.Vector2(bead, -outerHalfWidth));
  points.push(new THREE.Vector2(shoulderRadial, -outerHalfWidth));
  for (let i = 1; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    points.push(
      new THREE.Vector2(
        shoulderRadial + Math.sin(a) * border,
        -halfFlat - Math.cos(a) * border,
      ),
    );
  }
  points.push(new THREE.Vector2(outerRadius, halfFlat));
  for (let i = 1; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    points.push(
      new THREE.Vector2(
        outerRadius - (1 - Math.cos(a)) * border,
        halfFlat + Math.sin(a) * border,
      ),
    );
  }
  points.push(new THREE.Vector2(bead, outerHalfWidth));

  const geo = new THREE.LatheGeometry(points, 40);
  geo.rotateZ(Math.PI / 2);
  return geo;
}
