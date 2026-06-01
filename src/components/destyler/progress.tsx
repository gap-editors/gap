import * as React from 'react'
import { useMachine, normalizeProps } from '@destyler/react'
import * as progress from '@destyler/progress'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

const progressVariants = cva(
  'relative h-4 w-full overflow-hidden rounded-full bg-secondary',
  {
    variants: {
      size: {
        default: 'h-4',
        sm: 'h-2',
        lg: 'h-6',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  }
)

export interface ProgressProps
  extends VariantProps<typeof progressVariants> {
  className?: string
  indicatorClassName?: string
  value?: number | null
  max?: number
  min?: number
}

const Progress = React.forwardRef<HTMLDivElement, ProgressProps>(
  ({ className, indicatorClassName, size, value, max, min }, ref) => {
    const id = React.useId()
    const [state, send] = useMachine(
      progress.machine({
        id,
        value: value ?? null,
        max: max ?? 100,
        min: min ?? 0,
      })
    )

    const api = progress.connect(state, send, normalizeProps)

    const percentage = api.indeterminate ? 0 : api.percent

    return (
      <div
        {...api.getRootProps()}
        ref={ref}
        data-slot="progress"
        className={cn(progressVariants({ size, className }))}
      >
        <div
          {...api.getTrackProps()}
          className="relative h-full w-full overflow-hidden"
        >
          <div
            {...api.getRangeProps()}
            className={cn(
              'h-full bg-primary transition-all',
              indicatorClassName
            )}
            style={{ transform: `translateX(-${100 - percentage}%)` }}
          />
        </div>
      </div>
    )
  }
)

Progress.displayName = 'Progress'

export { Progress, progressVariants }
