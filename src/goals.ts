// Savings goals: the one calculation behind Headroom and the Claude connector, which imports this file from Legroom's folder.
// It must not import anything, so that it can be bundled there. Amounts are integers in pence or cents.
// Dates are ISO strings and months are counted from year 0 (2027-01 is 2027 * 12).

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const monthOf = (d: string) => +d.slice(0, 4) * 12 + +d.slice(5, 7) - 1
export const monthKey = (m: number) => `${Math.floor(m / 12)}-${String(m % 12 + 1).padStart(2, '0')}`
const monthYear = (m: number) => `${MONTHS[m % 12]} ${Math.floor(m / 12)}`
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)

/** `amount` a month from one month to another, both included, like 2027-01 to 2027-03. */
export type Period = { from: string; to: string; amount: number }
/** `initial` is the starting amount: saved before tracking began, so it counts towards the target and is not part of any month's plan.
 *  `plan` is what to set aside and when. Months outside its periods are zero. Without one, what is left is spread evenly to the due date. */
export type Goal = { id: string; name: string; target: number; initial: number; start: string; due: string; saves: { id: string; date: string; amount: number }[]; plan?: Period[] }

/** The most periods a plan can have, which keeps a goal well inside the size the server accepts. */
export const PERIODS = 24
/** Checks a plan and returns a clean copy, earliest first. Throws a message that can be shown. */
export function readPlan(x: unknown): Period[] {
  const no = (m: string): never => { throw new Error(m) }, month = (v: unknown) => typeof v === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(v) ? v : no('Give every period a start month and an end month.')
  if (!Array.isArray(x)) return no('A saving plan must be a list of periods.')
  if (x.length > PERIODS) no(`A saving plan can have up to ${PERIODS} periods.`)
  const plan = x.map((p): Period => ({ from: month(p?.from), to: month(p?.to), amount: Number.isSafeInteger(p.amount) && p.amount > 0 && p.amount <= 1e10 ? p.amount : no('Give every period an amount above zero.') })).sort((a, b) => a.from < b.from ? -1 : a.from > b.from ? 1 : 0)
  if (plan.some(p => p.to < p.from)) no('A period can’t end before it starts.')
  if (plan.some((p, i) => i > 0 && p.from <= plan[i - 1].to)) no('Two periods cover the same month. Change their dates so they don’t overlap.')
  return plan
}

/** Whether an entry counts in its month's figures. In the month tracking starts, nothing dated before the start does. Earlier months keep their own record. */
export const counts = (date: string, start: string) => date >= start || monthOf(date) < monthOf(start)
/** A goal as the figures see it: anything saved before tracking starts is part of the starting amount, and nothing was expected before then. */
export function tracked<G extends Goal>(g: G, start: string): G {
  const early = g.saves.filter(x => x.date < start)
  if (g.start >= start && !early.length) return g
  return { ...g, start: g.start >= start ? g.start : g.due < start ? g.due : start, initial: g.initial + sum(early.map(x => x.amount)), saves: g.saves.filter(x => x.date >= start) }
}

export const savedIn = (g: Goal, m: number) => sum(g.saves.filter(x => monthOf(x.date) === m).map(x => x.amount))
export const goalSaved = (g: Goal) => g.initial + sum(g.saves.map(x => x.amount))

/** Where a goal stands. `monthly` is this month's whole amount and `now` is what is left of it to set aside.
 *  `ahead(m)` is the amount for a later month. `gap` is what a plan leaves short (negative) or over by the due date. */
export function goalPlan(g: Goal, today: string) {
  const day = today < g.start ? g.start : today, m = monthOf(day), dueM = monthOf(g.due), saved = goalSaved(g), left = Math.max(0, g.target - saved)
  const thisMonth = savedIn(g, m), before = saved - thisMonth
  if (g.plan?.length) {
    const plan = g.plan, planned = (k: number) => plan.find(p => k >= monthOf(p.from) && k <= monthOf(p.to))?.amount ?? 0
    const between = (a: number, b: number, f = planned) => { let n = 0; for (let k = a; k <= b; k++) n += f(k); return n }
    const first = Math.max(monthOf(plan[0].from), monthOf(g.start)), monthly = Math.min(planned(m), Math.max(0, g.target - before)), now = Math.min(left, Math.max(0, monthly - thisMonth))
    const ahead = (k: number) => k > m ? Math.min(planned(k), Math.max(0, left - now - between(m + 1, k - 1))) : 0
    // What earlier months of the plan missed, less anything extra put in since.
    const shortBy = Math.min(left, Math.max(0, between(first, m - 1, k => planned(k) - savedIn(g, k)) - Math.max(0, thisMonth - planned(m))))
    const gap = saved + (m <= dueM ? Math.max(0, planned(m) - thisMonth) : 0) + between(m + 1, dueM) - g.target
    let next: number | undefined
    for (let k = m + 1; k <= monthOf(plan.at(-1)!.to) && next === undefined; k++) if (ahead(k)) next = k
    const status = left === 0 ? 'done' as const : g.due < day ? 'missed' as const : shortBy ? 'behind' as const : 'on track' as const
    return { saved, left, monthly, now, ahead, dueM, status, expected: Math.min(g.target, saved + shortBy), shortBy, thisMonth, gap, next, begun: m >= first }
  }
  const missed = left > 0 && g.due < day
  const monthly = missed || dueM < m ? 0 : Math.ceil(Math.max(0, g.target - before) / (dueM - m + 1))
  const now = Math.min(left, Math.max(0, monthly - thisMonth))
  const later = dueM > m ? Math.ceil((left - now) / (dueM - m)) : 0
  const ahead = (k: number) => k > m && k <= dueM && !missed ? Math.min(later, Math.max(0, left - now - later * (k - m - 1))) : 0
  const startM = monthOf(g.start), span = dueM - startM + 1
  const expected = g.initial + (g.target - g.initial) * Math.min(1, Math.max(0, m - startM) / span)
  const status = left === 0 ? 'done' as const : missed ? 'missed' as const : saved + 1 < expected ? 'behind' as const : 'on track' as const
  return { saved, left, monthly, now, ahead, dueM, status, expected, shortBy: Math.max(0, Math.round(expected - saved)), thisMonth, gap: undefined, next: undefined, begun: true }
}
export type GoalPlan = ReturnType<typeof goalPlan>

/** What a goal takes out of a month: planned from this month on, and what was really saved before that. */
export function goalIn(g: Goal, q: GoalPlan, m: number, current: number) { return m === current ? q.monthly : m < current ? savedIn(g, m) : q.ahead(m) }

/** A few words on this month. `show` writes an amount. */
export function goalNote(q: GoalPlan, show: (n: number) => string): string {
  if (q.status === 'done') return 'Complete'
  if (q.now) return q.now < q.monthly ? `${show(q.now)} of ${show(q.monthly)} left this month` : `${show(q.monthly)} this month`
  if (q.monthly) return 'Done for this month'
  if (q.next !== undefined) return `${q.begun ? 'Starts again' : 'Starts'} ${monthYear(q.next)}`
  return q.status === 'missed' ? 'Date passed' : 'Plan finished'
}

/** What a goal plans to set aside in a month. Putting money in during the month doesn't change it. A past month is worked out as it stood then. */
export function plannedIn(g: Goal, m: number, today: string): number {
  const current = monthOf(today < g.start ? g.start : today)
  if (m < monthOf(g.start)) return 0
  if (m >= current) { const q = goalPlan(g, today); return m === current ? q.monthly : q.ahead(m) }
  return goalPlan({ ...g, saves: g.saves.filter(x => monthOf(x.date) <= m) }, `${monthKey(m)}-01`).monthly
}
