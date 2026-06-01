import * as React from 'react'
import { useMachine, normalizeProps } from '@destyler/react'
import * as separator from '@destyler/separator'

import { cn } from '@/lib/utils'

export interface SeparatorProps {
  className?: string
  orientation?: 'horizontal' | 'vertical'
}

const Separator = React.forwardRef<HTMLDivElement, SeparatorProps>(
  ({ className, orientation = 'horizontal' }, ref) => {
    const id = React.useId()
    const [state, send] = useMachine(
      separator.machine({
        id,
        orientation,
      })
    )

    const api = separator.connect(state, send, normalizeProps)

    return (
      <div
        {...api.getRootProps()}
        ref={ref}
        data-slot="separator"
        className={cn(
          'shrink-0 bg-border',
          api.isVertical ? 'h-full w-[1px]' : 'h-[1px] w-full',
          className
        )}
      />
    )
  }
)

Separator.displayName = 'Separator'

export { Separator }
