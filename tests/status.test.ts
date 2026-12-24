import { describe, expect, it } from 'vitest'
import { daysInGoal, runs, smoothPath, streak, type CurvePoint } from '../src/core/status'

const today = '2026-12-24'

describe('streak', () => {
  it('counts back from today', () => expect(streak(new Set(['2026-12-24', '2026-12-23', '2026-12-22', '2026-12-20']), today)).toBe(3))
  it('is not broken while today is still empty', () => expect(streak(new Set(['2026-12-23', '2026-12-22']), today)).toBe(2))
  it('is zero after a missed day', () => expect(streak(new Set(['2026-12-22']), today)).toBe(0))
  it('crosses a year', () => expect(streak(new Set(['2027-01-01', '2026-12-31']), '2027-01-01')).toBe(2))
})

describe('daysInGoal', () => {
  const point = (day: string, kcal: number | null, partial = false, goal: number | null = 2000): CurvePoint => ({ day, kcal, partial, goal })
  it('accepts 85 to 105 percent', () =>
    expect(daysInGoal([point('2026-12-19', 1699), point('2026-12-20', 1700), point('2026-12-21', 2100), point('2026-12-22', 2101)], today)).toEqual({ met: 2, of: 4 }))
  it('leaves out days without entries, with unknown energy or without a goal', () =>
    expect(daysInGoal([point('2026-12-20', null), point('2026-12-21', 2000, true), point('2026-12-22', 2000, false, null)], today)).toEqual({ met: 0, of: 0 }))
  it('does not count today against the person', () => {
    expect(daysInGoal([point(today, 500)], today)).toEqual({ met: 0, of: 0 })
    expect(daysInGoal([point(today, 1900)], today)).toEqual({ met: 1, of: 1 })
  })
})

describe('curve', () => {
  it('splits at days without entries', () => expect(runs([null, 1, 2, null, 0, null])).toEqual([[1, 2], [4, 4]]))
  it('stays between its points', () => {
    const ys = [...smoothPath([[0, 10], [10, 10], [20, 50], [30, 50]]).matchAll(/[\d.]+ ([\d.]+)/g)].map((match) => Number(match[1]))
    expect(Math.min(...ys)).toBe(10)
    expect(Math.max(...ys)).toBe(50)
  })
  it('handles a single point', () => expect(smoothPath([[5, 5]])).toBe('M5 5'))
})
