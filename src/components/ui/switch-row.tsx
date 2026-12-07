import { Switch } from './switch'
import { controlSurface } from '../../lib/controlSurface'
import { cn } from '../../lib/utils'
import { ControlTooltip } from './tooltip'

type SwitchRowProps = {
  label: string
  tooltip?: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  className?: string
  compact?: boolean
}

export function SwitchRow({
  label,
  tooltip,
  checked,
  onCheckedChange,
  className,
  compact,
}: SwitchRowProps) {
  return (
    <ControlTooltip content={tooltip} side="top" align="start">
      <div
        className={cn(
          'flex items-center justify-between gap-3 rounded-lg px-2',
          compact ? 'h-8' : 'h-[30px]',
          controlSurface,
          className,
        )}
      >
        <span className="min-w-0 flex-1 truncate text-sm font-normal text-foreground/80">
          {label}
        </span>
        <Switch checked={checked} onCheckedChange={onCheckedChange} />
      </div>
    </ControlTooltip>
  )
}