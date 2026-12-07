import { ConfigSlider } from './ConfigSlider';
import { SegmentedControl } from './ui/segmented-control';
import { SwitchRow } from './ui/switch-row';
import {
  SIMULATION_SETTINGS_DEFAULTS,
  simulationSettings,
  useSimulationRuntimeStats,
  useSimulationSettings,
  type QualityPreset,
  type SimulationSettingsParams,
} from '../simulation/SimulationSettings';

const PRESET_OPTIONS: {
  value: Exclude<QualityPreset, 'custom'>;
  label: string;
}[] = [
  { value: 'low', label: 'Low' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'high', label: 'High' },
  { value: 'ultra', label: 'Ultra' },
];

const PHYSICS_HZ_OPTIONS = [
  { value: '60', label: '60 Hz' },
  { value: '90', label: '90 Hz' },
  { value: '120', label: '120 Hz' },
  { value: '240', label: '240 Hz' },
] as const;

const SHADOW_SIZE_OPTIONS = [
  { value: '512', label: '512' },
  { value: '1024', label: '1K' },
  { value: '2048', label: '2K' },
] as const;

export function PerformancePanel() {
  const params = useSimulationSettings();
  const stats = useSimulationRuntimeStats();
  const defaults = SIMULATION_SETTINGS_DEFAULTS;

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
          value={
            params.preset === 'custom' ? 'balanced' : params.preset
          }
          onChange={(preset) => simulationSettings.applyPreset(preset)}
          fullWidth
          compact
        />
        {params.preset === 'custom' && (
          <p className="text-xs text-muted-foreground">Using custom tweaks.</p>
        )}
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
          <SwitchRow
            label="Strict mechanical limits"
            tooltip="After each physics step, clamp rack travel, steer angle, coilover bump/rebound, and chassis twist so parts cannot move past configured stops—even at high speed."
            checked={params.strictMechanicalLimits}
            onCheckedChange={(strictMechanicalLimits) =>
              simulationSettings.set({ strictMechanicalLimits })
            }
          />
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
            value={params.maxPhysicsStepsPerFrame}
            unit="—"
            min={1}
            max={24}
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
          <SwitchRow
            label="Distance fog"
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
    </div>
  );
}