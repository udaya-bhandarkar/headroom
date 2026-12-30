import { createContext, useContext, useEffect, useState } from 'react'
import { digitsOf, monthName, monthOf, parseAmount, yearOf, type Freq, type Projection, type Rec, type State, type Tx } from './engine.ts'
import { Stepper } from './ui.tsx'
import { FREQ, LAST } from './figures.ts'

export type Open = { k: 'tx'; id?: string; split?: boolean; date?: string; note?: string } | { k: 'search' } | { k: 'cat'; id?: string } | { k: 'rec'; rec?: Rec; income?: boolean } | { k: 'goal' } | { k: 'import' } | { k: 'opening' }
export type Route = 'today' | 'budget' | 'entries' | 'more' | 'bills' | 'goals' | 'year' | 'account'
/** What the account screen has to say after signing in, signing out or deleting. */
export type News = { failed?: boolean; done?: string }
/** What the entries screen shows: words to match, every month or one, and the entry picked. `open` shows it on a phone. */
export type Look = { text: string; all: boolean; sel?: string; open?: boolean }
export type Ctx = {
  s: State; today: string; sample: boolean
  /** The year being looked at, and the year today falls in. */
  p: Projection; current: Projection
  up: (f: (s: State) => State, msg?: string, undo?: boolean) => void
  open: (d: Open | null) => void
  go: (r: Route) => void
  /** Counted from year 0, as in the engine, so it carries its year. */
  month: number; setMonth: (m: number) => void
  look: Look; setLook: (l: Look) => void
  /** Opens an entry on the entries screen. */
  show: (t: Tx) => void
  replace: (s: State) => void
  /** Clears the budget; resolves with a message if it couldn't. */
  erase: () => Promise<string>
  /** The budget is linked to the account signed in here, so changes reach every device. */
  synced: boolean
  leaveSample: () => void
  news: News; tell: (n: News) => void
}
export const AppCtx = createContext<Ctx>(null!)
export const useApp = () => useContext(AppCtx)

export function useMoney() {
  const { s } = useApp(), d = digitsOf(s.currency)
  const f = (dp: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: s.currency, minimumFractionDigits: dp, maximumFractionDigits: dp })
  const show = (n: number, dp: number) => f(dp).format((Math.round(n) || 0) / 10 ** d)
  return { digits: d, symbol: f(0).formatToParts(0).find(p => p.type === 'currency')!.value,
    /** To the penny, and to the nearest whole unit. */
    m: (n: number) => show(n, d), r: (n: number) => show(Math.round(n / 10 ** d) * 10 ** d, 0),
    parse: (v: string) => v.trim() ? parseAmount(v, d) : 0, str: (n: number) => n ? (n / 10 ** d).toFixed(d).replace(/\.00$/, '') : '' }
}
type Style = Intl.DateTimeFormatOptions
export const fmtDate = (d: string, o: Style = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(d).toLocaleDateString(undefined, { ...o, timeZone: 'UTC' })
/** Adds the year when it isn't this one. */
export const fmtNear = (d: string, today: string, o: Style = { weekday: 'short', day: 'numeric', month: 'short' }) => fmtDate(d, yearOf(d) === yearOf(today) ? o : { ...o, year: 'numeric' })
export const LONG: Style = { day: 'numeric', month: 'long' }

/** The first and last years worth opening: from the earliest record to five years ahead. */
function useYears() {
  const { s, today } = useApp(), first = s.tx.reduce((a, t) => t.date < a ? t.date : a, s.start < today ? s.start : today)
  return [yearOf(first), Math.max(yearOf(today), yearOf(s.start)) + 5]
}
export function MonthStep() {
  const { month, setMonth } = useApp(), [a, b] = useYears()
  return <Stepper unit="month" text={`${monthName(month)} ${Math.floor(month / 12)}`} atStart={month <= a * 12} atEnd={month >= b * 12 + 11} onStep={n => setMonth(month + n)} />
}
export function YearStep() {
  const { month, setMonth, today } = useApp(), [a, b] = useYears(), y = Math.floor(month / 12), now = yearOf(today)
  const to = (n: number) => setMonth(n === now ? monthOf(today) : n * 12 + (n < now ? 11 : 0))
  return <Stepper unit="year" text={String(y)} atStart={y <= a} atEnd={y >= b} onStep={n => to(y + n)} />
}
/** Money text box. Reports every valid keystroke, since iOS may not blur when Save is tapped. */
export function MoneyInput({ value, onChange, label, autoFocus }: { value: number; onChange: (n: number) => void; label: string; autoFocus?: boolean }) {
  const { str, parse, symbol } = useMoney(), [v, setV] = useState(str(value))
  useEffect(() => { if (parse(v) !== value) setV(str(value)) }, [value])
  return <input aria-label={label} className="box" autoFocus={autoFocus} inputMode="decimal" autoComplete="off" placeholder={`${symbol}0`} value={v} onFocus={e => e.target.select()}
    onChange={e => { setV(e.target.value); const n = parse(e.target.value); if (n !== null && n >= 0) onChange(n) }} />
}
/** How often something repeats. "last" is a monthly item on the last working day. */
export type Repeats = { freq: Freq; last?: true }
export function FreqSelect({ value, onChange, never }: { value: Repeats | null; onChange: (v: Repeats | null) => void; never?: boolean }) {
  return <select aria-label="Repeats" className="box" value={value ? value.last ? 'last' : value.freq : ''} onChange={e => { const v = e.target.value; onChange(!v ? null : v === 'last' ? { freq: 'monthly', last: true } : { freq: v as Freq }) }}>
    {never && <option value="">Doesn’t repeat</option>}{Object.entries(FREQ).flatMap(([v, name]) => [<option key={v} value={v}>{name}</option>, ...(v === 'monthly' ? [<option key="last" value="last">{LAST}</option>] : [])])}</select>
}
export function CatSelect({ value, onChange, kind, label = 'Category', className = 'box' }: { value: string; onChange: (v: string) => void; kind: string; label?: string; className?: string }) {
  const { s } = useApp()
  return <select aria-label={label} className={className} value={value} onChange={e => onChange(e.target.value)}>{s.cats.filter(c => c.kind === kind).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
}
