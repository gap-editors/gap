import * as React from 'react'
import { useMachine, normalizeProps } from '@destyler/react'
import * as tooltip from '@destyler/tooltip'

import { cn } from '@/lib/utils'

interface TooltipContextValue {
  api: ReturnType<typeof tooltip.connect>
}

const TooltipContext = React.createContext<TooltipContextValue | null>(null)

function useTooltipContext() {
  const context = React.useContext(TooltipContext)
  if (!context) {
    throw new Error('Tooltip components must be used within a Tooltip')
  }
  return context
}

export interface TooltipProps {
  children: React.ReactNode
  openDelay?: number
  closeDelay?: number
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

const Tooltip: React.FC<TooltipProps> = ({
  children,
  openDelay = 200,
  closeDelay = 0,
  open,
  onOpenChange,
}) => {
  const id = React.useId()
  const [state, send] = useMachine(
    tooltip.machine({
      id,
      openDelay,
      closeDelay,
      open,
      onOpenChange: (details) => {
        onOpenChange?.(details.open)
      },
    })
  )

  const api = tooltip.connect(state, send, normalizeProps)

  return (
    <TooltipContext.Provider value={{ api }}>
      {children}
    </TooltipContext.Provider>
  )
}

Tooltip.displayName = 'Tooltip'

export interface TooltipTriggerProps {
  children: React.ReactNode
  asChild?: boolean
  className?: string
}

const TooltipTrigger: React.FC<TooltipTriggerProps> = ({ children, asChild, className }) => {
  const { api } = useTooltipContext()

  if (asChild && React.isValidElement(children)) {
    return React.cloneElement(children as React.ReactElement<any>, {
      ...api.getTriggerProps(),
      className: cn(className, (children as React.ReactElement<any>).props?.className),
    })
  }

  return (
    <button {...api.getTriggerProps()} className={className}>
      {children}
    </button>
  )
}

TooltipTrigger.displayName = 'TooltipTrigger'

export interface TooltipContentProps {
  children: React.ReactNode
  className?: string
  side?: 'top' | 'right' | 'bottom' | 'left'
  sideOffset?: number
}

const TooltipContent: React.FC<TooltipContentProps> = ({
  children,
  className,
  side = 'top',
  sideOffset = 4,
}) => {
  const { api } = useTooltipContext()

  if (!api.open) return null

  return (
    <div
      {...api.getPositionerProps()}
      className="z-50"
      style={{
        position: 'absolute',
        ...(side === 'top' && { bottom: '100%', marginBottom: sideOffset }),
        ...(side === 'bottom' && { top: '100%', marginTop: sideOffset }),
        ...(side === 'left' && { right: '100%', marginRight: sideOffset }),
        ...(side === 'right' && { left: '100%', marginLeft: sideOffset }),
      }}
    >
      <div
        {...api.getContentProps()}
        data-slot="tooltip-content"
        className={cn(
          'z-50 overflow-hidden rounded-md border bg-popover px-3 py-1.5 text-sm text-popover-foreground shadow-md animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2',
          className
        )}
      >
        {children}
      </div>
    </div>
  )
}

TooltipContent.displayName = 'TooltipContent'

export interface TooltipArrowProps {
  className?: string
}

const TooltipArrow: React.FC<TooltipArrowProps> = ({ className }) => {
  const { api } = useTooltipContext()

  return (
    <div
      {...api.getArrowProps()}
      className={cn('fill-popover', className)}
    >
      <div {...api.getArrowTipProps()} />
    </div>
  )
}

TooltipArrow.displayName = 'TooltipArrow'

export { Tooltip, TooltipTrigger, TooltipContent, TooltipArrow }
