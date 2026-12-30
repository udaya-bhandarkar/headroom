import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './ui.tsx'
import { digitsOf, monthName, monthOf, MONTHS, parseAmount, yearOf, type Goal, type Projection, type Rec, type State } from './engine.ts'

export type Dialog =
  | { k: 'tx'; id?: string; date?: string } | { k: 'day'; date: string } | { k: 'cat'; id?: string }
  | { k: 'rec'; rec?: Rec } | { k: 'goal'; goal?: Goal } | { k: 'save'; goal: Goal } | { k: 'import' } | { k: 'settings' } | { k: 'more' } | { k: 'account'; failed?: boolean; done?: string }
export type Route = 'today' | 'year' | 'budget' | 'transactions' | 'recurring' | 'goals' | 'review'
export type Ctx = {
  s: State; today: string; sample: boolean
  /** The year being looked at, and the year today falls in. */
  p: Projection; current: Projection
  up: (f: (s: State) => State, msg?: string, undo?: boolean) => void
  open: (d: Dialog | null) => void
  go: (r: Route) => void
  /** Counted from year 0, as in the engine, so it carries its year. */
  month: number; setMonth: (m: number) => void
  replace: (s: State) => void
  /** Clears the ledger; resolves with a message if it couldn't. */
  erase: () => Promise<string>
  /** The ledger is linked to the account signed in here, so changes reach every device. */
  synced: boolean
}
export const AppCtx = createContext<Ctx>(null!)
export const useApp = () => useContext(AppCtx)

export function useMoney() {
  const { s } = useApp(), d = digitsOf(s.currency)
  const f = (n: number, dp: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: s.currency, minimumFractionDigits: dp, maximumFractionDigits: dp }).format((Math.round(n) || 0) / 10 ** d)
  return { m: (n: number) => f(n, d), r: (n: number) => { const u = 10 ** d, v = Math.round(n); return v && Math.abs(v) < u ? f(v, d) : f(Math.trunc(v / u) * u, 0) } /* whole units, cut not rounded up */, parse: (v: string) => v.trim() ? parseAmount(v, d) : 0, str: (n: number) => n ? (n / 10 ** d).toFixed(d).replace(/\.00$/, '') : '' }
}
export const fmtDate = (d: string, o: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  new Date(d).toLocaleDateString(undefined, { ...o, timeZone: 'UTC' })
/** Adds the year when it isn't this one. */
export const fmtNear = (d: string, today: string, o: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  fmtDate(d, yearOf(d) === yearOf(today) ? o : { ...o, year: 'numeric' })

export function Modal({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), { open } = useApp()
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  return <dialog ref={ref} className={wide ? 'wide' : ''} aria-labelledby="dlg" onCancel={e => { e.preventDefault(); open(null) }}
    onMouseDown={e => { if (e.target === ref.current) open(null) }}>
    <div className="sheet">
      <header><h2 id="dlg">{title}</h2><button className="icon" aria-label="Close" onClick={() => open(null)}>
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 3l12 12M15 3L3 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></button></header>
      {children}
    </div>
  </dialog>
}
/** The first and last years worth opening: from the earliest record to five years ahead. */
function useYears() {
  const { s, today } = useApp(), first = s.tx.reduce((a, t) => t.date < a ? t.date : a, s.start < today ? s.start : today)
  return [yearOf(first), Math.max(yearOf(today), yearOf(s.start)) + 5]
}
function Step({ label, on, off, icon }: { label: string; on: () => void; off: boolean; icon: 'left' | 'right' }) {
  return <button className="icon" aria-label={label} disabled={off} onClick={on}><Icon n={icon} /></button>
}
export function MonthPick() {
  const { month, setMonth } = useApp(), [a, b] = useYears(), y = Math.floor(month / 12)
  return <div className="monthpick">
    <Step label="Previous month" icon="left" off={month <= a * 12} on={() => setMonth(month - 1)} />
    <select id="month" aria-label="Month" value={month} onChange={e => setMonth(+e.target.value)}>{MONTHS.map((_, i) => <option key={i} value={y * 12 + i}>{monthName(i)} {y}</option>)}</select>
    <Step label="Next month" icon="right" off={month >= b * 12 + 11} on={() => setMonth(month + 1)} />
  </div>
}
export function YearPick() {
  const { month, setMonth, today } = useApp(), [a, b] = useYears(), y = Math.floor(month / 12)
  const to = (n: number) => setMonth(n === yearOf(today) ? monthOf(today) : n * 12 + (n < yearOf(today) ? 11 : 0))
  return <div className="monthpick"><Step label="Previous year" icon="left" off={y <= a} on={() => to(y - 1)} /><b aria-live="polite">{y}</b><Step label="Next year" icon="right" off={y >= b} on={() => to(y + 1)} /></div>
}
/** Money text box. Reports on blur, or on every valid keystroke with `live` (forms: iOS may not blur when Save is tapped). */
export function MoneyInput({ value, onCommit, label, id, live }: { live?: boolean; value: number; onCommit: (n: number) => void; label: string; id: string }) {
  const { str, parse } = useMoney(), [v, setV] = useState(str(value))
  useEffect(() => { if (parse(v) !== value) setV(str(value)) }, [value])
  const commit = () => { const n = parse(v); if (n === null || n < 0) setV(str(value)); else { setV(str(n)); if (n !== value) onCommit(n) } }
  return <input id={id} aria-label={label} className="money" inputMode="decimal" placeholder="0" value={v} onChange={e => { setV(e.target.value); const n = parse(e.target.value); if (live && n !== null && n >= 0) onCommit(n) }} onBlur={commit}
    onFocus={e => e.target.select()} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}
export function CatSelect({ value, onChange, id, kind, label = 'Category' }: { value: string; onChange: (v: string) => void; id: string; kind?: string; label?: string }) {
  const { s } = useApp(), opts = (k: string) => s.cats.filter(c => c.kind === k).map(c => <option key={c.id} value={c.id}>{c.name}</option>)
  return <select id={id} aria-label={label} value={value} onChange={e => onChange(e.target.value)}>
    {kind !== 'income' && <optgroup label="Spending">{opts('expense')}</optgroup>}{kind !== 'expense' && <optgroup label="Income">{opts('income')}</optgroup>}
  </select>
}
