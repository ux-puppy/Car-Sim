import { ArrowCounterClockwise } from '@phosphor-icons/react';
import { Button } from './ui/Button';
import { SliderControl } from './ui/slider-control';

interface Props {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  onReset: () => void;
  formatValue?: (value: number) => string;
}

export function ConfigSlider({
  label,
  value,
  unit,
  min,
  max,
  step,
  onChange,
  onReset,
  formatValue,
}: Props) {
  const tooltip = unit === '—' ? label : `${label} (${unit})`;

  return (
    <div className="flex min-w-0 gap-1">
      <div className="min-w-0 flex-1">
        <SliderControl
          label={label}
          tooltip={tooltip}
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={onChange}
          formatValue={formatValue}
        />
      </div>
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
    </div>
  );
}