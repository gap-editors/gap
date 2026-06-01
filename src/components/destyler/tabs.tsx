import * as React from 'react'
import { useMachine, normalizeProps } from '@destyler/react'
import * as tabs from '@destyler/tabs'

import { cn } from '@/lib/utils'

interface TabsContextValue {
  api: ReturnType<typeof tabs.connect>
}

const TabsContext = React.createContext<TabsContextValue | null>(null)

function useTabsContext() {
  const context = React.useContext(TabsContext)
  if (!context) {
    throw new Error('Tabs components must be used within a Tabs')
  }
  return context
}

export interface TabsProps {
  defaultValue?: string
  value?: string
  onValueChange?: (value: string) => void
  children: React.ReactNode
  className?: string
}

const Tabs: React.FC<TabsProps> = ({
  defaultValue,
  value,
  onValueChange,
  children,
  className,
}) => {
  const id = React.useId()
  const [state, send] = useMachine(
    tabs.machine({
      id,
      value: value ?? defaultValue,
      onValueChange: (details) => {
        onValueChange?.(details.value)
      },
    })
  )

  const api = tabs.connect(state, send, normalizeProps)

  return (
    <TabsContext.Provider value={{ api }}>
      <div {...api.getRootProps()} data-slot="tabs" className={cn('w-full', className)}>
        {children}
      </div>
    </TabsContext.Provider>
  )
}

Tabs.displayName = 'Tabs'

export interface TabsListProps {
  children: React.ReactNode
  className?: string
}

const TabsList: React.FC<TabsListProps> = ({ children, className }) => {
  const { api } = useTabsContext()

  return (
    <div
      {...api.getListProps()}
      data-slot="tabs-list"
      className={cn(
        'inline-flex h-10 items-center justify-center rounded-md bg-muted p-1 text-muted-foreground',
        className
      )}
    >
      {children}
    </div>
  )
}

TabsList.displayName = 'TabsList'

export interface TabsTriggerProps {
  value: string
  children: React.ReactNode
  className?: string
  disabled?: boolean
}

const TabsTrigger: React.FC<TabsTriggerProps> = ({ value, children, className, disabled }) => {
  const { api } = useTabsContext()

  return (
    <button
      {...api.getTriggerProps({ value })}
      data-slot="tabs-trigger"
      disabled={disabled}
      className={cn(
        'inline-flex items-center justify-center whitespace-nowrap rounded-sm px-3 py-1.5 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm',
        className
      )}
    >
      {children}
    </button>
  )
}

TabsTrigger.displayName = 'TabsTrigger'

export interface TabsContentProps {
  value: string
  children: React.ReactNode
  className?: string
}

const TabsContent: React.FC<TabsContentProps> = ({ value, children, className }) => {
  const { api } = useTabsContext()

  return (
    <div
      {...api.getContentProps({ value })}
      data-slot="tabs-content"
      className={cn(
        'mt-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        className
      )}
    >
      {children}
    </div>
  )
}

TabsContent.displayName = 'TabsContent'

export { Tabs, TabsList, TabsTrigger, TabsContent }
