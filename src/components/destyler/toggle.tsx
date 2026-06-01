import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

const toggleVariants = cva(
  'inline-flex items-center justify-center rounded-md text-sm font-medium ring-offset-background transition-colors hover:bg-muted hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=on]:bg-accent data-[state=on]:text-accent-foreground',
  {
    variants: {
      variant: {
        default: 'bg-transparent',
        outline:
          'border border-input bg-transparent hover:bg-accent hover:text-accent-foreground',
      },
      size: {
        default: 'h-10 px-3',
        sm: 'h-9 px-2.5',
        lg: 'h-11 px-5',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
)

export interface ToggleProps
  extends VariantProps<typeof toggleVariants> {
  className?: string
  children: React.ReactNode
  pressed?: boolean
  onPressedChange?: (pressed: boolean) => void
  disabled?: boolean
}

const Toggle = React.forwardRef<HTMLButtonElement, ToggleProps>(
  ({ className, variant, size, pressed, onPressedChange, disabled, children }, ref) => {
    const [isPressed, setIsPressed] = React.useState(pressed ?? false)

    React.useEffect(() => {
      if (pressed !== undefined) {
        setIsPressed(pressed)
      }
    }, [pressed])

    const handleClick = () => {
      const newValue = !isPressed
      setIsPressed(newValue)
      onPressedChange?.(newValue)
    }

    return (
      <button
        ref={ref}
        type="button"
        data-slot="toggle"
        data-state={isPressed ? 'on' : 'off'}
        disabled={disabled}
        onClick={handleClick}
        className={cn(toggleVariants({ variant, size, className }))}
      >
        {children}
      </button>
    )
  }
)

Toggle.displayName = 'Toggle'

export { Toggle, toggleVariants }
