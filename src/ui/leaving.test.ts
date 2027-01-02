import { describe, expect, it } from 'vitest'
import { withGone } from './leaving'

const id = (s: string) => s
const show = (list: string[], gone: { item: string; after?: string }[]) => withGone(list, gone, id).map((x) => (x.gone ? `-${x.item}` : x.item)).join(' ')

describe('withGone', () => {
  it('keeps what was taken out in its old place', () => {
    expect(show(['a', 'c'], [{ item: 'b', after: 'a' }])).toBe('a -b c')
    expect(show(['b', 'c'], [{ item: 'a' }])).toBe('-a b c')
    expect(show(['a', 'b'], [{ item: 'c', after: 'b' }])).toBe('a b -c')
  })
  it('keeps several in order, also when the one before is gone too', () => {
    expect(show(['d'], [{ item: 'a' }, { item: 'b', after: 'a' }, { item: 'c', after: 'b' }])).toBe('-a -b -c d')
    expect(show([], [{ item: 'a' }])).toBe('-a')
  })
  it('changes nothing when nothing left', () => expect(show(['a', 'b'], [])).toBe('a b'))
})
