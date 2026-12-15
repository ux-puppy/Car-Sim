import { ConfigSlider } from './ConfigSlider';
import { SegmentedControl } from './ui/segmented-control';
import { SwitchRow } from './ui/switch-row';
import {
  SIMULATION_SETTINGS_DEFAULTS,
  simulationSettings,
  useSimulationRuntimeStats,
  useSimulationSettings,
  type QualityPreset,
  type ShadowMapFilter,
  type SimulationSettingsParams,
  type SuspensionPhysicsMode,
} from '../simulation/SimulationSettings';
import {
  CHASE_CAMERA_DEFAULTS,
  chaseCameraConfig,
  useChaseCameraParams,
} from '../rendering/CameraConfig';

const PRESET_OPTIONS: {
  value: QualityPreset;
  label: string;
  tooltip: string;
}[] = [
  { value: 'low', label: 'Low', tooltip: 'Lower resolution, no extras — easiest on the GPU.' },
  { value: 'balanced', label: 'Balanced', tooltip: 'Default mix of physics rate, resolution, and shadows.' },
  { value: 'high', label: 'High', tooltip: 'Higher physics rate and sharper shadows.' },
  { value: 'ultra', label: 'Ultra', tooltip: 'Max physics rate, pixel ratio, and shadow map.' },
  {
    value: 'custom',
    label: 'Custom',
    tooltip: 'The mix you set below. Choosing another preset replaces it.',
  },
];

const SIM_SPEED_OPTIONS = [
  { value: '1', label: '1×', tooltip: 'Realtime. Each solver step matches the physics rate.' },
  { value: '0.5', label: '1/2', tooltip: 'Half speed. Steps get shorter so the solver still runs at the selected physics rate.' },
  { value: '0.25', label: '1/4', tooltip: 'Quarter speed. Same real-time step rate; each step covers less simulated time.' },
  { value: '0.125', label: '1/8', tooltip: 'Eighth speed. Same real-time step rate; each step covers less simulated time.' },
  { value: '0.1', label: '1/10', tooltip: 'Tenth speed. Same real-time step rate; each step covers less simulated time.' },
] as const;

const PHYSICS_HZ_OPTIONS = [
  { value: '60', label: '60', tooltip: '60 physics steps per second. Lightest on CPU.' },
  { value: '90', label: '90', tooltip: '90 physics steps per second.' },
  { value: '120', label: '120', tooltip: '120 physics steps per second. Smoother contacts.' },
  { value: '240', label: '240', tooltip: '240 physics steps per second.' },
  { value: '360', label: '360', tooltip: '360 physics steps per second. Finer contacts, more CPU.' },
  { value: '480', label: '480', tooltip: '480 physics steps per second.' },
  { value: '720', label: '720', tooltip: '720 physics steps per second. Very small steps; raise Max steps per frame if the sim lags after hitches.' },
  { value: '1000', label: '1k', tooltip: '1000 physics steps per second. Heaviest CPU. Raise Max steps per frame so a 60 fps display can keep up (~17 steps/frame).' },
] as const;

const FPS_CAP_OPTIONS = [
  { value: '0', label: 'Unlimited', tooltip: 'Draw every display frame. Physics rate is unchanged.' },
  { value: '30', label: '30', tooltip: 'Skip draws until 30 fps. Physics still steps in real time inside each frame.' },
  { value: '60', label: '60', tooltip: 'Cap drawing at 60 fps. Physics still steps in real time inside each frame.' },
  { value: '120', label: '120', tooltip: 'Cap drawing at 120 fps. Physics still steps in real time inside each frame.' },
  { value: '144', label: '144', tooltip: 'Cap drawing at 144 fps. Physics still steps in real time inside each frame.' },
] as const;

const SUSPENSION_PHYSICS_OPTIONS: {
  value: SuspensionPhysicsMode;
  label: string;
  tooltip: string;
}[] = [
  {
    value: 'multibody',
    label: 'Multibody',
    tooltip: 'Full wishbone linkage as rigid bodies and joints. Rebuilds the rig.',
  },
  {
    value: 'simple',
    label: 'Simple',
    tooltip: 'Prismatic strut and a steer joint; wishbones are visual only. Rebuilds the rig.',
  },
];

const SHADOW_SIZE_OPTIONS = [
  { value: '512', label: '512', tooltip: 'Small shadow map. Softest cost, blockiest edges.' },
  { value: '1024', label: '1K', tooltip: 'Medium shadow map.' },
  { value: '2048', label: '2K', tooltip: 'Large shadow map.' },
  { value: '4096', label: '4K', tooltip: 'Very sharp. Best with Follow chassis and a tight frustum.' },
] as const;

const SHADOW_FILTER_OPTIONS: {
  value: ShadowMapFilter;
  label: string;
  tooltip: string;
}[] = [
  {
    value: 'basic',
    label: 'Hard',
    tooltip: 'Nearest-texel shadows. Cheapest, jagged edges.',
  },
  {
    value: 'pcf',
    label: 'PCF',
    tooltip: 'Percentage-closer filter. Soft-ish edges, modest cost.',
  },
  {
    value: 'pcfsoft',
    label: 'Soft',
    tooltip: 'Softer PCF. Default. Radius still applies.',
  },
  {
    value: 'vsm',
    label: 'VSM',
    tooltip: 'Variance shadow maps. Softest, uses blur samples, can leak light.',
  },
];

export function PerformancePanel() {
  const params = useSimulationSettings();
  const stats = useSimulationRuntimeStats();
  const chase = useChaseCameraParams();
  const defaults = SIMULATION_SETTINGS_DEFAULTS;
  const chaseDefaults = CHASE_CAMERA_DEFAULTS;

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-border bg-panel p-4">
        <div className="mb-3 border-b border-border pb-3">
          <h3 className="text-sm font-semibold text-foreground">Live stats</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Smoothed display refresh rate and last physics sub-steps.
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
          <dt className="text-muted-foreground">Frame rate</dt>
          <dd className="font-mono text-foreground">
            {stats.fps > 0 ? `${stats.fps.toFixed(0)} fps` : '—'}
          </dd>
          <dt className="text-muted-foreground">Physics steps</dt>
          <dd className="font-mono text-foreground">
            {stats.physicsStepsLastFrame}
          </dd>
          <dt className="text-muted-foreground">Interp. α</dt>
          <dd className="font-mono text-foreground">
            {stats.physicsCatchUpAlpha.toFixed(2)}
          </dd>
        </dl>
      </section>

      <section className="rounded-lg border border-border bg-panel p-4">
        <div className="mb-3 border-b border-border pb-3">
          <h3 className="text-sm font-semibold text-foreground">Quality preset</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            One-click trade-offs. Tweaking any knob switches to Custom.
          </p>
        </div>
        <SegmentedControl
          options={PRESET_OPTIONS}
          value={params.preset}
          onChange={(preset) => {
            if (preset === 'custom') return;
            simulationSettings.applyPreset(preset);
          }}
          fullWidth
          compact
        />
      </section>

      <section className="rounded-lg border border-border bg-panel p-4">
        <div className="mb-3 border-b border-border pb-3">
          <h3 className="text-sm font-semibold text-foreground">Physics</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Fixed-step solver rate and spike clamping when the tab stalls.
          </p>
        </div>
        <div className="space-y-3">
          <SwitchRow
            label="Pause simulation"
            tooltip="Freeze physics and input; rendering and camera still work."
            checked={params.paused}
            onCheckedChange={(paused) => simulationSettings.set({ paused })}
          />
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Simulation speed</p>
            <SegmentedControl
              options={[...SIM_SPEED_OPTIONS]}
              value={String(params.timeScale)}
              onChange={(speed) =>
                simulationSettings.set({
                  timeScale: Number(speed) as SimulationSettingsParams['timeScale'],
                })
              }
              fullWidth
              compact
            />
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Suspension physics</p>
            <p className="text-[11px] leading-snug text-muted-foreground">
              Simple: prismatic strut and a steer joint; wishbone links are visual only.
              Rebuilds the rig when changed.
            </p>
            <SegmentedControl
              options={SUSPENSION_PHYSICS_OPTIONS}
              value={params.suspensionPhysics}
              onChange={(suspensionPhysics) =>
                simulationSettings.set({ suspensionPhysics })
              }
              fullWidth
              compact
            />
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Display FPS cap</p>
            <SegmentedControl
              options={[...FPS_CAP_OPTIONS]}
              value={String(params.fpsCap)}
              onChange={(cap) =>
                simulationSettings.set({
                  fpsCap: Number(cap) as SimulationSettingsParams['fpsCap'],
                })
              }
              fullWidth
              compact
            />
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Physics rate</p>
            <SegmentedControl
              options={[...PHYSICS_HZ_OPTIONS]}
              value={String(params.physicsHz)}
              onChange={(hz) =>
                simulationSettings.set({
                  physicsHz: Number(hz) as SimulationSettingsParams['physicsHz'],
                })
              }
              fullWidth
              compact
            />
          </div>
          <ConfigSlider
            label="Max steps per frame"
            tooltip="Caps how many physics steps run in one display frame after a hitch, so the sim does not freeze catching up."
            value={params.maxPhysicsStepsPerFrame}
            unit="—"
            min={1}
            max={64}
            step={1}
            onChange={(maxPhysicsStepsPerFrame) =>
              simulationSettings.set({ maxPhysicsStepsPerFrame })
            }
            onReset={() =>
              simulationSettings.set({
                maxPhysicsStepsPerFrame: defaults.maxPhysicsStepsPerFrame,
              })
            }
          />
          <ConfigSlider
            label="Max frame delta"
            tooltip="Longest simulated time per display frame. Clamps spikes when the tab stalls."
            value={params.maxFrameDeltaSec * 1000}
            unit="ms"
            min={16}
            max={50}
            step={1}
            onChange={(ms) =>
              simulationSettings.set({ maxFrameDeltaSec: ms / 1000 })
            }
            onReset={() =>
              simulationSettings.set({
                maxFrameDeltaSec: defaults.maxFrameDeltaSec,
              })
            }
          />
        </div>
      </section>

      <section className="rounded-lg border border-border bg-panel p-4">
        <div className="mb-3 border-b border-border pb-3">
          <h3 className="text-sm font-semibold text-foreground">Graphics</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Resolution scale, shadows, and atmosphere.
          </p>
        </div>
        <div className="space-y-3">
          <ConfigSlider
            label="Pixel ratio cap"
            tooltip="Upper bound on device pixel ratio. 1 is 1:1 pixels; 2 is sharper on retina screens."
            value={params.pixelRatioCap}
            unit="×"
            min={0.5}
            max={2}
            step={0.25}
            onChange={(pixelRatioCap) => simulationSettings.set({ pixelRatioCap })}
            onReset={() =>
              simulationSettings.set({ pixelRatioCap: defaults.pixelRatioCap })
            }
          />
          <SwitchRow
            label="Directional shadows"
            tooltip="Cast sun shadows from the car and ground. Off saves GPU time."
            checked={params.shadowsEnabled}
            onCheckedChange={(shadowsEnabled) =>
              simulationSettings.set({ shadowsEnabled })
            }
          />
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Shadow map</p>
            <SegmentedControl
              options={[...SHADOW_SIZE_OPTIONS]}
              value={String(params.shadowMapSize)}
              onChange={(size) =>
                simulationSettings.set({
                  shadowMapSize: Number(
                    size,
                  ) as SimulationSettingsParams['shadowMapSize'],
                })
              }
              fullWidth
              compact
            />
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Shadow filter</p>
            <SegmentedControl
              options={SHADOW_FILTER_OPTIONS}
              value={params.shadowFilter}
              onChange={(shadowFilter) => simulationSettings.set({ shadowFilter })}
              fullWidth
              compact
            />
          </div>
          <SwitchRow
            label="Follow chassis"
            tooltip="Keep the sun’s shadow volume centred on the car so a smaller map stays sharp while driving."
            checked={params.shadowFollow}
            onCheckedChange={(shadowFollow) =>
              simulationSettings.set({ shadowFollow })
            }
          />
          <ConfigSlider
            label="Shadow frustum"
            tooltip="Half-size of the sun’s shadow box, in metres. Smaller is sharper; too small and shadows clip."
            value={params.shadowFrustumM}
            unit="m"
            min={8}
            max={80}
            step={1}
            onChange={(shadowFrustumM) => simulationSettings.set({ shadowFrustumM })}
            onReset={() =>
              simulationSettings.set({ shadowFrustumM: defaults.shadowFrustumM })
            }
          />
          <ConfigSlider
            label="Shadow bias"
            tooltip="Depth offset. More negative fights shadow acne on the tyres; too far and shadows detach (peter-panning)."
            value={params.shadowBias}
            unit="—"
            min={-0.01}
            max={0.01}
            step={0.0001}
            formatValue={(v) => v.toFixed(4)}
            onChange={(shadowBias) => simulationSettings.set({ shadowBias })}
            onReset={() =>
              simulationSettings.set({ shadowBias: defaults.shadowBias })
            }
          />
          <ConfigSlider
            label="Normal bias"
            tooltip="Extra offset along the surface normal. Helps acne on curved tyres without pulling the whole shadow."
            value={params.shadowNormalBias}
            unit="m"
            min={0}
            max={0.2}
            step={0.005}
            onChange={(shadowNormalBias) =>
              simulationSettings.set({ shadowNormalBias })
            }
            onReset={() =>
              simulationSettings.set({
                shadowNormalBias: defaults.shadowNormalBias,
              })
            }
          />
          <ConfigSlider
            label="Shadow radius"
            tooltip="PCF / VSM blur in shadow-map texels. Higher is softer, less precise contact."
            value={params.shadowRadius}
            unit="—"
            min={0}
            max={8}
            step={0.1}
            onChange={(shadowRadius) => simulationSettings.set({ shadowRadius })}
            onReset={() =>
              simulationSettings.set({ shadowRadius: defaults.shadowRadius })
            }
          />
          <ConfigSlider
            label="Blur samples"
            tooltip="How many taps VSM uses when blurring. Ignored by Hard. Higher is softer and slower."
            value={params.shadowBlurSamples}
            unit="—"
            min={4}
            max={32}
            step={1}
            onChange={(shadowBlurSamples) =>
              simulationSettings.set({ shadowBlurSamples })
            }
            onReset={() =>
              simulationSettings.set({
                shadowBlurSamples: defaults.shadowBlurSamples,
              })
            }
          />
          <SwitchRow
            label="Distance fog"
            tooltip="Fade the horizon into sky colour so the terrain edge is less obvious."
            checked={params.fogEnabled}
            onCheckedChange={(fogEnabled) => simulationSettings.set({ fogEnabled })}
          />
        </div>
      </section>

      <section className="rounded-lg border border-border bg-panel p-4">
        <div className="mb-3 border-b border-border pb-3">
          <h3 className="text-sm font-semibold text-foreground">UI load</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            How often telemetry cards refresh (does not affect physics).
          </p>
        </div>
        <ConfigSlider
          label="Telemetry interval"
          tooltip="How often HUD and Telemetry cards refresh. Does not change physics."
          value={params.telemetryIntervalMs}
          unit="ms"
          min={16}
          max={200}
          step={1}
          onChange={(telemetryIntervalMs) =>
            simulationSettings.set({ telemetryIntervalMs })
          }
          onReset={() =>
            simulationSettings.set({
              telemetryIntervalMs: defaults.telemetryIntervalMs,
            })
          }
        />
      </section>

      <section className="rounded-lg border border-border bg-panel p-4">
        <div className="mb-3 border-b border-border pb-3">
          <h3 className="text-sm font-semibold text-foreground">Chase camera</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Spring follow behind the car. Manual look returns while the vehicle is moving.
          </p>
        </div>
        <div className="space-y-3">
          <ConfigSlider
            label="Distance"
            tooltip="How far behind the car the chase camera sits. Scroll wheel also changes this."
            value={chase.distance}
            unit="m"
            min={2}
            max={30}
            step={0.1}
            onChange={(distance) => chaseCameraConfig.set({ distance })}
            onReset={() => chaseCameraConfig.set({ distance: chaseDefaults.distance })}
          />
          <ConfigSlider
            label="Speed pull"
            tooltip="Chase distance change with speed. Positive pulls back; negative moves the camera in so you can offset spring lag. Metres at the reference speed, scaling linearly."
            value={chase.speedPull}
            unit="m"
            min={-20}
            max={20}
            step={0.1}
            onChange={(speedPull) => chaseCameraConfig.set({ speedPull })}
            onReset={() => chaseCameraConfig.set({ speedPull: chaseDefaults.speedPull })}
          />
          <ConfigSlider
            label="Speed pull at"
            tooltip="Speed at which Speed pull is fully applied. At half this speed you get half the distance change."
            value={chase.speedPullRefKmh}
            unit="km/h"
            min={20}
            max={200}
            step={5}
            onChange={(speedPullRefKmh) => chaseCameraConfig.set({ speedPullRefKmh })}
            onReset={() =>
              chaseCameraConfig.set({ speedPullRefKmh: chaseDefaults.speedPullRefKmh })
            }
          />
          <ConfigSlider
            label="Height"
            tooltip="How high above the car the chase camera sits."
            value={chase.height}
            unit="m"
            min={0.2}
            max={8}
            step={0.1}
            onChange={(height) => chaseCameraConfig.set({ height })}
            onReset={() => chaseCameraConfig.set({ height: chaseDefaults.height })}
          />
          <ConfigSlider
            label="Look ahead"
            tooltip="Aim point in front of the car along the lagged heading."
            value={chase.lookAhead}
            unit="m"
            min={0}
            max={20}
            step={0.1}
            onChange={(lookAhead) => chaseCameraConfig.set({ lookAhead })}
            onReset={() => chaseCameraConfig.set({ lookAhead: chaseDefaults.lookAhead })}
          />
          <ConfigSlider
            label="Look height"
            tooltip="Height of the look-at point above the chassis."
            value={chase.lookHeight}
            unit="m"
            min={0}
            max={4}
            step={0.05}
            onChange={(lookHeight) => chaseCameraConfig.set({ lookHeight })}
            onReset={() => chaseCameraConfig.set({ lookHeight: chaseDefaults.lookHeight })}
          />
          <ConfigSlider
            label="Position stiffness"
            tooltip="How hard the camera spring pulls toward the target pose. Low is lazy; high snaps."
            value={chase.positionStiffness}
            unit="—"
            min={0.5}
            max={40}
            step={0.5}
            onChange={(positionStiffness) => chaseCameraConfig.set({ positionStiffness })}
            onReset={() =>
              chaseCameraConfig.set({ positionStiffness: chaseDefaults.positionStiffness })
            }
          />
          <ConfigSlider
            label="Position damping"
            tooltip="Stops the chase camera from bouncing around the target."
            value={chase.positionDamping}
            unit="—"
            min={0}
            max={20}
            step={0.1}
            onChange={(positionDamping) => chaseCameraConfig.set({ positionDamping })}
            onReset={() =>
              chaseCameraConfig.set({ positionDamping: chaseDefaults.positionDamping })
            }
          />
          <ConfigSlider
            label="Heading lag"
            tooltip="How long the camera heading trails chassis yaw, in seconds. Higher is later through corners."
            value={chase.headingLag}
            unit="s"
            min={0.02}
            max={2}
            step={0.01}
            onChange={(headingLag) => chaseCameraConfig.set({ headingLag })}
            onReset={() => chaseCameraConfig.set({ headingLag: chaseDefaults.headingLag })}
          />
          <ConfigSlider
            label="Look lag"
            tooltip="Time constant for the look-at point easing toward the aim point."
            value={chase.lookLag}
            unit="s"
            min={0.02}
            max={2}
            step={0.01}
            onChange={(lookLag) => chaseCameraConfig.set({ lookLag })}
            onReset={() => chaseCameraConfig.set({ lookLag: chaseDefaults.lookLag })}
          />
          <ConfigSlider
            label="Orbit sensitivity"
            tooltip="How far middle-mouse drag turns the chase look."
            value={chase.orbitSensitivity}
            unit="—"
            min={0.001}
            max={0.02}
            step={0.001}
            onChange={(orbitSensitivity) => chaseCameraConfig.set({ orbitSensitivity })}
            onReset={() =>
              chaseCameraConfig.set({ orbitSensitivity: chaseDefaults.orbitSensitivity })
            }
          />
          <ConfigSlider
            label="Pitch min"
            tooltip="Lowest look pitch from middle-mouse orbit (negative looks down)."
            value={(chase.pitchMin * 180) / Math.PI}
            unit="°"
            min={-60}
            max={10}
            step={1}
            onChange={(deg) => chaseCameraConfig.set({ pitchMin: (deg * Math.PI) / 180 })}
            onReset={() => chaseCameraConfig.set({ pitchMin: chaseDefaults.pitchMin })}
          />
          <ConfigSlider
            label="Pitch max"
            tooltip="Highest look pitch from middle-mouse orbit."
            value={(chase.pitchMax * 180) / Math.PI}
            unit="°"
            min={0}
            max={80}
            step={1}
            onChange={(deg) => chaseCameraConfig.set({ pitchMax: (deg * Math.PI) / 180 })}
            onReset={() => chaseCameraConfig.set({ pitchMax: chaseDefaults.pitchMax })}
          />
          <ConfigSlider
            label="Field of view"
            tooltip="Vertical field of view in Chase. Wider sees more, telephoto feels closer."
            value={chase.fov}
            unit="°"
            min={30}
            max={90}
            step={1}
            onChange={(fov) => chaseCameraConfig.set({ fov })}
            onReset={() => chaseCameraConfig.set({ fov: chaseDefaults.fov })}
          />
          <ConfigSlider
            label="Reset delay"
            tooltip="Seconds after you stop orbiting before the look springs back, while the car is moving."
            value={chase.resetDelay}
            unit="s"
            min={0.2}
            max={8}
            step={0.1}
            onChange={(resetDelay) => chaseCameraConfig.set({ resetDelay })}
            onReset={() => chaseCameraConfig.set({ resetDelay: chaseDefaults.resetDelay })}
          />
          <ConfigSlider
            label="Reset speed"
            tooltip="Below this speed the look stays where you left it. Above it, the delay timer can run."
            value={chase.resetSpeedKmh}
            unit="km/h"
            min={0}
            max={40}
            step={1}
            onChange={(resetSpeedKmh) => chaseCameraConfig.set({ resetSpeedKmh })}
            onReset={() => chaseCameraConfig.set({ resetSpeedKmh: chaseDefaults.resetSpeedKmh })}
          />
          <ConfigSlider
            label="Return stiffness"
            tooltip="How fast orbit offsets ease back behind the car after the delay."
            value={chase.returnStiffness}
            unit="1/s"
            min={0.2}
            max={12}
            step={0.1}
            onChange={(returnStiffness) => chaseCameraConfig.set({ returnStiffness })}
            onReset={() =>
              chaseCameraConfig.set({ returnStiffness: chaseDefaults.returnStiffness })
            }
          />
        </div>
      </section>
    </div>
  );
}