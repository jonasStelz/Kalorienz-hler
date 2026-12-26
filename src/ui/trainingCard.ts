import { dayTitle, toDay, type Day } from '../core/dates'
import { STRENGTH, weekdayName, weekdayOf, type Session } from '../core/training'
import { startWorkout, trainingState, type TrainingState } from '../data/training'
import { planSportView } from './activityView'
import { h } from './dom'
import { icon, ring, sportIcon } from './icons'
import { open, replace } from './router'
import { tab } from './tabs'
import { trainingView } from './trainingView'
import { workoutView } from './workoutView'

export const sessionTitle = (session: Session, state: TrainingState) => (session.key === STRENGTH && state.routine ? state.routine.name : session.name)

/** "Heute", "Nachholen" or the weekday. */
export function sessionWhen(session: Session, today: Day): string {
  if (session.date < today) return 'Nachholen'
  const title = dayTitle(session.date, today)
  return ['Heute', 'Morgen'].includes(title) ? title : weekdayName(weekdayOf(session.date), 'long')
}

/** Opens what belongs to a session: the workout, or the form of the sport. */
export async function startSession(session: Session, state: TrainingState): Promise<void> {
  if (session.key === STRENGTH && state.routine) {
    const { id } = await startWorkout(state.routine)
    open(() => workoutView(id))
  } else open(() => planSportView(toDay(), session.key, session.name))
}

/** Today's training on the start page. Nothing without a plan. */
export async function trainingCard(today: Day): Promise<HTMLElement | null> {
  const state = await trainingState(today)
  if (!state) return null
  const { running, next, week } = state
  const done = week.filter((session) => session.done).length
  const progress = h('span', { className: 'fast-ring' }, ring(week.length ? done / week.length : 0, 12).element, sportIcon(running ? STRENGTH : next?.key))
  const count = week.length > 0 ? `${done} von ${week.length} diese Woche` : ''
  const text = (title: string, detail: string) => h('button', { type: 'button', className: 'plain-button', onclick: () => replace(tab(1)) }, progress, h('span', {}, h('strong', {}, title), h('small', {}, detail)))
  const go = (label: string, action: () => void) => h('button', { type: 'button', className: 'primary small with-icon', onclick: action }, icon('play'), label)
  if (running) return h('section', { className: 'card training-row' }, text(running.name, 'Training läuft'), go('Weiter', () => open(() => workoutView(running.id))))
  if (!next) return null
  const due = next.date <= today
  return h('section', { className: 'card training-row' }, text(`${sessionWhen(next, today)}: ${sessionTitle(next, state)}`, count),
    due ? go('Start', () => void startSession(next, state)) : h('span', { className: 'next-hint' }, icon('next')))
}

/** Entry to the plan above the sports. */
export async function planTile(day: Day): Promise<HTMLElement> {
  const state = await trainingState()
  const today = toDay()
  const detail = !state ? 'Passend zu deinen Geräten' : state.running ? 'Training läuft' : state.next && day === today ? `${sessionWhen(state.next, today)}: ${sessionTitle(state.next, state)}` : ''
  return h('button', { type: 'button', className: 'card fast-row', onclick: () => open(trainingView) },
    h('span', { className: 'meal-badge activity' }, icon('plan')), h('span', {}, h('strong', {}, state ? 'Fitnessplan' : 'Fitnessplan erstellen'), detail && h('small', {}, detail)), icon('next'))
}
