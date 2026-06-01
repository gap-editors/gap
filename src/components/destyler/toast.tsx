import * as React from 'react'
import { XIcon } from 'lucide-react'

import { cn } from '@/lib/utils'

// Simple Toast implementation without complex state machine
// This provides a React-friendly API for toast notifications

type ToastType = 'success' | 'error' | 'loading' | 'info'
type ToastPlacement = 'top-start' | 'top' | 'top-end' | 'bottom-start' | 'bottom' | 'bottom-end'

interface ToastData {
  id: string
  title?: string
  description?: string
  type: ToastType
  duration?: number
  placement?: ToastPlacement
}

interface ToastContextValue {
  toasts: ToastData[]
  addToast: (toast: Omit<ToastData, 'id'>) => string
  removeToast: (id: string) => void
}

const ToastContext = React.createContext<ToastContextValue | null>(null)

function useToastContext() {
  const context = React.useContext(ToastContext)
  if (!context) {
    throw new Error('Toast components must be used within a ToastProvider')
  }
  return context
}

export interface ToastProviderProps {
  children: React.ReactNode
  placement?: ToastPlacement
  duration?: number
}

const ToastProvider: React.FC<ToastProviderProps> = ({
  children,
  placement = 'bottom-end',
  duration = 5000,
}) => {
  const [toasts, setToasts] = React.useState<ToastData[]>([])

  const addToast = React.useCallback((toast: Omit<ToastData, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
    const newToast: ToastData = {
      ...toast,
      id,
      placement: toast.placement ?? placement,
    } as ToastData
    setToasts((prev) => [...prev, newToast])

    // Auto dismiss
    const toastDuration = toast.duration ?? duration
    if (toastDuration > 0) {
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id))
      }, toastDuration)
    }

    return id
  }, [placement, duration])

  const removeToast = React.useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  return (
    <ToastContext.Provider value={{ toasts, addToast, removeToast }}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={removeToast} />
    </ToastContext.Provider>
  )
}

ToastProvider.displayName = 'ToastProvider'

interface ToastViewportProps {
  toasts: ToastData[]
  onDismiss: (id: string) => void
  className?: string
}

const ToastViewport: React.FC<ToastViewportProps> = ({ toasts, onDismiss, className }) => {
  // Group toasts by placement
  const groupedToasts = React.useMemo(() => {
    const groups: Record<ToastPlacement, ToastData[]> = {
      'top-start': [],
      'top': [],
      'top-end': [],
      'bottom-start': [],
      'bottom': [],
      'bottom-end': [],
    }
    for (const toast of toasts) {
      const placementKey = toast.placement ?? 'bottom-end'
      groups[placementKey].push(toast)
    }
    return groups
  }, [toasts])

  const getPlacementStyles = (placement: ToastPlacement): string => {
    const styles: Record<ToastPlacement, string> = {
      'top-start': 'top-0 left-0',
      'top': 'top-0 left-1/2 -translate-x-1/2',
      'top-end': 'top-0 right-0',
      'bottom-start': 'bottom-0 left-0',
      'bottom': 'bottom-0 left-1/2 -translate-x-1/2',
      'bottom-end': 'bottom-0 right-0',
    }
    return styles[placement]
  }

  return (
    <>
      {(Object.entries(groupedToasts) as [ToastPlacement, ToastData[]][]).map(([placement, placementToasts]) => (
        placementToasts.length > 0 && (
          <div
            key={placement}
            data-slot="toast-viewport"
            className={cn(
              'fixed z-[100] flex max-h-screen w-full flex-col-reverse p-4',
              getPlacementStyles(placement),
              className
            )}
          >
            {placementToasts.map((toast) => (
              <ToastItem
                key={toast.id}
                toast={toast}
                onDismiss={() => onDismiss(toast.id)}
              />
            ))}
          </div>
        )
      ))}
    </>
  )
}

ToastViewport.displayName = 'ToastViewport'

interface ToastItemProps {
  toast: ToastData
  onDismiss: () => void
}

const ToastItem: React.FC<ToastItemProps> = ({ toast, onDismiss }) => {
  const variant = toast.type === 'error' ? 'destructive' : 'default'

  return (
    <div
      data-slot="toast-content"
      className={cn(
        'group pointer-events-auto relative flex w-full items-center justify-between space-x-4 overflow-hidden rounded-md border p-4 pr-8 shadow-lg transition-all animate-in slide-in-from-top-2',
        variant === 'default' && 'border bg-background text-foreground',
        variant === 'destructive' && 'destructive group border-destructive bg-destructive text-destructive-foreground',
      )}
    >
      <div className="grid gap-1">
        {toast.title && <div className="text-sm font-semibold">{toast.title}</div>}
        {toast.description && <div className="text-sm opacity-90">{toast.description}</div>}
      </div>
      <button
        onClick={onDismiss}
        className="absolute right-2 top-2 rounded-md p-1 text-foreground/50 opacity-0 transition-opacity hover:text-foreground focus:opacity-100 focus:outline-none focus:ring-2 group-hover:opacity-100"
      >
        <XIcon className="h-4 w-4" />
      </button>
    </div>
  )
}

ToastItem.displayName = 'ToastItem'

// useToast hook for programmatic usage
interface ToastOptions {
  title?: string
  description?: string
  duration?: number
  placement?: ToastPlacement
}

export function useToast() {
  const { addToast, removeToast, toasts } = useToastContext()

  return {
    toast: (options: ToastOptions & { type?: ToastType }) => {
      return addToast({
        title: options.title,
        description: options.description,
        type: options.type ?? 'info',
        duration: options.duration,
        placement: options.placement,
      })
    },
    success: (options: ToastOptions) => {
      return addToast({
        title: options.title,
        description: options.description,
        type: 'success',
        duration: options.duration,
        placement: options.placement,
      })
    },
    error: (options: ToastOptions) => {
      return addToast({
        title: options.title,
        description: options.description,
        type: 'error',
        duration: options.duration,
        placement: options.placement,
      })
    },
    info: (options: ToastOptions) => {
      return addToast({
        title: options.title,
        description: options.description,
        type: 'info',
        duration: options.duration,
        placement: options.placement,
      })
    },
    loading: (options: ToastOptions) => {
      return addToast({
        title: options.title,
        description: options.description,
        type: 'loading',
        duration: options.duration ?? 0, // Don't auto-dismiss loading toasts
        placement: options.placement,
      })
    },
    dismiss: (id: string) => {
      removeToast(id)
    },
    dismissAll: () => {
      toasts.forEach((t) => removeToast(t.id))
    },
  }
}

export { ToastProvider, ToastViewport }
