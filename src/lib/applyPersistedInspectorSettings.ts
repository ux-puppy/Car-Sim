import { bumpGeometryLayoutRevision } from '../physics/geometryLayoutRevision';
import { vehicleConfig } from '../physics/VehicleConfig';
import { roadConfig } from '../physics/road/RoadConfig';
import { terrainPlaneConfig } from '../physics/terrain/TerrainPlaneConfig';
import { simulationSettings } from '../simulation/SimulationSettings';
import { chaseCameraConfig } from '../rendering/CameraConfig';
import {
  bindInspectorPersistSources,
  readInspectorSettings,
  type PersistedInspectorSettings,
} from './inspectorSettings';

/** Apply saved setup/road once at startup (before React mounts the sim). */
export function applyPersistedInspectorSettings(): PersistedInspectorSettings | null {
  bindInspectorPersistSources({
    vehicle: () => vehicleConfig.toSnapshot(),
    road: () => roadConfig.params,
    terrain: () => terrainPlaneConfig.params,
    simulation: () => simulationSettings.params,
    camera: () => chaseCameraConfig.params,
  });
  const stored = readInspectorSettings();
  if (!stored) return null;

  if (stored.vehicle) {
    vehicleConfig.importSnapshot(stored.vehicle);
    if (stored.vehicle.dimensions) {
      bumpGeometryLayoutRevision();
    }
  }
  if (stored.road) {
    roadConfig.importParams(stored.road);
  }
  if (stored.terrain) {
    terrainPlaneConfig.importParams(stored.terrain);
  }
  if (stored.simulation) {
    simulationSettings.importParams(stored.simulation);
  }
  if (stored.camera) {
    chaseCameraConfig.importParams(stored.camera);
  }
  return stored;
}