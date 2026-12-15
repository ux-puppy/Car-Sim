import { ArrowCounterClockwise } from '@phosphor-icons/react';
import { Button } from './ui/Button';
import { SliderControl } from './ui/slider-control';
import { ControlTooltip } from './ui/tooltip';

interface Props {
  label: string;
  /** What this setting does. Shown on hover. */
  tooltip?: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  onReset: () => void;
  formatValue?: (value: number) => string;
  /** For settings that rebuild the scene: apply on release / blur, not while dragging. */
  commitOnRelease?: boolean;
}

export function ConfigSlider({
  label,
  tooltip,
  value,
  unit,
  min,
  max,
  step,
  onChange,
  onReset,
  formatValue,
  commitOnRelease = false,
}: Props) {
  const hover =
    tooltip ?? (unit === '—' ? label : `${label} (${unit})`);

  return (
    <div className="flex min-w-0 gap-1">
      <div className="min-w-0 flex-1">
        <SliderControl
          label={label}
          tooltip={hover}
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={onChange}
          formatValue={formatValue}
          commitOnRelease={commitOnRelease}
        />
      </div>
      <ControlTooltip content={`Reset ${label} to its default.`}>
        <Button
          type="button"
          size="iconSm"
          variant="ghost"
          aria-label={`Reset ${label}`}
          onClick={onReset}
          className="shrink-0 self-center"
        >
          <ArrowCounterClockwise size={14} weight="bold" />
        </Button>
      </ControlTooltip>
    </div>
  );
}