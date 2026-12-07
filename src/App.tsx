import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowCounterClockwise,
  Camera,
  FloppyDisk,
  GlobeHemisphereWest,
} from '@phosphor-icons/react';
import {
  SimulationViewport,
  type SimulationApi,
} from './components/SimulationViewport';
import { InspectorPanel } from './components/InspectorPanel';
import { VehicleControls } from './components/VehicleControls';
import { Button } from './components/ui/Button';
import { SwitchRow } from './components/ui/switch-row';
import { SegmentedControl } from './components/ui/segmented-control';
import {
  readLinkPivotToBody,
  readPersistCamera,
  writeLinkPivotToBody,
  writePersistCamera,
} from './rendering/CameraStorage';
import {
  defaultSuspensionDebugFlags,
  type SuspensionDebugFlags,
} from './rendering/SuspensionDebugRenderer';
import { applyPersistedInspectorSettings } from './lib/applyPersistedInspectorSettings';
import {
  bindInspectorPersistSources,
  flushInspectorPersist,
  readInspectorSettings,
  scheduleInspectorPersist,
} from './lib/inspectorSettings';
import { vehicleConfig } from './physics/VehicleConfig';
import { roadConfig } from './physics/road/RoadConfig';
import { terrainPlaneConfig } from './physics/terrain/TerrainPlaneConfig';
import { simulationSettings } from './simulation/SimulationSettings';
import type { RigKind } from './physics/SuspensionRig';
import type { TelemetrySnapshot } from './telemetry/Telemetry';
import {
  getGeometryLayoutRevision,
  subscribeGeometryLayoutRevision,
} from './physics/geometryLayoutRevision';

const bootInspector = applyPersistedInspectorSettings();

function defaultRoadHeights(kind: RigKind): number[] {
  if (kind === 'fullVehicle') return [0, 0, 0, 0];
  if (kind === 'frontAxle' || kind === 'rearAxle') return [0, 0];
  if (kind === 'freeRoam') return [];
  return [0];
}

function roadHeightsForRig(kind: RigKind): number[] {
  const saved = readInspectorSettings()?.roadHeightsByRig?.[kind];
  if (saved && saved.length > 0) return [...saved];
  return defaultRoadHeights(kind);
}

const RIG_OPTIONS: { value: RigKind; label: string }[] = [
  { value: 'quarterCar', label: 'Quarter car' },
  { value: 'frontAxle', label: 'Front axle' },
  { value: 'rearAxle', label: 'Rear axle' },
  { value: 'fullVehicle', label: 'Full vehicle' },
  { value: 'freeRoam', label: 'Free roam' },
];

function rigSubtitle(kind: RigKind): string {
  if (kind === 'freeRoam') {
    return 'Stage 6 — free-roam vehicle, drivetrain, driver input';
  }
  if (kind === 'fullVehicle') {
    return 'Stage 4 — full vehicle, four-post rig, chassis torsion';
  }
  if (kind === 'frontAxle') {
    return 'Stage 2 — double-wishbone front axle (heave + roll)';
  }
  if (kind === 'rearAxle') {
    return 'Stage 3 — double-wishbone rear axle (heave + roll)';
  }
  return 'Stage 1 — double-wishbone corner on quarter-car bench';
}

export default function App() {
  const simRef = useRef<SimulationApi | null>(null);
  const rigKindRef = useRef<RigKind>(bootInspector?.rigKind ?? 'quarterCar');
  const [rigKind, setRigKind] = useState<RigKind>(rigKindRef.current);
  const [cameraLink, setCameraLink] = useState(() => readLinkPivotToBody());
  const [persistCamera, setPersistCamera] = useState(() => readPersistCamera());
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [debugFlags, setDebugFlags] = useState<SuspensionDebugFlags>(() => ({
    ...defaultSuspensionDebugFlags,
    ...bootInspector?.debug,
  }));
  const [roadHeights, setRoadHeights] = useState(() =>
    roadHeightsForRig(rigKindRef.current),
  );
  const roadHeightsRef = useRef(roadHeights);
  roadHeightsRef.current = roadHeights;
  const [roadLabels, setRoadLabels] = useState(['Front left']);
  const geometryLayoutRevision = useSyncExternalStore(
    subscribeGeometryLayoutRevision,
    getGeometryLayoutRevision,
  );

  useEffect(() => {
    bindInspectorPersistSources({
      vehicle: () => vehicleConfig.toSnapshot(),
      road: () => roadConfig.params,
      terrain: () => terrainPlaneConfig.params,
      simulation: () => simulationSettings.params,
    });
    scheduleInspectorPersist({
      rigKind: rigKindRef.current,
      debug: debugFlags,
      roadHeightsByRig: {
        [rigKindRef.current]: roadHeightsRef.current,
      },
    });
    return () => flushInspectorPersist();
  }, []);
  const onReady = useCallback((api: SimulationApi) => {
    simRef.current = api;
    const settings = api.getCameraSettings();
    setCameraLink(settings.linkPivotToBody);
    roadHeightsRef.current.forEach((h, i) => api.setRoadHeight(i, h));
    setRoadHeights([...roadHeightsRef.current]);
    if (api.getRigKind() === 'freeRoam') {
      setRoadLabels([]);
      setRoadHeights([]);
    } else if (api.getRigKind() === 'fullVehicle') {
      setRoadLabels(['FL', 'FR', 'RL', 'RR']);
    } else if (api.getRigKind() === 'frontAxle') {
      setRoadLabels(['Front left', 'Front right']);
    } else if (api.getRigKind() === 'rearAxle') {
      setRoadLabels(['Rear left', 'Rear right']);
    } else {
      setRoadLabels(['Front left']);
    }
  }, []);

  const onTelemetry = useCallback((snap: TelemetrySnapshot) => {
    setTelemetry(snap);
    if (snap.bench) {
      setRoadHeights(snap.bench.roadHeights);
    }
  }, []);

  const onRoadHeightChange = useCallback((index: number, h: number) => {
    setRoadHeights((prev) => {
      const next = [...prev];
      next[index] = h;
      scheduleInspectorPersist({
        roadHeightsByRig: { [rigKindRef.current]: next },
      });
      return next;
    });
    simRef.current?.setRoadHeight(index, h);
  }, []);

  const onRigKindChange = useCallback((kind: RigKind) => {
    rigKindRef.current = kind;
    setRigKind(kind);
    setTelemetry(null);
    simRef.current = null;
    const heights = roadHeightsForRig(kind);
    setRoadHeights(heights);
    roadHeightsRef.current = heights;
    scheduleInspectorPersist({ rigKind: kind, roadHeightsByRig: { [kind]: heights } });
    if (kind === 'fullVehicle') {
      setRoadLabels(['FL', 'FR', 'RL', 'RR']);
    } else if (kind === 'frontAxle') {
      setRoadLabels(['Front left', 'Front right']);
    } else if (kind === 'rearAxle') {
      setRoadLabels(['Rear left', 'Rear right']);
    } else if (kind === 'freeRoam') {
      setRoadLabels([]);
    } else {
      setRoadLabels(['Front left']);
    }
  }, []);

  const onDebugChange = useCallback((flags: SuspensionDebugFlags) => {
    setDebugFlags(flags);
    scheduleInspectorPersist({ debug: flags });
  }, []);

  return (
    <div className="flex h-screen min-h-0 flex-col">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-editor-shell px-4 py-3">
        <div className="min-w-0">
          <h1 className="text-sm font-semibold leading-tight">
            Vehicle Physics Laboratory
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {rigSubtitle(rigKind)}
          </p>
          <div className="mt-2 max-w-xs">
            <SegmentedControl
              compact
              fullWidth
              options={RIG_OPTIONS}
              value={rigKind}
              onChange={onRigKindChange}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => simRef.current?.setCameraMode('follow')}
          >
            <Camera size={16} weight="bold" className="mr-1.5" />
            Follow
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => simRef.current?.setCameraMode('orbit')}
            title="Blender-style: MMB rotate, Shift+MMB pan, Ctrl+MMB zoom, scroll zoom"
          >
            <GlobeHemisphereWest size={16} weight="bold" className="mr-1.5" />
            Free view
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => simRef.current?.resetCamera()}
            aria-label="Reset camera"
          >
            <ArrowCounterClockwise size={16} weight="bold" />
          </Button>
          <div className="hidden min-w-[12rem] flex-col gap-1 border-l border-border pl-3 lg:flex">
            <SwitchRow
              compact
              label="Link pivot to chassis"
              tooltip="When off, the orbit pivot stays fixed in world space while the bench moves."
              checked={cameraLink}
              onCheckedChange={(checked) => {
                setCameraLink(checked);
                writeLinkPivotToBody(checked);
                simRef.current?.setLinkPivotToBody(checked);
              }}
            />
            <SwitchRow
              compact
              label="Remember camera"
              tooltip="Save view angle and pivot; restored on reload."
              checked={persistCamera}
              onCheckedChange={(checked) => {
                setPersistCamera(checked);
                writePersistCamera(checked);
                if (checked) {
                  simRef.current?.saveCameraNow();
                }
              }}
            />
          </div>
          {persistCamera && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => simRef.current?.saveCameraNow()}
              title="Save current camera now"
            >
              <FloppyDisk size={16} weight="bold" />
            </Button>
          )}
        </div>
      </header>
      <main className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-h-0 h-full grid-rows-[minmax(0,1fr)_auto] overflow-hidden">
          <SimulationViewport
            key={`${rigKind}-${geometryLayoutRevision}`}
            rigKind={rigKind}
            debugFlags={debugFlags}
            cameraLinkToBody={cameraLink}
            persistCamera={persistCamera}
            onTelemetry={onTelemetry}
            onReady={onReady}
          />
          <VehicleControls
            rigKind={rigKind}
            roadHeights={roadHeights}
            roadLabels={roadLabels}
            onRoadHeightChange={onRoadHeightChange}
            onReset={() => simRef.current?.resetBench()}
          />
        </div>
        <InspectorPanel
          rigKind={rigKind}
          telemetry={telemetry}
          debugFlags={debugFlags}
          onDebugChange={onDebugChange}
        />
      </main>
    </div>
  );
}