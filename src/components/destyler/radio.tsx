import * as React from 'react'
import { useMachine, normalizeProps } from '@destyler/react'
import * as radio from '@destyler/radio'

import { cn } from '@/lib/utils'

interface RadioGroupContextValue {
  api: ReturnType<typeof radio.connect>
}

const RadioGroupContext = React.createContext<RadioGroupContextValue | null>(null)

function useRadioGroupContext() {
  const context = React.useContext(RadioGroupContext)
  if (!context) {
    throw new Error('Radio components must be used within a RadioGroup')
  }
  return context
}

export interface RadioGroupProps {
  value?: string
  onValueChange?: (value: string) => void
  defaultValue?: string
  disabled?: boolean
  children: React.ReactNode
  className?: string
}

const RadioGroup: React.FC<RadioGroupProps> = ({
  value,
  onValueChange,
  defaultValue,
  disabled,
  children,
  className,
}) => {
  const id = React.useId()
  const [state, send] = useMachine(
    radio.machine({
      id,
      value: value ?? defaultValue ?? null,
      disabled,
      onValueChange: (details) => {
        onValueChange?.(details.value)
      },
    })
  )

  const api = radio.connect(state, send, normalizeProps)

  return (
    <RadioGroupContext.Provider value={{ api }}>
      <div {...api.getRootProps()} data-slot="radio-group" className={cn('grid gap-2', className)}>
        {children}
      </div>
    </RadioGroupContext.Provider>
  )
}

RadioGroup.displayName = 'RadioGroup'

export interface RadioItemProps {
  value: string
  children?: React.ReactNode
  className?: string
  disabled?: boolean
}

const RadioItem: React.FC<RadioItemProps> = ({ value, children, className, disabled }) => {
  const { api } = useRadioGroupContext()
  const itemState = api.getItemState({ value, disabled })

  return (
    <label
      {...api.getItemProps({ value, disabled })}
      className={cn('flex items-center gap-2 cursor-pointer', itemState.disabled && 'cursor-not-allowed opacity-50')}
    >
      <button
        {...api.getItemControlProps({ value, disabled })}
        data-slot="radio-item"
        disabled={itemState.disabled}
        className={cn(
          'aspect-square h-4 w-4 rounded-full border border-primary text-primary ring-offset-background focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
          itemState.checked && 'bg-primary text-primary-foreground',
          className
        )}
      >
        {itemState.checked && (
          <div className="flex items-center justify-center">
            <div className="h-2 w-2 rounded-full bg-current" />
          </div>
        )}
      </button>
      <input {...api.getItemHiddenInputProps({ value })} />
      {children && <span className="text-sm leading-none">{children}</span>}
    </label>
  )
}

RadioItem.displayName = 'RadioItem'

export { RadioGroup, RadioItem }
