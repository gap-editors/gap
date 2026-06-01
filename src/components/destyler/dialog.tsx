import * as React from 'react'
import { useMachine, normalizeProps } from '@destyler/react'
import * as dialog from '@destyler/dialog'
import { XIcon } from 'lucide-react'

import { cn } from '@/lib/utils'

interface DialogContextValue {
  api: ReturnType<typeof dialog.connect>
}

const DialogContext = React.createContext<DialogContextValue | null>(null)

function useDialogContext() {
  const context = React.useContext(DialogContext)
  if (!context) {
    throw new Error('Dialog components must be used within a Dialog')
  }
  return context
}

export interface DialogProps {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  children: React.ReactNode
}

const Dialog: React.FC<DialogProps> = ({ open: controlledOpen, onOpenChange, children }) => {
  const id = React.useId()
  // 内部维护 open 状态，与外部同步
  const [internalOpen, setInternalOpen] = React.useState(controlledOpen ?? false)
  const open = controlledOpen ?? internalOpen

  const [state, send] = useMachine(
    dialog.machine({
      id,
      open,
      onOpenChange: (details) => {
        setInternalOpen(details.open)
        onOpenChange?.(details.open)
      },
    })
  )

  const api = dialog.connect(state, send, normalizeProps)

  // 外部 open 变化时同步到状态机
  React.useEffect(() => {
    if (controlledOpen !== undefined && controlledOpen !== api.open) {
      api.setOpen(controlledOpen)
    }
  }, [controlledOpen])

  return (
    <DialogContext.Provider value={{ api }}>
      {children}
    </DialogContext.Provider>
  )
}

Dialog.displayName = 'Dialog'

export interface DialogTriggerProps {
  children: React.ReactNode
  asChild?: boolean
  className?: string
}

const DialogTrigger: React.FC<DialogTriggerProps> = ({ children, asChild, className }) => {
  const { api } = useDialogContext()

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

DialogTrigger.displayName = 'DialogTrigger'

export interface DialogContentProps {
  children: React.ReactNode
  className?: string
  showCloseButton?: boolean
}

const DialogContent: React.FC<DialogContentProps> = ({
  children,
  className,
  showCloseButton = true,
}) => {
  const { api } = useDialogContext()

  if (!api.open) return null

  return (
    <>
      <div
        {...api.getBackdropProps()}
        className="fixed inset-0 z-50 bg-black/80 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"
      />
      <div {...api.getPositionerProps()} className="fixed inset-0 z-50 flex items-center justify-center">
        <div
          {...api.getContentProps()}
          data-slot="dialog-content"
          className={cn(
            'fixed z-50 grid w-full max-w-lg gap-4 border bg-background p-6 shadow-lg duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%] sm:rounded-lg',
            className
          )}
        >
          {children}
          {showCloseButton && (
            <button
              {...api.getCloseTriggerProps()}
              className="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground"
            >
              <XIcon className="h-4 w-4" />
              <span className="sr-only">Close</span>
            </button>
          )}
        </div>
      </div>
    </>
  )
}

DialogContent.displayName = 'DialogContent'

export interface DialogHeaderProps {
  children: React.ReactNode
  className?: string
}

const DialogHeader: React.FC<DialogHeaderProps> = ({ children, className }) => {
  return (
    <div className={cn('flex flex-col space-y-1.5 text-center sm:text-left', className)}>
      {children}
    </div>
  )
}

DialogHeader.displayName = 'DialogHeader'

export interface DialogFooterProps {
  children: React.ReactNode
  className?: string
}

const DialogFooter: React.FC<DialogFooterProps> = ({ children, className }) => {
  return (
    <div className={cn('flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2', className)}>
      {children}
    </div>
  )
}

DialogFooter.displayName = 'DialogFooter'

export interface DialogTitleProps {
  children: React.ReactNode
  className?: string
}

const DialogTitle: React.FC<DialogTitleProps> = ({ children, className }) => {
  const { api } = useDialogContext()

  return (
    <h2
      {...api.getTitleProps()}
      className={cn('text-lg font-semibold leading-none tracking-tight', className)}
    >
      {children}
    </h2>
  )
}

DialogTitle.displayName = 'DialogTitle'

export interface DialogDescriptionProps {
  children: React.ReactNode
  className?: string
}

const DialogDescription: React.FC<DialogDescriptionProps> = ({ children, className }) => {
  const { api } = useDialogContext()

  return (
    <p
      {...api.getDescriptionProps()}
      className={cn('text-sm text-muted-foreground', className)}
    >
      {children}
    </p>
  )
}

DialogDescription.displayName = 'DialogDescription'

export interface DialogCloseProps {
  children: React.ReactNode
  asChild?: boolean
  className?: string
}

const DialogClose: React.FC<DialogCloseProps> = ({ children, asChild, className }) => {
  const { api } = useDialogContext()

  if (asChild && React.isValidElement(children)) {
    return React.cloneElement(children as React.ReactElement<any>, {
      ...api.getCloseTriggerProps(),
      className: cn(className, (children as React.ReactElement<any>).props?.className),
    })
  }

  return (
    <button {...api.getCloseTriggerProps()} className={className}>
      {children}
    </button>
  )
}

DialogClose.displayName = 'DialogClose'

export {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  DialogClose,
}
