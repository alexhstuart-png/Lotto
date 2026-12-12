import { SHIFT_LABEL, type Shift } from '../lib/roster'

interface Props {
  shift: Shift
  color?: string
  personName?: string
  large?: boolean
}

export function ShiftTag({ shift, color, personName, large }: Props) {
  const label = personName ? `${personName}: ${SHIFT_LABEL[shift]}` : SHIFT_LABEL[shift]
  return (
    <span
      className={`tag tag-${shift}${large ? ' tag-lg' : ''}`}
      style={color ? ({ '--person': color } as React.CSSProperties) : undefined}
      title={label}
      aria-label={label}
    >
      {shift}
    </span>
  )
}
