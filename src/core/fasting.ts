export interface FastingPlan { fastHours: number; eatHours: number }
export interface Fast { id: string; start: number; end: number | null; /** Hours planned when it started. */ goalHours: number }

export const HOUR = 3_600_000
export const DEFAULT_PLAN: FastingPlan = { fastHours: 16, eatHours: 8 }
export const MAX_FAST_HOURS = 72
/** Longer ones are typing errors in the date. */
const MAX_STORED_DAYS = 14

export type FastingState =
  | { phase: 'fasting'; elapsed: number; goalAt: number; reached: boolean; progress: number }
  | { phase: 'eating'; since: number; until: number; over: boolean }
  | { phase: 'idle' }

/** Everything is derived from stored points in time, so closing the app changes nothing. */
export function fastingState(running: Fast | undefined, last: Fast | undefined, plan: FastingPlan, now: number): FastingState {
  if (running) {
    const goalAt = running.start + running.goalHours * HOUR
    const elapsed = Math.max(0, now - running.start)
    return { phase: 'fasting', elapsed, goalAt, reached: now >= goalAt, progress: Math.min(1, elapsed / (running.goalHours * HOUR)) }
  }
  // Long after the last fast an eating window says nothing any more.
  if (last?.end != null && now - last.end < 24 * HOUR) {
    const until = last.end + plan.eatHours * HOUR
    return { phase: 'eating', since: last.end, until, over: now >= until }
  }
  return { phase: 'idle' }
}

/** Returns the reason why a fast cannot be stored, or null. */
export function checkFast(fast: Fast, others: Fast[], now: number): string | null {
  if (!Number.isFinite(fast.start) || (fast.end !== null && !Number.isFinite(fast.end))) return 'Bitte Datum und Uhrzeit vollständig angeben.'
  if (fast.start > now || (fast.end ?? 0) > now) return 'Der Zeitpunkt liegt in der Zukunft.'
  if (fast.end !== null && fast.end <= fast.start) return 'Das Ende muss nach dem Beginn liegen.'
  if (fast.start < 0 || (fast.end ?? now) - fast.start > MAX_STORED_DAYS * 24 * HOUR) return `Bitte das Datum prüfen, das wären mehr als ${MAX_STORED_DAYS} Tage.`
  const end = fast.end ?? Infinity
  if (others.some((other) => other.id !== fast.id && fast.start < (other.end ?? Infinity) && other.start < end))
    return 'Der Zeitraum überschneidet sich mit einem anderen Fasten.'
  return null
}

export function formatDuration(milliseconds: number, withSeconds = false): string {
  const seconds = Math.floor(Math.max(0, milliseconds) / 1000)
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (!withSeconds) return `${h} h ${String(m).padStart(2, '0')} min`
  return [h, m, seconds % 60].map((n) => String(n).padStart(2, '0')).join(':')
}
