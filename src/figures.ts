// What more than one screen says about a budget.
import { activeDay, carry, goalPlan, idx, iso, kindOf, limitFor, monthOf, monthStart, occurrences, pending, savedIn, shift, totals, type Cat, type Freq, type Rec, type State, type Tx } from './engine.ts'

export const FREQ: Record<Freq, string> = { weekly: 'Weekly', fortnightly: 'Every 2 weeks', fourweekly: 'Every 4 weeks', monthly: 'Monthly', quarterly: 'Every 3 months', yearly: 'Yearly' }
export const LAST = 'Last working day of the month'
export const freqName = (r: Pick<Rec, 'freq' | 'last'>) => r.last ? LAST : FREQ[r.freq]
export const total = (a: { amount: number }[]) => a.reduce((n, x) => n + x.amount, 0)
export const lastOf = (m: number) => iso(monthStart(m + 1) - 1)

/** Each repeating item with its next date. */
export function upcoming(s: State, today: string) {
  const day = activeDay(s, today), kind = kindOf(s)
  const all = s.recs.map(rec => {
    const until = shift(rec.start > day ? rec.start : day, 366)
    return { rec, income: kind(rec.cat) === 'income', next: pending(s, rec, until)[0] ?? occurrences(rec, until).find(d => d > day) }
  }).sort((a, b) => (a.next ?? '9') < (b.next ?? '9') ? -1 : 1)
  return { all, bills: all.filter(x => !x.income), pay: all.filter(x => x.income) }
}
export type Due = { date: string; rec: Rec; amount: number; name: string; income: boolean; paid: boolean }
/** Bills and pay between two dates, both the recorded and the still to come. */
export function dues(s: State, from: string, to: string): Due[] {
  const kind = kindOf(s), recs = new Map(s.recs.map(r => [r.id, r]))
  return [...s.tx.flatMap((t): Due[] => { const rec = t.rec && recs.get(t.rec); return rec && t.date >= from && t.date <= to ? [{ date: t.date, rec, amount: t.amount, name: t.note, income: kind(t.cat) === 'income', paid: true }] : [] }),
    ...s.recs.flatMap(rec => pending(s, rec, to).filter(d => d >= from).map(date => ({ date, rec, amount: rec.amount, name: rec.name, income: kind(rec.cat) === 'income', paid: false })))].sort((a, b) => a.date < b.date ? -1 : 1)
}
/** What goals take out of a month: planned from now on, and what was really saved before that. */
export function goalsIn(s: State, month: number, today: string) {
  const day = activeDay(s, today), cur = monthOf(day)
  return s.goals.reduce((n, g) => { const q = goalPlan(g, day); return n + (month === cur ? q.monthly : month < cur ? savedIn(g, month) : month <= q.dueM && q.status !== 'missed' ? q.later : 0) }, 0)
}
export type Line = { c: Cat; limit: number; roll: number; avail: number; spent: number; due: number; free: boolean }
/** `free` has no limit, so it can’t go over. Every spending category in a month: its limit, what it carried in, and what has gone. */
export function budgetLines(s: State, month: number, today: string): Line[] {
  const t = totals(s), cur = monthOf(activeDay(s, today)), due = dues(s, iso(monthStart(month)), lastOf(month)).filter(d => !d.paid)
  return s.cats.filter(c => c.kind === 'expense').map(c => {
    const limit = limitFor(c, month), roll = month <= cur ? carry(s, c, month, t) : 0
    return { c, limit, roll, avail: limit + roll, free: !limit && !roll, spent: t(c.id, month), due: total(due.filter(d => d.rec.cat === c.id)) }
  })
}
export const newest = (list: Tx[]) => list.toReversed().sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0)
export const dayIn = (d: string, m: number) => idx(d) - monthStart(m)
