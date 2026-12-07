/** Bumped when wheelbase / track / mount height changes so the viewport rebuilds the rig. */
let revision = 0;
const listeners = new Set<() => void>();

export function getGeometryLayoutRevision(): number {
  return revision;
}

export function bumpGeometryLayoutRevision(): void {
  revision += 1;
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeGeometryLayoutRevision(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}