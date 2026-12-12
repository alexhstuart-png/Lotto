import { describe, expect, it } from 'vitest'
import { visibleEvent, type EventLike } from './visibility'

const base: EventLike = {
  id: 'e1',
  household_id: 'h',
  person_id: 'p1',
  date: '2026-03-02',
  end_date: null,
  start_time: '18:00',
  title: 'Secret dinner',
  note: 'do not read',
  visibility: 'shared',
  owner_id: 'owner',
  created_at: '',
}

describe('visibleEvent', () => {
  it('owner sees everything at every level', () => {
    for (const visibility of ['shared', 'busy', 'private'] as const) {
      const v = visibleEvent({ ...base, visibility }, 'owner')
      expect(v?.title).toBe('Secret dinner')
      expect(v?.note).toBe('do not read')
      expect(v?.editable).toBe(true)
      expect(v?.busy).toBe(false)
      expect(v?.mine).toBe(true)
    }
  })

  it('another member sees a shared plan in full and can edit it', () => {
    const v = visibleEvent(base, 'other')
    expect(v?.title).toBe('Secret dinner')
    expect(v?.editable).toBe(true)
    expect(v?.mine).toBe(false)
  })

  it('another member sees a busy plan as Busy with no title or note, read only', () => {
    const v = visibleEvent({ ...base, visibility: 'busy' }, 'other')
    expect(v).not.toBeNull()
    expect(v?.title).toBe('Busy')
    expect(v?.note).toBeNull()
    expect(v?.busy).toBe(true)
    expect(v?.editable).toBe(false)
    expect(v?.date).toBe('2026-03-02')
    expect(v?.start_time).toBe('18:00')
    expect(v?.person_id).toBe('p1')
    expect(v?.owner_id).toBe('owner')
  })

  it('another member sees nothing of a private plan', () => {
    expect(visibleEvent({ ...base, visibility: 'private' }, 'other')).toBeNull()
  })

  it('a legacy plan with no owner is shared and editable by anyone', () => {
    const v = visibleEvent({ ...base, owner_id: null }, 'other')
    expect(v?.editable).toBe(true)
    expect(v?.mine).toBe(true)
    expect(v?.title).toBe('Secret dinner')
  })

  it('a signed out viewer only gets shared or ownerless plans', () => {
    expect(visibleEvent({ ...base, visibility: 'private' }, null)).toBeNull()
    expect(visibleEvent({ ...base, visibility: 'busy' }, null)?.busy).toBe(true)
    expect(visibleEvent({ ...base, owner_id: null, visibility: 'private' }, null)?.title).toBe('Secret dinner')
  })
})
