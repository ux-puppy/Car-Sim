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
import { DrivingHud } from './components/DrivingHud';
import { Button } from './components/ui/Button';
import { SwitchRow } from './components/ui/switch-row';
import { SegmentedControl } from './components/ui/segmented-control';
import { ControlTooltip } from './components/ui/tooltip';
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
import {
  simulationSettings,
  useSimulationSettings,
} from './simulation/SimulationSettings';
import { chaseCameraConfig, useChaseCameraParams } from './rendering/CameraConfig';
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

const RIG_OPTIONS: { value: RigKind; label: string; tooltip: string }[] = [
  {
    value: 'quarterCar',
    label: 'Quarter car',
    tooltip: 'One corner on a rolling belt. Start here for spring and tyre tests.',
  },
  {
    value: 'frontAxle',
    label: 'Front axle',
    tooltip: 'Left and right front corners on independent belts. Check heave and roll.',
  },
  {
    value: 'rearAxle',
    label: 'Rear axle',
    tooltip: 'Left and right rear corners on independent belts.',
  },
  {
    value: 'fullVehicle',
    label: 'Full vehicle',
    tooltip: 'Four-post rig with chassis torsion between front and rear.',
  },
  {
    value: 'freeRoam',
    label: 'Free roam',
    tooltip: 'Drive on 3D-noise terrain with throttle, gears, and chase camera.',
  },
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
  const cameraParams = useChaseCameraParams();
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
  const simParams = useSimulationSettings();

  useEffect(() => {
    bindInspectorPersistSources({
      vehicle: () => vehicleConfig.toSnapshot(),
      road: () => roadConfig.params,
      terrain: () => terrainPlaneConfig.params,
      simulation: () => simulationSettings.params,
      camera: () => chaseCameraConfig.params,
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

  const stopRollingRoad = useCallback(() => {
    if (roadConfig.params.running) {
      roadConfig.set({ running: false }, false);
    }
  }, []);

  const onRigKindChange = useCallback((kind: RigKind) => {
    stopRollingRoad();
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
  }, [stopRollingRoad]);

  const onDebugChange = useCallback((flags: SuspensionDebugFlags) => {
    setDebugFlags(flags);
    scheduleInspectorPersist({ debug: flags });
  }, []);

  return (
    <div className="flex h-screen min-h-0 flex-col">
      <header className="flex shrink-0 flex-col border-b border-border bg-editor-shell">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pt-2.5">
        <div className="min-w-0">
          <h1 className="text-sm font-semibold leading-tight">
            Vehicle Physics Laboratory
          </h1>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {rigSubtitle(rigKind)}
            {simParams.suspensionPhysics === 'simple'
              ? ' · Simple suspension (visual wishbone).'
              : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ControlTooltip content="Keep the view locked to the chassis with a simple lerp. No spring.">
            <Button
              size="sm"
              variant="outline"
              onClick={() => simRef.current?.setCameraMode('follow')}
            >
              <Camera size={16} weight="bold" className="mr-1.5" />
              Follow
            </Button>
          </ControlTooltip>
          <ControlTooltip content="Third-person chase: lagged heading and a position spring. Middle-mouse look returns while you are moving.">
            <Button
              size="sm"
              variant="outline"
              onClick={() => simRef.current?.setCameraMode('chase')}
            >
              <Camera size={16} weight="bold" className="mr-1.5" />
              Chase
            </Button>
          </ControlTooltip>
          <ControlTooltip content="Blender-style orbit: middle-mouse rotate, Shift+middle pan, Ctrl+middle or scroll to zoom.">
            <Button
              size="sm"
              variant="outline"
              onClick={() => simRef.current?.setCameraMode('orbit')}
            >
              <GlobeHemisphereWest size={16} weight="bold" className="mr-1.5" />
              Free view
            </Button>
          </ControlTooltip>
          <ControlTooltip content="Aim follow, chase, and free view at the chassis or a hub. Heading stays on chassis yaw, so steering does not swing the camera.">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Focus</span>
              <SegmentedControl
                compact
                options={[
                  { value: 'chassis', label: 'Chassis', tooltip: 'Frame the whole car.' },
                  { value: 'FL', label: 'FL', tooltip: 'Front left hub.' },
                  { value: 'FR', label: 'FR', tooltip: 'Front right hub.' },
                  { value: 'RL', label: 'RL', tooltip: 'Rear left hub.' },
                  { value: 'RR', label: 'RR', tooltip: 'Rear right hub.' },
                ]}
                value={cameraParams.wheelFocus}
                onChange={(wheelFocus) => chaseCameraConfig.set({ wheelFocus })}
              />
            </div>
          </ControlTooltip>
          <ControlTooltip content="Reset the camera to the default pose for this view mode.">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => simRef.current?.resetCamera()}
              aria-label="Reset camera"
            >
              <ArrowCounterClockwise size={16} weight="bold" />
            </Button>
          </ControlTooltip>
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
            <ControlTooltip content="Write the current camera pose now. Restored on the next load.">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => simRef.current?.saveCameraNow()}
                aria-label="Save current camera now"
              >
                <FloppyDisk size={16} weight="bold" />
              </Button>
            </ControlTooltip>
          )}
        </div>
        </div>
        <div className="px-4 py-2">
          <SegmentedControl
            compact
            options={RIG_OPTIONS}
            value={rigKind}
            onChange={onRigKindChange}
          />
        </div>
      </header>
      <main className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="grid min-h-0 h-full grid-rows-[minmax(0,1fr)_auto] overflow-hidden">
          <div className="relative min-h-0 overflow-hidden">
            <SimulationViewport
              key={`${rigKind}-${geometryLayoutRevision}`}
              rigKind={rigKind}
              debugFlags={debugFlags}
              cameraLinkToBody={cameraLink}
              persistCamera={persistCamera}
              onTelemetry={onTelemetry}
              onReady={onReady}
            />
            <DrivingHud data={telemetry} />
          </div>
          <VehicleControls
            rigKind={rigKind}
            roadHeights={roadHeights}
            roadLabels={roadLabels}
            onRoadHeightChange={onRoadHeightChange}
            onReset={() => {
              stopRollingRoad();
              simRef.current?.resetBench();
            }}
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