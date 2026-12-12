import type { Shift } from '../lib/roster'
import { shiftLabel, shiftLetter } from '../lib/shiftTypes'
import { getState, shiftTypesOf } from '../state/store'

interface Props {
  shift: Shift
  color?: string
  personName?: string
  large?: boolean
  /** faded, for people not being painted in paint mode */
  dim?: boolean
}

/**
 * The small coloured letter for a shift. Label, letter and colour follow the
 * household's shift types; the colour arrives through the --shift-* variables
 * set on the app shell, so this only needs the code.
 */
export function ShiftTag({ shift, color, personName, large, dim }: Props) {
  const types = shiftTypesOf(getState())
  const name = shiftLabel(types, shift)
  const label = personName ? `${personName}: ${name}` : name
  return (
    <span
      className={`tag tag-${shift}${large ? ' tag-lg' : ''}${dim ? ' dim' : ''}`}
      style={color ? ({ '--person': color } as React.CSSProperties) : undefined}
      title={label}
      aria-label={label}
    >
      {shiftLetter(types, shift)}
    </span>
  )
}
