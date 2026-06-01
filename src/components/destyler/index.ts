// Destyler UI Components
// A collection of components built on top of @destyler packages
// with Tailwind CSS styling and shadcn/ui-like API

// Utilities
export { useMachine, normalizeProps } from './utils'

// Checkbox
export { Checkbox, checkboxVariants } from './checkbox'
export type { CheckboxProps } from './checkbox'

// Switch
export { Switch, switchVariants, thumbVariants } from './switch'
export type { SwitchProps } from './switch'

// Dialog
export {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from './dialog'
export type {
  DialogProps,
  DialogTriggerProps,
  DialogContentProps,
  DialogHeaderProps,
  DialogFooterProps,
  DialogTitleProps,
  DialogDescriptionProps,
  DialogCloseProps,
} from './dialog'

// Select
export {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectGroup,
} from './select'
export type {
  SelectProps,
  SelectTriggerProps,
  SelectValueProps,
  SelectContentProps,
  SelectItemProps,
  SelectLabelProps,
  SelectSeparatorProps,
  SelectGroupProps,
  SelectItem as SelectItemType,
} from './select'

// Popover
export { Popover, PopoverTrigger, PopoverContent, PopoverAnchor } from './popover'
export type {
  PopoverProps,
  PopoverTriggerProps,
  PopoverContentProps,
  PopoverAnchorProps,
} from './popover'

// Tooltip
export { Tooltip, TooltipTrigger, TooltipContent, TooltipArrow } from './tooltip'
export type {
  TooltipProps,
  TooltipTriggerProps,
  TooltipContentProps,
  TooltipArrowProps,
} from './tooltip'

// Tabs
export { Tabs, TabsList, TabsTrigger, TabsContent } from './tabs'
export type { TabsProps, TabsListProps, TabsTriggerProps, TabsContentProps } from './tabs'

// Radio
export { RadioGroup, RadioItem } from './radio'
export type { RadioGroupProps, RadioItemProps } from './radio'

// Progress
export { Progress, progressVariants } from './progress'
export type { ProgressProps } from './progress'

// Separator
export { Separator } from './separator'
export type { SeparatorProps } from './separator'

// Label
export { Label } from './label'
export type { LabelProps } from './label'

// Slider
export { Slider, sliderVariants } from './slider'
export type { SliderProps } from './slider'

// Toggle
export { Toggle, toggleVariants } from './toggle'
export type { ToggleProps } from './toggle'

// Menu
export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from './menu'
export type {
  DropdownMenuProps,
  DropdownMenuTriggerProps,
  DropdownMenuContentProps,
  DropdownMenuItemProps,
  DropdownMenuCheckboxItemProps,
  DropdownMenuLabelProps,
  DropdownMenuSeparatorProps,
} from './menu'

// Toast
export { ToastProvider, ToastViewport, useToast } from './toast'
export type { ToastProviderProps } from './toast'

// ScrollArea
export { ScrollArea } from './scroll-area'
export type { ScrollAreaProps } from './scroll-area'

// FileTree
export { DestylerFileTree } from './file-tree'
export type { FileTreeProps } from './file-tree'
