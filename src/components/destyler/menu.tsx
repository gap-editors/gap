import * as React from 'react'
import { useMachine, normalizeProps } from '@destyler/react'
import * as menu from '@destyler/menu'
import { CheckIcon } from 'lucide-react'

import { cn } from '@/lib/utils'

interface MenuContextValue {
  api: ReturnType<typeof menu.connect>
}

const MenuContext = React.createContext<MenuContextValue | null>(null)

function useMenuContext() {
  const context = React.useContext(MenuContext)
  if (!context) {
    throw new Error('Menu components must be used within a Menu')
  }
  return context
}

export interface DropdownMenuProps {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  children: React.ReactNode
}

const DropdownMenu: React.FC<DropdownMenuProps> = ({
  open = false,
  onOpenChange,
  children,
}) => {
  const id = React.useId()
  const [state, send] = useMachine(
    menu.machine({
      id,
      open,
      onOpenChange: (details) => {
        onOpenChange?.(details.open)
      },
    })
  )

  const api = menu.connect(state, send, normalizeProps)

  return (
    <MenuContext.Provider value={{ api }}>
      {children}
    </MenuContext.Provider>
  )
}

DropdownMenu.displayName = 'DropdownMenu'

export interface DropdownMenuTriggerProps {
  children: React.ReactNode
  asChild?: boolean
  className?: string
}

const DropdownMenuTrigger: React.FC<DropdownMenuTriggerProps> = ({
  children,
  asChild,
  className,
}) => {
  const { api } = useMenuContext()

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

DropdownMenuTrigger.displayName = 'DropdownMenuTrigger'

export interface DropdownMenuContentProps {
  children: React.ReactNode
  className?: string
}

const DropdownMenuContent: React.FC<DropdownMenuContentProps> = ({
  children,
  className,
}) => {
  const { api } = useMenuContext()

  if (!api.open) return null

  return (
    <div {...api.getPositionerProps()} className="z-50">
      <div
        {...api.getContentProps()}
        data-slot="dropdown-menu-content"
        className={cn(
          'z-50 min-w-[8rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2',
          className
        )}
      >
        {children}
      </div>
    </div>
  )
}

DropdownMenuContent.displayName = 'DropdownMenuContent'

export interface DropdownMenuItemProps {
  value: string
  children: React.ReactNode
  className?: string
  disabled?: boolean
  onClick?: () => void
}

const DropdownMenuItem: React.FC<DropdownMenuItemProps> = ({
  value,
  children,
  className,
  disabled,
  onClick,
}) => {
  const { api } = useMenuContext()

  return (
    <div
      {...api.getItemProps({ value, disabled })}
      data-slot="dropdown-menu-item"
      className={cn(
        'relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none transition-colors focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
        className
      )}
      onClick={onClick}
    >
      {children}
    </div>
  )
}

DropdownMenuItem.displayName = 'DropdownMenuItem'

export interface DropdownMenuCheckboxItemProps {
  value: string
  children: React.ReactNode
  className?: string
  checked?: boolean
  onCheckedChange?: (checked: boolean) => void
}

const DropdownMenuCheckboxItem: React.FC<DropdownMenuCheckboxItemProps> = ({
  value,
  children,
  className,
  checked = false,
  onCheckedChange,
}) => {
  const { api } = useMenuContext()

  return (
    <div
      {...api.getOptionItemProps({ value, type: 'checkbox', checked, onCheckedChange })}
      data-slot="dropdown-menu-checkbox-item"
      className={cn(
        'relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none transition-colors focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
        className
      )}
    >
      <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
        {checked && <CheckIcon className="h-4 w-4" />}
      </span>
      {children}
    </div>
  )
}

DropdownMenuCheckboxItem.displayName = 'DropdownMenuCheckboxItem'

export interface DropdownMenuLabelProps {
  children: React.ReactNode
  className?: string
}

const DropdownMenuLabel: React.FC<DropdownMenuLabelProps> = ({ children, className }) => {
  return (
    <div className={cn('px-2 py-1.5 text-sm font-semibold', className)}>
      {children}
    </div>
  )
}

DropdownMenuLabel.displayName = 'DropdownMenuLabel'

export interface DropdownMenuSeparatorProps {
  className?: string
}

const DropdownMenuSeparator: React.FC<DropdownMenuSeparatorProps> = ({ className }) => {
  const { api } = useMenuContext()
  return <div {...api.getSeparatorProps()} className={cn('-mx-1 my-1 h-px bg-muted', className)} />
}

DropdownMenuSeparator.displayName = 'DropdownMenuSeparator'

export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
}
