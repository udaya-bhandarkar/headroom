// Shared pieces, following the dashboard-design skill's patterns.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { DIM, localToday, validDate } from './engine.ts'
import { fmtDate } from './ctx.tsx'

const ICON = {
  today: 'M8 2.5v1.5M8 12v1.5M2.5 8H4M12 8h1.5M4.1 4.1l1 1M10.9 10.9l1 1M11.9 4.1l-1 1M5.1 10.9l-1 1M8 5.6a2.4 2.4 0 100 4.8 2.4 2.4 0 000-4.8',
  year: 'M2.5 12.5l3.5-4 2.5 2 5-6.5M2.5 14h11', budget: 'M2.5 4.5h11M2.5 8h7M2.5 11.5h9', transactions: 'M5 3v10M5 13l-2-2M5 13l2-2M11 13V3M11 3L9 5M11 3l2 2',
  recurring: 'M3 7a5 5 0 018.8-2.2L13.5 6.500M13.500 3v3.500H10M13 9a5 5 0 01-8.800 2.200L2.500 9.500M2.500 13V9.500H6', goals: 'M4 14V2.500M4 3h8.500l-2 2.750 2 2.750H4',
  review: 'M3 13V8.500M6.300 13V4M9.700 13V7M13 13V2.500', import: 'M8 2.500v7.500M8 10L5 7M8 10l3-3M3 13.500h10', settings: 'M2.500 5h6M12 5h1.500M2.500 11H4M7.500 11h6M10.250 3.250a1.750 1.750 0 100 3.500 1.750 1.750 0 000-3.500M5.750 9.250a1.750 1.750 0 100 3.500 1.750 1.750 0 000-3.500',
  add: 'M8 3v10M3 8h10', more: 'M3 3h3.500v3.500H3zM9.500 3H13v3.500H9.500zM3 9.500h3.500V13H3zM9.500 9.500H13V13H9.500z', left: 'M10 3.500L5.500 8l4.500 4.500', right: 'M6 3.500L10.500 8 6 12.500',
}
export type IconName = keyof typeof ICON
export const Icon = ({ n, size = 16 }: { n: IconName; size?: number }) =>
  <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"><path d={ICON[n]} /></svg>

/** One tooltip for the whole app: anything with data-tip. Shows on hover, tap and focus; hides on scroll and Escape. */
export function Tooltip() {
  const [t, setT] = useState<{ text: string; x: number; y: number; below: boolean } | null>(null), ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const show = (e: Event) => {
      const el = (e.target as Element).closest?.<HTMLElement>('[data-tip]')
      if (!el || e.type === 'focusin' && !el.matches(':focus-visible')) return setT(null)
      const b = el.getBoundingClientRect(), below = b.top < 80
      setT({ text: el.dataset.tip!, x: b.left + b.width / 2, y: below ? b.bottom + 8 : b.top - 8, below })
    }
    const hide = () => setT(null), key = (e: KeyboardEvent) => { if (e.key === 'Escape') hide() }
    document.addEventListener('pointerover', show); document.addEventListener('focusin', show); document.addEventListener('focusout', hide)
    addEventListener('scroll', hide, true); addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerover', show); document.removeEventListener('focusin', show); document.removeEventListener('focusout', hide); removeEventListener('scroll', hide, true); removeEventListener('keydown', key) }
  }, [])
  // popover puts it in the top layer, above open dialogs.
  useEffect(() => {
    const el = ref.current!
    if (!t) { if (el.matches(':popover-open')) el.hidePopover(); return }
    if (!el.matches(':popover-open')) el.showPopover()
    const w = el.offsetWidth
    el.style.left = `${Math.min(innerWidth - w - 8, Math.max(8, t.x - w / 2))}px`
    el.style.top = `${t.below ? t.y : t.y - el.offsetHeight}px`
  }, [t])
  return <div ref={ref} popover="manual" className="tooltip" role="tooltip">{t?.text}</div>
}
export const Info = ({ children }: { children: string }) => <button type="button" className="info" data-tip={children} aria-label={children}>?</button>

/** Target tile: value, goal and what is left, with a tick bar. No bar when there is no target. */
export function Tile({ label, right, value, of, pct, mark, left, end, tone = '', tip }: { label: string; right?: string; value: string; of?: string; pct?: number; mark?: number; left?: ReactNode; end?: ReactNode; tone?: string; tip?: string }) {
  return <section className={`tile ${tone}`}><div className="tlabel"><h2>{label}{tip && <Info>{tip}</Info>}</h2>{right && <span>{right}</span>}</div>
    <div className="tcard"><p className="tnum"><b>{value}</b>{of && <span>{of}</span>}</p>
      {pct !== undefined && <div className="ticks"><i style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />{mark !== undefined && <em style={{ left: `${mark}%` }} />}</div>}
      <p className="tfoot"><span>{left}</span><b>{end}</b></p></div></section>
}
export type Stat = { label: string; value: string; sub?: string; bad?: boolean; tip?: string }
export const Stats = ({ items }: { items: Stat[] }) => <dl className="stats">{items.map(x => <div key={x.label}><dt>{x.label}{x.tip && <Info>{x.tip}</Info>}</dt><dd className={x.bad ? 'bad' : ''}>{x.value}</dd>{x.sub && <dd className="sub">{x.sub}</dd>}</div>)}</dl>
export const Card = ({ title, side, children, className = '' }: { title: string; side?: ReactNode; children: ReactNode; className?: string }) =>
  <section className={`card ${className}`}><header><h2>{title}</h2>{side}</header>{children}</section>

/** Date field with a calm month calendar instead of the browser's own. */
export function DateField({ id, value, onChange, min = '2020-01-01', max = '2060-12-31', label, optional }: { id: string; value: string; onChange: (v: string) => void; min?: string; max?: string; label: string; optional?: boolean }) {
  const pop = useRef<HTMLDivElement>(null), btn = useRef<HTMLButtonElement>(null), seed = validDate(value) ? value : localToday() < min ? min : localToday() > max ? max : localToday()
  const [ym, setYm] = useState([+seed.slice(0, 4), +seed.slice(5, 7) - 1]), [y, m] = ym
  const days = m === 1 && new Date(Date.UTC(y, 2, 0)).getUTCDate() === 29 ? 29 : DIM[m], lead = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7
  const at = (d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const step = (n: number) => { const t = y * 12 + m + n; setYm([Math.floor(t / 12), t % 12]) }
  const pick = (v: string) => { onChange(v); pop.current!.hidePopover(); btn.current!.focus() }
  const open = () => {
    setYm([+seed.slice(0, 4), +seed.slice(5, 7) - 1]); const p = pop.current!, b = btn.current!.getBoundingClientRect(); p.showPopover()
    if (innerWidth > 600) { p.style.left = `${Math.min(innerWidth - 300, Math.max(8, b.left))}px`; p.style.top = `${b.bottom + 356 > innerHeight ? Math.max(8, b.top - 352) : b.bottom + 6}px` } else p.style.left = p.style.top = ''
    setTimeout(() => (p.querySelector<HTMLElement>('[aria-pressed=true]') ?? p.querySelector<HTMLElement>('.cal button:enabled'))?.focus())
  }
  const move = (e: React.KeyboardEvent) => {
    const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], d = +((e.target as HTMLElement).dataset.d ?? 0)
    if (!n || !d) return
    e.preventDefault(); const to = d + n
    if (to >= 1 && to <= days) return pop.current!.querySelector<HTMLElement>(`[data-d="${to}"]`)?.focus()
    const prev = new Date(Date.UTC(y, m, 0)).getUTCDate(), goal = to < 1 ? prev + to : to - days
    step(to < 1 ? -1 : 1); setTimeout(() => pop.current!.querySelector<HTMLElement>(`[data-d="${goal}"]`)?.focus())
  }
  return <div className="field"><span id={`${id}-l`}>{label}</span>
    <button type="button" id={id} ref={btn} className="date" aria-labelledby={`${id}-l ${id}`} aria-haspopup="dialog" onClick={open}>{validDate(value) ? fmtDate(value, { day: 'numeric', month: 'short', year: 'numeric' }) : optional ? 'None' : 'Choose'}</button>
    <div ref={pop} popover="auto" className="calpop" role="dialog" aria-label={label} onKeyDown={move}>
      <div className="calhead"><button type="button" className="icon" aria-label="Previous month" onClick={() => step(-1)}><Icon n="left" /></button><b aria-live="polite">{fmtDate(at(1), { month: 'long', year: 'numeric' })}</b><button type="button" className="icon" aria-label="Next month" onClick={() => step(1)}><Icon n="right" /></button></div>
      <div className="cal">{[4, 5, 6, 7, 8, 9, 10].map(d => <span key={d}>{fmtDate(`2027-01-${String(d).padStart(2, '0')}`, { weekday: 'narrow' })}</span>)}
        {Array.from({ length: days }, (_, i) => { const v = at(i + 1); return <button type="button" key={v} data-d={i + 1} style={i ? undefined : { gridColumnStart: lead + 1 }} disabled={v < min || v > max} className={v === localToday() ? 'is-today' : ''} aria-pressed={v === value} aria-label={fmtDate(v, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} onClick={() => pick(v)}>{i + 1}</button> })}</div>
      {optional && value && <button type="button" className="clear" onClick={() => pick('')}>Remove date</button>}
    </div></div>
}
