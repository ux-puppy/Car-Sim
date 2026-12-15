import { forwardRef } from 'react'
import { controlSurface, controlSurfaceTransition } from '../../lib/controlSurface'
import { cn } from '../../lib/utils'

type EuclidVariant = 'default' | 'ghost' | 'outline' | 'control'
type LegacyVariant = 'primary' | 'secondary' | 'danger'
type ButtonVariant = EuclidVariant | LegacyVariant

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  size?: 'sm' | 'md' | 'icon' | 'iconSm'
}

function resolveVariant(variant: ButtonVariant): {
  euclid: EuclidVariant
  destructive?: boolean
} {
  switch (variant) {
    case 'primary':
      return { euclid: 'default' }
    case 'secondary':
      return { euclid: 'outline' }
    case 'danger':
      return { euclid: 'outline', destructive: true }
    default:
      return { euclid: variant }
  }
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'default', size = 'sm', ...props },
  ref,
) {
  const { euclid, destructive } = resolveVariant(variant)
  const resolvedSize = size === 'md' ? 'sm' : size

  return (
    <button
      ref={ref}
      type="button"
      className={cn(
        'inline-flex items-center justify-center rounded-lg text-sm font-medium disabled:opacity-50 disabled:pointer-events-none',
        controlSurfaceTransition,
        resolvedSize === 'sm' && 'h-8 px-3',
        resolvedSize === 'icon' && 'h-8 w-8',
        resolvedSize === 'iconSm' && 'h-[30px] w-[30px] shrink-0 rounded-lg',
        euclid === 'default' &&
          'bg-panel-elevated text-foreground hover:bg-accent',
        euclid === 'ghost' &&
          'text-muted-foreground hover:bg-panel-elevated hover:text-foreground',
        euclid === 'outline' &&
          'border border-border text-foreground/70 hover:bg-panel-elevated',
        euclid === 'control' && cn('text-foreground/80', controlSurface),
        destructive &&
          'border-ce-negative/40 text-ce-negative hover:bg-ce-negative/10',
        className,
      )}
      {...props}
    />
  )
})