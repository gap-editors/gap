import * as React from 'react'
import { useMachine, normalizeProps } from '@destyler/react'
import * as select from '@destyler/select'
import { ChevronDownIcon, CheckIcon, ChevronUpIcon } from 'lucide-react'

import { cn } from '@/lib/utils'

interface SelectContextValue {
  api: ReturnType<typeof select.connect>
  items: select.CollectionItem[]
}

const SelectContext = React.createContext<SelectContextValue | null>(null)

function useSelectContext() {
  const context = React.useContext(SelectContext)
  if (!context) {
    throw new Error('Select components must be used within a Select')
  }
  return context
}

export interface SelectItem {
  label: string
  value: string
  disabled?: boolean
}

export interface SelectProps {
  value?: string
  onValueChange?: (value: string) => void
  disabled?: boolean
  children: React.ReactNode
  items: SelectItem[]
}

const Select: React.FC<SelectProps> = ({
  value,
  onValueChange,
  disabled,
  children,
  items,
}) => {
  const id = React.useId()

  const collection = React.useMemo(() => {
    return select.collection({
      items: items.map((item) => ({
        label: item.label,
        value: item.value,
        disabled: item.disabled,
      })),
    })
  }, [items])

  const [state, send] = useMachine(
    select.machine({
      id,
      collection,
      value: value ? [value] : undefined,
      disabled,
      onValueChange: (details) => {
        onValueChange?.(details.value[0] as string)
      },
    })
  )

  const api = select.connect(state, send, normalizeProps)

  return (
    <SelectContext.Provider value={{ api, items: collection.items }}>
      {children}
    </SelectContext.Provider>
  )
}

Select.displayName = 'Select'

export interface SelectTriggerProps {
  className?: string
  children?: React.ReactNode
}

const SelectTrigger: React.FC<SelectTriggerProps> = ({ className, children }) => {
  const { api } = useSelectContext()

  return (
    <button
      {...api.getTriggerProps()}
      data-slot="select-trigger"
      className={cn(
        'flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 [&>span]:line-clamp-1',
        className
      )}
    >
      {children}
      <ChevronDownIcon className="h-4 w-4 opacity-50" />
    </button>
  )
}

SelectTrigger.displayName = 'SelectTrigger'

export interface SelectValueProps {
  placeholder?: string
  className?: string
}

const SelectValue: React.FC<SelectValueProps> = ({ placeholder, className }) => {
  const { api, items } = useSelectContext()

  const selectedItem = items.find((item) => item.value === api.value[0])

  return (
    <span className={cn(!selectedItem && 'text-muted-foreground', className)}>
      {selectedItem?.label || placeholder || 'Select...'}
    </span>
  )
}

SelectValue.displayName = 'SelectValue'

export interface SelectContentProps {
  children: React.ReactNode
  className?: string
}

const SelectContent: React.FC<SelectContentProps> = ({ children, className }) => {
  const { api } = useSelectContext()

  if (!api.open) return null

  return (
    <div {...api.getPositionerProps()} className="z-50">
      <div
        {...api.getContentProps()}
        data-slot="select-content"
        className={cn(
          'relative z-50 max-h-96 min-w-[8rem] overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-md data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2',
          className
        )}
      >
        <SelectScrollUpButton />
        <div {...api.getListProps()} className="p-1">
          {children}
        </div>
        <SelectScrollDownButton />
      </div>
    </div>
  )
}

SelectContent.displayName = 'SelectContent'

const SelectScrollUpButton: React.FC = () => {
  return (
    <div className="flex cursor-default items-center justify-center py-1">
      <ChevronUpIcon className="h-4 w-4" />
    </div>
  )
}

const SelectScrollDownButton: React.FC = () => {
  return (
    <div className="flex cursor-default items-center justify-center py-1">
      <ChevronDownIcon className="h-4 w-4" />
    </div>
  )
}

export interface SelectItemProps {
  value: string
  children: React.ReactNode
  className?: string
  disabled?: boolean
}

const SelectItem: React.FC<SelectItemProps> = ({ value, children, className, disabled }) => {
  const { api, items } = useSelectContext()

  const item = items.find((i) => i.value === value)
  if (!item) return null

  return (
    <div
      {...api.getItemProps({ item })}
      data-slot="select-item"
      className={cn(
        'relative flex w-full cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
        className
      )}
      data-disabled={disabled}
    >
      <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
        {api.value[0] === value && <CheckIcon className="h-4 w-4" />}
      </span>
      {children}
    </div>
  )
}

SelectItem.displayName = 'SelectItem'

export interface SelectLabelProps {
  children: React.ReactNode
  className?: string
}

const SelectLabel: React.FC<SelectLabelProps> = ({ children, className }) => {
  return (
    <div className={cn('py-1.5 pl-8 pr-2 text-sm font-semibold', className)}>
      {children}
    </div>
  )
}

SelectLabel.displayName = 'SelectLabel'

export interface SelectSeparatorProps {
  className?: string
}

const SelectSeparator: React.FC<SelectSeparatorProps> = ({ className }) => {
  return <div className={cn('-mx-1 my-1 h-px bg-muted', className)} />
}

SelectSeparator.displayName = 'SelectSeparator'

export interface SelectGroupProps {
  children: React.ReactNode
  className?: string
}

const SelectGroup: React.FC<SelectGroupProps> = ({ children, className }) => {
  return <div className={cn('p-1', className)}>{children}</div>
}

SelectGroup.displayName = 'SelectGroup'

export {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectGroup,
}
