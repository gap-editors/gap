import * as React from 'react'
import { useMachine, normalizeProps } from '@destyler/react'
import * as popover from '@destyler/popover'

import { cn } from '@/lib/utils'

interface PopoverContextValue {
  api: ReturnType<typeof popover.connect>
}

const PopoverContext = React.createContext<PopoverContextValue | null>(null)

function usePopoverContext() {
  const context = React.useContext(PopoverContext)
  if (!context) {
    throw new Error('Popover components must be used within a Popover')
  }
  return context
}

export interface PopoverProps {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  children: React.ReactNode
  modal?: boolean
}

const Popover: React.FC<PopoverProps> = ({
  open = false,
  onOpenChange,
  children,
  modal = false,
}) => {
  const id = React.useId()
  const [state, send] = useMachine(
    popover.machine({
      id,
      open,
      modal,
      onOpenChange: (details) => {
        onOpenChange?.(details.open)
      },
    })
  )

  const api = popover.connect(state, send, normalizeProps)

  return (
    <PopoverContext.Provider value={{ api }}>
      {children}
    </PopoverContext.Provider>
  )
}

Popover.displayName = 'Popover'

export interface PopoverTriggerProps {
  children: React.ReactNode
  asChild?: boolean
  className?: string
}

const PopoverTrigger: React.FC<PopoverTriggerProps> = ({ children, asChild, className }) => {
  const { api } = usePopoverContext()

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

PopoverTrigger.displayName = 'PopoverTrigger'

export interface PopoverContentProps {
  children: React.ReactNode
  className?: string
  align?: 'start' | 'center' | 'end'
  side?: 'top' | 'right' | 'bottom' | 'left'
  sideOffset?: number
  alignOffset?: number
}

const PopoverContent: React.FC<PopoverContentProps> = ({
  children,
  className,
  align = 'center',
  side = 'bottom',
  sideOffset = 4,
  alignOffset = 0,
}) => {
  const { api } = usePopoverContext()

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
        ...(align === 'start' && { left: 0, transform: `translateX(${alignOffset}px)` }),
        ...(align === 'center' && { left: '50%', transform: `translateX(-50%) translateX(${alignOffset}px)` }),
        ...(align === 'end' && { right: 0, transform: `translateX(${-alignOffset}px)` }),
      }}
    >
      <div
        {...api.getContentProps()}
        data-slot="popover-content"
        className={cn(
          'z-50 w-72 rounded-md border bg-popover p-4 text-popover-foreground shadow-md outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2',
          className
        )}
      >
        {children}
      </div>
    </div>
  )
}

PopoverContent.displayName = 'PopoverContent'

export interface PopoverAnchorProps {
  children: React.ReactNode
  className?: string
}

const PopoverAnchor: React.FC<PopoverAnchorProps> = ({ children, className }) => {
  const { api } = usePopoverContext()

  if (React.isValidElement(children)) {
    return React.cloneElement(children as React.ReactElement<any>, {
      ...api.getAnchorProps(),
      className: cn(className, (children as React.ReactElement<any>).props?.className),
    })
  }

  return null
}

PopoverAnchor.displayName = 'PopoverAnchor'

export { Popover, PopoverTrigger, PopoverContent, PopoverAnchor }
