import { SHIFT_LABEL, type Shift } from '../lib/roster'

interface Props {
  shift: Shift
  color?: string
  personName?: string
  large?: boolean
  /** faded, for people not being painted in paint mode */
  dim?: boolean
}

export function ShiftTag({ shift, color, personName, large, dim }: Props) {
  const label = personName ? `${personName}: ${SHIFT_LABEL[shift]}` : SHIFT_LABEL[shift]
  return (
    <span
      className={`tag tag-${shift}${large ? ' tag-lg' : ''}${dim ? ' dim' : ''}`}
      style={color ? ({ '--person': color } as React.CSSProperties) : undefined}
      title={label}
      aria-label={label}
    >
      {shift}
    </span>
  )
}
