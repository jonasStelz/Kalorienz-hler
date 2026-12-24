/** Calendar day in local time as YYYY-MM-DD. Days are strings, so time zones cannot shift them. */
export type Day = string
export type Period = 'day' | 'week' | 'month' | 'year'

const pad = (n: number) => String(n).padStart(2, '0')

export function toDay(time: Date | number = Date.now()): Day {
  const date = new Date(time)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Noon avoids gaps on days when daylight saving time starts at midnight. */
export function fromDay(day: Day): Date {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number]
  return new Date(year, month - 1, date, 12)
}

export function isDay(value: unknown): value is Day {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && toDay(fromDay(value)) === value
}

export function addDays(day: Day, count: number): Day {
  const date = fromDay(day)
  date.setDate(date.getDate() + count)
  return toDay(date)
}

/** First and last day of the period that contains the given day. Weeks start on Monday. */
export function periodRange(period: Period, day: Day): [Day, Day] {
  const date = fromDay(day)
  const year = date.getFullYear()
  const month = date.getMonth()
  switch (period) {
    case 'day': return [day, day]
    case 'week': {
      const monday = addDays(day, -((date.getDay() + 6) % 7))
      return [monday, addDays(monday, 6)]
    }
    case 'month': return [toDay(new Date(year, month, 1, 12)), toDay(new Date(year, month + 1, 0, 12))]
    case 'year': return [`${year}-01-01`, `${year}-12-31`]
  }
}

/** A day inside the previous (-1) or next (1) period. */
export function shiftPeriod(period: Period, day: Day, direction: -1 | 1): Day {
  const [first, last] = periodRange(period, day)
  return direction < 0 ? addDays(first, -1) : addDays(last, 1)
}

export function daysBetween(first: Day, last: Day): Day[] {
  const days: Day[] = []
  for (let day = first; day <= last; day = addDays(day, 1)) days.push(day)
  return days
}

const format = (day: Day, options: Intl.DateTimeFormatOptions) => fromDay(day).toLocaleDateString('de-DE', options)

export function dayTitle(day: Day, today = toDay()): string {
  if (day === today) return 'Heute'
  if (day === addDays(today, -1)) return 'Gestern'
  if (day === addDays(today, 1)) return 'Morgen'
  return format(day, { weekday: 'short', day: 'numeric', month: 'short', year: day.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' })
}

/** Title and second line of a day. Both are short, because buttons stand beside them, and say nothing twice. */
export function dayHeading(day: Day, today = toDay()): [string, string] {
  const title = dayTitle(day, today)
  if (Math.abs(fromDay(day).getTime() - fromDay(today).getTime()) < 1.5 * 86_400_000) return [title, format(day, { day: 'numeric', month: 'long' })]
  const weekday = format(day, { weekday: 'long' })
  return [format(day, { day: 'numeric', month: 'short' }), day.slice(0, 4) === today.slice(0, 4) ? weekday : `${weekday} ${day.slice(0, 4)}`]
}

export function periodTitle(period: Period, day: Day): string {
  const [first, last] = periodRange(period, day)
  switch (period) {
    case 'day': return dayTitle(day)
    case 'week': return `${format(first, { day: 'numeric', month: 'short' })} bis ${format(last, { day: 'numeric', month: 'short', year: 'numeric' })}`
    case 'month': return format(day, { month: 'long', year: 'numeric' })
    case 'year': return day.slice(0, 4)
  }
}
