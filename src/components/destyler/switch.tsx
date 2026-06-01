import * as React from 'react'
import { useMachine, normalizeProps } from '@destyler/react'
import * as switchMachine from '@destyler/switch'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

const switchVariants = cva(
  'peer shrink-0 rounded-full border border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input',
  {
    variants: {
      size: {
        default: 'h-5 w-9',
        sm: 'h-4 w-7',
        lg: 'h-6 w-11',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  }
)

const thumbVariants = cva(
  'pointer-events-none block rounded-full bg-background shadow-lg ring-0 transition-transform data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0',
  {
    variants: {
      size: {
        default: 'h-4 w-4 data-[state=checked]:translate-x-4',
        sm: 'h-3 w-3 data-[state=checked]:translate-x-3',
        lg: 'h-5 w-5 data-[state=checked]:translate-x-5',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  }
)

export interface SwitchProps
  extends Omit<switchMachine.Context, 'id'>,
    VariantProps<typeof switchVariants> {
  className?: string
  children?: React.ReactNode
}

const Switch = React.forwardRef<HTMLButtonElement, SwitchProps>(
  ({ className, size, checked, disabled, onCheckedChange, ...props }, ref) => {
    const id = React.useId()
    const [state, send] = useMachine(
      switchMachine.machine({
        id,
        checked,
        disabled,
        onCheckedChange: (details) => {
          onCheckedChange?.(details)
        },
      })
    )

    const api = switchMachine.connect(state, send, normalizeProps)

    React.useImperativeHandle(ref, () => {
      const button = document.querySelector(`[data-scope="switch"][data-part="control"]`)
      return button as HTMLButtonElement
    })

    return (
      <label {...api.getRootProps()} className={cn('inline-flex items-center gap-2 cursor-pointer', disabled && 'cursor-not-allowed')}>
        <button
          {...api.getControlProps()}
          data-slot="switch"
          data-state={api.checked ? 'checked' : 'unchecked'}
          className={cn(switchVariants({ size, className }))}
        >
          <span
            {...api.getThumbProps()}
            data-state={api.checked ? 'checked' : 'unchecked'}
            className={cn(thumbVariants({ size }))}
          />
        </button>
        <input {...api.getHiddenInputProps()} />
        {props.children && (
          <span {...api.getLabelProps()} className="text-sm leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
            {props.children}
          </span>
        )}
      </label>
    )
  }
)

Switch.displayName = 'Switch'

export { Switch, switchVariants, thumbVariants }
