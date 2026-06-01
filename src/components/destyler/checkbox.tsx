import * as React from 'react'
import { useMachine, normalizeProps } from '@destyler/react'
import * as checkbox from '@destyler/checkbox'
import { cva, type VariantProps } from 'class-variance-authority'
import { CheckIcon, MinusIcon } from 'lucide-react'

import { cn } from '@/lib/utils'

const checkboxVariants = cva(
  'peer shrink-0 rounded-md border border-primary ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground transition-colors',
  {
    variants: {
      size: {
        default: 'h-4 w-4',
        sm: 'h-3.5 w-3.5',
        lg: 'h-5 w-5',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  }
)

export interface CheckboxProps
  extends Omit<checkbox.Context, 'id'>,
    VariantProps<typeof checkboxVariants> {
  className?: string
  children?: React.ReactNode
}

const Checkbox = React.forwardRef<HTMLButtonElement, CheckboxProps>(
  ({ className, size, checked, disabled, onCheckedChange, ...props }, ref) => {
    const id = React.useId()
    const [state, send] = useMachine(
      checkbox.machine({
        id,
        checked,
        disabled,
        onCheckedChange: (details) => {
          onCheckedChange?.(details)
        },
      })
    )

    const api = checkbox.connect(state, send, normalizeProps)

    React.useImperativeHandle(ref, () => {
      const button = document.querySelector(`[data-scope="checkbox"][data-part="root"]`)
      return button as HTMLButtonElement
    })

    return (
      <label {...api.getRootProps()} className={cn('inline-flex items-center gap-2 cursor-pointer', disabled && 'cursor-not-allowed')}>
        <button
          {...api.getControlProps()}
          data-slot="checkbox"
          className={cn(checkboxVariants({ size, className }))}
          data-state={api.indeterminate ? 'indeterminate' : api.checked ? 'checked' : 'unchecked'}
        >
          {api.checked && !api.indeterminate && (
            <CheckIcon className="h-3.5 w-3.5" />
          )}
          {api.indeterminate && (
            <MinusIcon className="h-3.5 w-3.5" />
          )}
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

Checkbox.displayName = 'Checkbox'

export { Checkbox, checkboxVariants }
