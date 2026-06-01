import * as React from 'react'
import { useMachine, normalizeProps } from '@destyler/react'
import * as slider from '@destyler/slider'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

const sliderVariants = cva(
  'relative flex w-full touch-none select-none items-center',
  {
    variants: {
      size: {
        default: 'h-5',
        sm: 'h-4',
        lg: 'h-6',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  }
)

export interface SliderProps
  extends VariantProps<typeof sliderVariants> {
  className?: string
  trackClassName?: string
  rangeClassName?: string
  thumbClassName?: string
  value?: number[]
  min?: number
  max?: number
  step?: number
  disabled?: boolean
  onValueChange?: (value: number[]) => void
}

const Slider = React.forwardRef<HTMLDivElement, SliderProps>(
  ({ className, trackClassName, rangeClassName, thumbClassName, size, value, min, max, step, disabled, onValueChange }, ref) => {
    const id = React.useId()
    const [state, send] = useMachine(
      slider.machine({
        id,
        value: value ?? [min ?? 0],
        min: min ?? 0,
        max: max ?? 100,
        step: step ?? 1,
        disabled,
        onValueChange: (details) => {
          onValueChange?.(details.value)
        },
      })
    )

    const api = slider.connect(state, send, normalizeProps)

    return (
      <div
        {...api.getRootProps()}
        ref={ref}
        data-slot="slider"
        className={cn(sliderVariants({ size, className }))}
      >
        <div
          {...api.getTrackProps()}
          className={cn(
            'relative h-2 w-full grow overflow-hidden rounded-full bg-secondary',
            trackClassName
          )}
        >
          <div
            {...api.getRangeProps()}
            className={cn('absolute h-full bg-primary', rangeClassName)}
          />
        </div>
        {api.value.map((_, index) => (
          <div
            key={index}
            {...api.getThumbProps({ index })}
            className={cn(
              'block h-5 w-5 rounded-full border-2 border-primary bg-background ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
              thumbClassName
            )}
          />
        ))}
        <input {...api.getHiddenInputProps({ index: 0 })} />
      </div>
    )
  }
)

Slider.displayName = 'Slider'

export { Slider, sliderVariants }
