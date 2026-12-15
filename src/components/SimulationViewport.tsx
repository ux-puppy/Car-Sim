import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { SimScene } from '../rendering/Scene';
import { SimCamera } from '../rendering/Camera';
import { PhysicsWorld, initRapier } from '../physics/PhysicsWorld';
import { createSuspensionRig } from '../physics/createSuspensionRig';
import type { RigKind } from '../physics/SuspensionRig';
import type { SuspensionRig } from '../physics/SuspensionRig';
import { BenchStepper } from '../physics/BenchStepper';
import { TelemetryBuffer, type TelemetrySnapshot } from '../telemetry/Telemetry';
import { vehicleConfig } from '../physics/VehicleConfig';
import { SuspensionRenderer } from '../rendering/SuspensionRenderer';
import { loadTyrePrototype } from '../rendering/tyreVisual';
import { ChassisRenderer } from '../rendering/ChassisRenderer';
import { RoadRenderer } from '../rendering/RoadRenderer';
import { roadConfig } from '../physics/road/RoadConfig';
import { ProceduralTerrainPlaneRuntime } from '../physics/terrain/ProceduralTerrainPlane';
import { terrainPlaneConfig } from '../physics/terrain/TerrainPlaneConfig';
import {
  SuspensionDebugRenderer,
  type SuspensionDebugFlags,
} from '../rendering/SuspensionDebugRenderer';
import * as THREE from 'three';
import {
  loadSavedCameraState,
  peekSessionCamera,
  rememberSessionCamera,
  saveCameraState,
} from '../rendering/CameraStorage';
import { inputController } from '../input/globalInput';
import {
  getGeometryLayoutRevision,
  subscribeGeometryLayoutRevision,
} from '../physics/geometryLayoutRevision';
import { simulationSettings } from '../simulation/SimulationSettings';
import { chaseCameraConfig, type ChaseCameraParams } from '../rendering/CameraConfig';
import {
  readInspectorSettings,
  scheduleInspectorPersist,
  type PersistedCameraMode,
} from '../lib/inspectorSettings';

export interface CameraSettings {
  linkPivotToBody: boolean;
  mode: 'follow' | 'orbit' | 'chase';
}

export interface SimulationApi {
  resetBench: () => void;
  setRoadHeight: (index: number, h: number) => void;
  getRoadHeights: () => number[];
  getRigKind: () => RigKind;
  setCameraMode: (mode: 'follow' | 'orbit' | 'chase') => void;
  resetCamera: () => void;
  setLinkPivotToBody: (linked: boolean) => void;
  saveCameraNow: () => void;
  getCameraSettings: () => CameraSettings;
}

interface Props {
  rigKind: RigKind;
  debugFlags: SuspensionDebugFlags;
  cameraLinkToBody: boolean;
  persistCamera: boolean;
  onTelemetry: (snap: TelemetrySnapshot) => void;
  onReady: (api: SimulationApi) => void;
}

function hubForFocus(
  rig: SuspensionRig,
  focus: ChaseCameraParams['wheelFocus'],
): THREE.Vector3 | null {
  if (focus === 'chassis') return null;
  const want =
    focus === 'FL'
      ? 'front left'
      : focus === 'FR'
        ? 'front right'
        : focus === 'RL'
          ? 'rear left'
          : 'rear right';
  const index = rig.cornerLabels.findIndex((label) => {
    const text = label.toLowerCase();
    return text === focus.toLowerCase() || text.includes(want);
  });
  const corner = index >= 0 ? rig.corners[index] : undefined;
  if (!corner) return null;
  const t = corner.hub.translation();
  if (!Number.isFinite(t.x) || !Number.isFinite(t.y) || !Number.isFinite(t.z)) {
    return null;
  }
  return new THREE.Vector3(t.x, t.y, t.z);
}

export function SimulationViewport({
  rigKind,
  debugFlags,
  cameraLinkToBody,
  persistCamera,
  onTelemetry,
  onReady,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const debugFlagsRef = useRef(debugFlags);
  debugFlagsRef.current = debugFlags;
  const onTelemetryRef = useRef(onTelemetry);
  onTelemetryRef.current = onTelemetry;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const benchRef = useRef<SuspensionRig | null>(null);
  const rigKindRef = useRef(rigKind);
  rigKindRef.current = rigKind;
  const cameraLinkRef = useRef(cameraLinkToBody);
  const persistCameraRef = useRef(persistCamera);
  cameraLinkRef.current = cameraLinkToBody;
  persistCameraRef.current = persistCamera;

  const cameraCtrlRef = useRef<{
    setLinkPivotToBody: (linked: boolean) => void;
    persistIfEnabled: () => void;
    saveNow: () => void;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const geometryLayoutRevision = useSyncExternalStore(
    subscribeGeometryLayoutRevision,
    getGeometryLayoutRevision,
  );

  useEffect(() => {
    cameraCtrlRef.current?.setLinkPivotToBody(cameraLinkToBody);
  }, [cameraLinkToBody]);

  useEffect(() => {
    const ctrl = cameraCtrlRef.current;
    if (persistCamera && ctrl) {
      ctrl.persistIfEnabled();
    }
  }, [persistCamera]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const initKind = rigKind;
    let raf = 0;
    let disposed = false;
    let liveCamera: SimCamera | null = null;
    let cameraReady = false;
    setLoading(true);
    setError(null);

    const run = async () => {
      try {
        await initRapier();
        const tyrePrototype = await loadTyrePrototype();
        if (disposed) return;

        const simScene = new SimScene(canvas);
        simScene.applySettings(simulationSettings.params);
        const camera = new SimCamera();
        liveCamera = camera;
        camera.mode = 'orbit';

        const physicsWorld = new PhysicsWorld();
        const isFreeRoamInit = initKind === 'freeRoam';
        if (!isFreeRoamInit) {
          physicsWorld.buildBenchGround();
        }

        const bench = createSuspensionRig(initKind, physicsWorld, vehicleConfig);
        if (disposed) return;
        if (bench.kind !== initKind) {
          throw new Error(
            `Rig factory returned "${bench.kind}" for "${initKind}"`,
          );
        }
        benchRef.current = bench;
        const cornerCount = bench.corners.length;
        const isFreeRoam = bench.kind === 'freeRoam';
        const isFull = bench.kind === 'fullVehicle' || isFreeRoam;
        const isRear = bench.kind === 'rearAxle';
        if (isFull && (!bench.frontChassis || !bench.rearChassis)) {
          throw new Error('Full vehicle bench is missing chassis or suspension');
        }
        if (isFull && bench.corners.length < 4) {
          throw new Error('Full vehicle bench needs FL/FR/RL/RR corners');
        }
        const telemetry = new TelemetryBuffer();
        const stepper = new BenchStepper(bench, telemetry, physicsWorld);

        const chassisRenderer = isFull
          ? new ChassisRenderer(vehicleConfig)
          : null;
        const suspensionRenderer =
          !isRear && !isFull && cornerCount > 0
            ? new SuspensionRenderer(vehicleConfig, cornerCount, {
                tyrePrototype,
              })
            : null;
        const frontSuspensionRenderer = isFull
          ? new SuspensionRenderer(vehicleConfig, 2, {
              drawStub: false,
              tyrePrototype,
            })
          : null;
        const rearSuspensionRenderer =
          isRear || isFull
            ? new SuspensionRenderer(vehicleConfig, 2, {
                drawStub: isRear,
                tyrePrototype,
              })
            : null;

        if (chassisRenderer) simScene.scene.add(chassisRenderer.root);
        if (suspensionRenderer) simScene.scene.add(suspensionRenderer.root);
        if (frontSuspensionRenderer) {
          simScene.scene.add(frontSuspensionRenderer.root);
        }
        if (rearSuspensionRenderer) {
          simScene.scene.add(rearSuspensionRenderer.root);
        }

        const suspensionDebug =
          !isRear && !isFull && cornerCount > 0
            ? new SuspensionDebugRenderer(cornerCount)
            : isFull
              ? new SuspensionDebugRenderer(2)
              : null;
        if (suspensionDebug) simScene.scene.add(suspensionDebug.root);

        const roadRenderers = bench.roads.map((road) => new RoadRenderer(road));
        const roadsGroup = new THREE.Group();
        for (const rr of roadRenderers) {
          roadsGroup.add(rr.root);
        }
        simScene.scene.add(roadsGroup);

        let terrainRuntime: ProceduralTerrainPlaneRuntime | null = null;
        if (isFreeRoam) {
          terrainRuntime = new ProceduralTerrainPlaneRuntime(physicsWorld.world);
          simScene.scene.add(terrainRuntime.root);
          terrainRuntime.sync(
            roadConfig.params,
            roadConfig.geometryVersion,
            terrainPlaneConfig.params,
            terrainPlaneConfig.version,
            true,
          );
        } else {
          const grid = new THREE.GridHelper(12, 24, 0x5a6570, 0x3a4550);
          simScene.scene.add(grid);

          const ground = new THREE.Mesh(
            new THREE.PlaneGeometry(30, 30),
            new THREE.MeshStandardMaterial({
              color: 0x4a5560,
              roughness: 0.92,
            }),
          );
          ground.rotation.x = -Math.PI / 2;
          ground.position.y = 0;
          ground.receiveShadow = true;
          simScene.scene.add(ground);
        }

        const sceneViews = {
          isFull,
          isRear,
          cornerCount,
          chassisRenderer,
          suspensionRenderer,
          frontSuspensionRenderer,
          rearSuspensionRenderer,
          suspensionDebug,
          roadRenderers,
          terrainRuntime,
          simScene,
          camera,
          bench,
          stepper,
          telemetry,
        };

        const stubPos = bench.chassisStub.translation();
        camera.reset(new THREE.Vector3(stubPos.x, stubPos.y, stubPos.z));
        camera.linkPivotToBody = cameraLinkRef.current;
        const sessionView = peekSessionCamera(initKind);
        if (sessionView) {
          camera.applyState(sessionView);
        } else if (persistCameraRef.current) {
          const saved = loadSavedCameraState();
          if (saved) {
            camera.applyState(saved);
          }
        }
        const savedMode = readInspectorSettings()?.cameraMode;
        if (!sessionView && savedMode) {
          camera.mode = savedMode;
          if (camera.mode === 'follow' && !camera.linkPivotToBody) camera.mode = 'orbit';
          if (camera.mode === 'chase') camera.armChase();
        }
        camera.snapToTarget();
        cameraReady = true;

        const chassisFollow = () => {
          const t = bench.chassisStub.translation();
          return new THREE.Vector3(t.x, t.y, t.z);
        };

        const persistMode = (mode: PersistedCameraMode) => {
          scheduleInspectorPersist({ cameraMode: mode });
        };

        const persistIfEnabled = () => {
          if (persistCameraRef.current) {
            saveCameraState(camera.captureState());
          }
          persistMode(camera.mode);
        };

        const setLinkPivotToBody = (linked: boolean) => {
          camera.setLinkPivotToBody(linked, chassisFollow());
          persistIfEnabled();
        };

        cameraCtrlRef.current = {
          setLinkPivotToBody,
          persistIfEnabled,
          saveNow: () => saveCameraState(camera.captureState()),
        };

        let lastTelem = 0;
        let lastPhysicsSteps = 0;
        let lastPhysicsAlpha = 0;
        let fpsFrameCount = 0;
        let fpsElapsed = 0;
        let lastFpsSampleAt = performance.now();

        const applySimulationRenderSettings = () => {
          simScene.applySettings(simulationSettings.params);
          resize();
        };
        const unsubSimulationSettings = simulationSettings.subscribe(() => {
          if (!disposed) applySimulationRenderSettings();
        });
        type PointerDragMode = 'orbit' | 'pan' | 'zoom' | null;
        const pointer = {
          mode: null as PointerDragMode,
          lastX: 0,
          lastY: 0,
          pointerId: -1,
        };

        const api: SimulationApi = {
          resetBench: () => bench.reset(),
          setRoadHeight: (index, h) => bench.setRoadHeight(index, h),
          getRoadHeights: () => bench.getRoadHeights(),
          getRigKind: () => bench.kind,
          setCameraMode: (mode) => {
            camera.mode = mode;
            if (mode === 'follow' && !camera.linkPivotToBody) {
              camera.mode = 'orbit';
            }
            if (camera.mode === 'chase') camera.armChase();
            persistIfEnabled();
          },
          resetCamera: () => {
            const t = bench.chassisStub.translation();
            camera.reset(new THREE.Vector3(t.x, t.y, t.z));
            persistIfEnabled();
          },
          setLinkPivotToBody,
          saveCameraNow: () => saveCameraState(camera.captureState()),
          getCameraSettings: () => ({
            linkPivotToBody: camera.linkPivotToBody,
            mode: camera.mode,
          }),
        };
        if (disposed) return;
        onReadyRef.current(api);

        const resize = () => {
          const w = Math.floor(container.clientWidth);
          const h = Math.floor(container.clientHeight);
          if (w < 2 || h < 2) return;
          simScene.resize(w, h);
          camera.resize(w / h);
        };
        resize();
        requestAnimationFrame(resize);
        const ro = new ResizeObserver(() => resize());
        ro.observe(container);

        const endPointerDrag = (e: PointerEvent) => {
          if (pointer.mode !== null && pointer.pointerId === e.pointerId) {
            pointer.mode = null;
            pointer.pointerId = -1;
            canvas.style.cursor = 'grab';
            persistIfEnabled();
            try {
              canvas.releasePointerCapture(e.pointerId);
            } catch {
              /* already released */
            }
          }
        };

        const beginBlenderNav = (e: PointerEvent, mode: PointerDragMode) => {
          if (camera.mode !== 'chase') camera.mode = 'orbit';
          pointer.mode = mode;
          pointer.lastX = e.clientX;
          pointer.lastY = e.clientY;
          pointer.pointerId = e.pointerId;
          canvas.setPointerCapture(e.pointerId);
        };

        const onWheel = (e: WheelEvent) => {
          e.preventDefault();
          if (camera.mode === 'chase') {
            camera.adjustChaseDistance(e.deltaY);
            persistIfEnabled();
            return;
          }
          camera.mode = 'orbit';
          const rect = canvas.getBoundingClientRect();
          const w = Math.max(1, rect.width);
          const h = Math.max(1, rect.height);
          const ndcX = ((e.clientX - rect.left) / w) * 2 - 1;
          const ndcY = -((e.clientY - rect.top) / h) * 2 + 1;
          camera.zoomWheel(e.deltaY, ndcX, ndcY);
          persistIfEnabled();
        };
        const onPointerDown = (e: PointerEvent) => {
          // Blender: MMB orbit, Shift+MMB pan, Ctrl+MMB zoom.
          // Alt+LMB emulates MMB when a middle button is awkward (trackpads).
          const altEmulate = e.altKey && e.button === 0;
          const middle = e.button === 1;
          if (!middle && !altEmulate) return;

          e.preventDefault();
          if (camera.mode !== 'chase') persistMode('orbit');
          if (e.shiftKey) beginBlenderNav(e, 'pan');
          else if (e.ctrlKey) beginBlenderNav(e, 'zoom');
          else beginBlenderNav(e, 'orbit');
        };
        const onPointerMove = (e: PointerEvent) => {
          if (pointer.mode === null || pointer.pointerId !== e.pointerId) {
            return;
          }
          const dx = e.clientX - pointer.lastX;
          const dy = e.clientY - pointer.lastY;
          pointer.lastX = e.clientX;
          pointer.lastY = e.clientY;
          canvas.style.cursor = pointer.mode === 'orbit' ? 'grabbing' : 'move';
          if (camera.mode === 'chase') {
            if (pointer.mode === 'orbit') camera.addChaseOrbit(dx, dy);
            else if (pointer.mode === 'pan') camera.addChasePan(dx, dy);
            else if (pointer.mode === 'zoom') camera.adjustChaseDistance(dy * 2);
            return;
          }
          if (pointer.mode === 'orbit') {
            camera.setOrbitFromPointer(dx, dy);
          } else if (pointer.mode === 'pan') {
            camera.pan(dx, dy);
          } else if (pointer.mode === 'zoom') {
            camera.zoomFromDrag(dy);
          }
        };

        canvas.tabIndex = 0;
        const focusCanvas = (e: PointerEvent) => {
          if (e.button === 0) canvas.focus({ preventScroll: true });
        };
        canvas.addEventListener('pointerdown', focusCanvas);
        canvas.addEventListener('wheel', onWheel, { passive: false });
        canvas.addEventListener('pointerdown', onPointerDown);
        canvas.addEventListener('pointerup', endPointerDrag);
        canvas.addEventListener('pointercancel', endPointerDrag);
        canvas.addEventListener('lostpointercapture', endPointerDrag);
        canvas.addEventListener('pointermove', onPointerMove);
        canvas.addEventListener('contextmenu', (e) => e.preventDefault());
        canvas.style.cursor = 'grab';

        let prev = performance.now();
        let lastPresented = 0;
        let lastWheelFocus: ChaseCameraParams['wheelFocus'] =
          chaseCameraConfig.params.wheelFocus;

        const frame = (now: number) => {
          if (disposed) return;
          const cap = simulationSettings.params.fpsCap;
          if (cap > 0 && now - lastPresented < 1000 / cap - 0.5) {
            raf = requestAnimationFrame(frame);
            return;
          }
          lastPresented = now;
          const dt = (now - prev) / 1000;
          prev = now;

          try {
            const {
              bench: rig,
              stepper: step,
              terrainRuntime: terrain,
              camera: cam,
              simScene: scene,
              telemetry: telBuf,
              isFull: fullRig,
              isRear: rearRig,
              cornerCount: cornersN,
              chassisRenderer: chassisR,
              suspensionRenderer: cornerR,
              frontSuspensionRenderer: frontR,
              rearSuspensionRenderer: rearR,
              suspensionDebug: debugR,
              roadRenderers: roadsR,
            } = sceneViews;

            const simParams = simulationSettings.params;

            if (!simParams.paused) {
              const input = inputController.poll();
              rig.setDriverInput(input);
              if (input.reset) {
                rig.reset();
              }
              const stepResult = step.update(dt);
              lastPhysicsSteps = stepResult.steps;
              lastPhysicsAlpha = stepResult.alpha;
            }

            if (terrain) {
              terrain.sync(
                roadConfig.params,
                roadConfig.geometryVersion,
                terrainPlaneConfig.params,
                terrainPlaneConfig.version,
              );
            }

            const stubT = rig.chassisStub.translation();
            const stubR = rig.chassisStub.rotation();
            const chassisPos = new THREE.Vector3(stubT.x, stubT.y, stubT.z);
            if (
              !Number.isFinite(chassisPos.x) ||
              !Number.isFinite(chassisPos.y) ||
              !Number.isFinite(chassisPos.z)
            ) {
              rig.reset();
              chassisPos.set(0, rig.startY, 0);
            }
            const followQ = new THREE.Quaternion(
              stubR.x,
              stubR.y,
              stubR.z,
              stubR.w,
            );
            const wheelFocus = chaseCameraConfig.params.wheelFocus;
            if (wheelFocus !== lastWheelFocus) {
              cam.snapToTarget();
              lastWheelFocus = wheelFocus;
            }
            const focused = hubForFocus(rig, wheelFocus);
            const follow = focused ?? chassisPos;

            const followVel = rig.chassisStub.linvel();
            cam.update(
              follow,
              followQ,
              dt,
              Math.hypot(followVel.x, followVel.z),
              focused !== null,
            );
            if (fullRig && rig.frontChassis && rig.rearChassis) {
              chassisR?.update(rig.frontChassis, rig.rearChassis);
              frontR?.update(
                rig.frontChassis,
                rig.corners.slice(0, 2),
                rig.steeringRack?.body ?? null,
              );
              rearR?.update(
                rig.rearChassis,
                rig.corners.slice(2, 4),
                null,
              );
            } else if (rearRig && rearR && cornersN > 0) {
              rearR.update(rig.chassisStub, [...rig.corners], null);
            } else if (cornerR && cornersN > 0) {
              cornerR.update(
                rig.chassisStub,
                [...rig.corners],
                rig.steeringRack?.body ?? null,
              );
            }
            for (const rr of roadsR) {
              rr.update();
            }
            const showTyreSim = debugFlagsRef.current.tyreSimMesh;
            frontR?.setTyreSimView(showTyreSim);
            rearR?.setTyreSimView(showTyreSim);
            cornerR?.setTyreSimView(showTyreSim);
            if (fullRig && rig.frontChassis && debugR) {
              debugR.update(
                rig.frontChassis,
                rig.corners.slice(0, 2),
                debugFlagsRef.current,
              );
            } else {
              debugR?.update(
                rig.chassisStub,
                [...rig.corners],
                debugFlagsRef.current,
              );
            }

            scene.updateShadows(follow);
            scene.render(cam.perspective);

            fpsFrameCount++;
            fpsElapsed += dt;
            if (now - lastFpsSampleAt >= 500) {
              const fps =
                fpsElapsed > 1e-6 ? fpsFrameCount / fpsElapsed : 0;
              simulationSettings.setRuntimeStats({
                fps,
                physicsStepsLastFrame: lastPhysicsSteps,
                physicsCatchUpAlpha: lastPhysicsAlpha,
              });
              fpsFrameCount = 0;
              fpsElapsed = 0;
              lastFpsSampleAt = now;
            }

            if (now - lastTelem > simParams.telemetryIntervalMs) {
              lastTelem = now;
              onTelemetryRef.current(telBuf.copyToSnapshot());
            }
          } catch (err) {
            console.error('Simulation frame error:', err);
          }

          raf = requestAnimationFrame(frame);
        };

        setLoading(false);
        raf = requestAnimationFrame(frame);

        for (let i = 0; i < 120; i++) {
          stepper.update(1 / 120);
        }

        return () => {
          disposed = true;
          unsubSimulationSettings();
          cancelAnimationFrame(raf);
          ro.disconnect();
          canvas.removeEventListener('pointerdown', focusCanvas);
          canvas.removeEventListener('wheel', onWheel);
          canvas.removeEventListener('pointerdown', onPointerDown);
          canvas.removeEventListener('pointerup', endPointerDrag);
          canvas.removeEventListener('pointercancel', endPointerDrag);
          canvas.removeEventListener('lostpointercapture', endPointerDrag);
          canvas.removeEventListener('pointermove', onPointerMove);
          terrainRuntime?.dispose();
          benchRef.current = null;
          cameraCtrlRef.current = null;
        };
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        setLoading(false);
      }
    };

    const cleanupPromise = run();

    return () => {
      disposed = true;
      if (liveCamera && cameraReady) {
        rememberSessionCamera(initKind, liveCamera.captureState());
        if (persistCameraRef.current) saveCameraState(liveCamera.captureState());
        scheduleInspectorPersist({ cameraMode: liveCamera.mode });
      }
      cancelAnimationFrame(raf);
      cleanupPromise.then((cleanup) => cleanup?.());
    };
  }, [rigKind, geometryLayoutRevision]);

  return (
    <div
      ref={containerRef}
      className="relative h-full min-h-[240px] min-w-0 overflow-hidden bg-[#8eb4c8]"
    >
      <canvas
        ref={canvasRef}
        tabIndex={0}
        className="absolute inset-0 block h-full w-full touch-none outline-none"
      />
      {loading && (
        <div className="absolute inset-0 grid place-items-center bg-black/45 text-sm">
          Loading multibody suspension…
        </div>
      )}
      {error && (
        <div className="absolute inset-0 grid place-items-center bg-black/45 text-sm text-ce-negative">
          {error}
        </div>
      )}
    </div>
  );
}