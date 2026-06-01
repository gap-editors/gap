import * as React from 'react'
import { useMachine, normalizeProps } from '@destyler/react'
import * as label from '@destyler/label'

import { cn } from '@/lib/utils'

export interface LabelProps {
  className?: string
  children: React.ReactNode
  id?: string
}

const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  ({ className, children, id }, ref) => {
    const machineId = React.useId()
    const [state, send] = useMachine(
      label.machine({
        id: id ?? machineId,
      })
    )

    const api = label.connect(state, send, normalizeProps)

    return (
      <label
        {...api.getRootProps()}
        ref={ref}
        data-slot="label"
        className={cn(
          'text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70',
          className
        )}
      >
        {children}
      </label>
    )
  }
)

Label.displayName = 'Label'

export { Label }
