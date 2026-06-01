import * as React from 'react'
import { useMachine, normalizeProps } from '@destyler/react'
import * as scrollArea from '@destyler/scroll-area'

import { cn } from '@/lib/utils'

export interface ScrollAreaProps {
  children: React.ReactNode
  className?: string
  viewportClassName?: string
  scrollbarClassName?: string
  thumbClassName?: string
}

const ScrollArea = React.forwardRef<HTMLDivElement, ScrollAreaProps>(
  ({ children, className, viewportClassName, scrollbarClassName, thumbClassName }, ref) => {
    const id = React.useId()
    const [state, send] = useMachine(
      scrollArea.machine({
        id,
      })
    )

    const api = scrollArea.connect(state, send, normalizeProps)

    return (
      <div
        {...api.getRootProps()}
        ref={ref}
        data-slot="scroll-area"
        className={cn('relative overflow-hidden', className)}
      >
        <div
          {...api.getViewportProps()}
          className={cn('h-full w-full rounded-[inherit]', viewportClassName)}
        >
          {children}
        </div>
        <div
          {...api.getScrollbarProps({ orientation: 'vertical' })}
          className={cn(
            'flex touch-none select-none transition-colors p-0.5 h-full w-2.5 border-l border-l-transparent',
            scrollbarClassName
          )}
        >
          <div
            {...api.getThumbProps({ orientation: 'vertical' })}
            className={cn(
              'relative flex-1 rounded-full bg-border',
              thumbClassName
            )}
          />
        </div>
        <div
          {...api.getScrollbarProps({ orientation: 'horizontal' })}
          className={cn(
            'flex touch-none select-none transition-colors p-0.5 w-full h-2.5 flex-col border-t border-t-transparent',
            scrollbarClassName
          )}
        >
          <div
            {...api.getThumbProps({ orientation: 'horizontal' })}
            className={cn(
              'relative flex-1 rounded-full bg-border',
              thumbClassName
            )}
          />
        </div>
      </div>
    )
  }
)

ScrollArea.displayName = 'ScrollArea'

export { ScrollArea }
