import type { ReactNode } from 'react'
import { CalendarDays, ChartLine, ChartPie, ChevronLeft, CloudAlert, CloudOff, Ellipsis, List, Plus, Search, Sun, Target, UserRound } from 'lucide-react'
import { activeDay, isEveryday, monthName, monthOf } from './engine.ts'
import { useApp, useMoney, type Route } from './ctx.tsx'
import { Bar, Mark, Sheet, useWide } from './ui.tsx'
import { budgetLines, dues, lastOf } from './figures.ts'
import { useSync } from './cloud.ts'
import { Profile } from './profile.tsx'

const MAIN: [Route, string, typeof Sun][] = [['today', 'Today', Sun], ['entries', 'Entries', List], ['budget', 'Budget', ChartPie], ['bills', 'Bills', CalendarDays], ['goals', 'Goals', Target], ['year', 'Year', ChartLine]]
const PHONE: [Route, string, typeof Sun][] = [MAIN[0], MAIN[2], MAIN[1], ['more', 'More', Ellipsis]]

function Side({ tab }: { tab: Route }) {
  const { s, today, open } = useApp(), { r } = useMoney(), day = activeDay(s, today), month = monthOf(day)
  const due = dues(s, day, lastOf(month)).filter(d => !d.paid && !d.income).length
  const count: Partial<Record<Route, string | number>> = { entries: s.tx.filter(t => monthOf(t.date) === month).length || '', bills: due ? `${due} due` : '', goals: s.goals.length || '' }
  const lines = tab === 'budget' || tab === 'year' ? [] : budgetLines(s, month, today).filter(x => isEveryday(x.c) && !x.free)
  const item = ([to, name, Icon]: typeof MAIN[0]) => <a key={to} href={`#${to}`} aria-current={to === tab ? 'page' : undefined} className={`flex h-8.5 shrink-0 items-center whitespace-nowrap gap-2.5 rounded-lg px-2.5 ${to === tab ? 'bg-[#dfe3ec] font-semibold' : 'hover:bg-[#e6e9f0]'}`}>
    <Icon size={17} strokeWidth={1.8} aria-hidden /><span className="flex-1">{name}</span><span className="text-[0.8125rem] font-normal text-quiet">{count[to]}</span></a>
  return <nav aria-label="Main" className="hidden w-59 shrink-0 flex-col gap-0.5 overflow-y-auto bg-side px-3 py-4.5 lg:flex">
    <div className="flex items-center gap-2 px-2.5 pb-3.5"><Mark className="size-5.5 shrink-0 rounded-md" /><b className="text-[1.0625rem] tracking-tight">Headroom</b></div>
    <button type="button" onClick={() => open({ k: 'search' })} className="mb-2.5 flex h-9 shrink-0 items-center gap-2 rounded-lg border border-edge bg-white px-2.5 text-left text-quiet"><Search size={16} aria-hidden /><span className="min-w-0 truncate flex-1">Search or jump to</span><span className="key">⌘K</span></button>
    {MAIN.map(item)}
    {/* Rows give up their spare height so nothing scrolls. In a very short window, rows that still don't fit wrap out of sight. */}
    {lines.length > 0 && <h2 className="mx-2.5 mt-4 mb-1 shrink-0 text-[0.8125rem] font-semibold text-quiet">{monthName(month)} budget</h2>}
    <div className="mb-1 flex min-h-0 flex-1 flex-col flex-wrap content-start overflow-clip">{lines.map(({ c, avail, spent }) =>
      <a key={c.id} href="#budget" className="flex max-h-11 w-full grow basis-7.5 flex-col justify-center rounded-lg px-2.5 text-[0.8125rem] leading-4.5 hover:bg-[#e6e9f0]"><span className="mb-1 flex justify-between gap-2"><span className="truncate">{c.name}</span><span className={`shrink-0 ${spent > avail ? 'text-warn' : 'text-quiet'}`}>{r(Math.abs(avail - spent))} {spent > avail ? 'over' : 'left'}</span></span><Bar value={spent} max={avail} /></a>)}</div>
    {item(['account', 'Account and settings', UserRound])}
  </nav>
}

/** The first figure is the one the screen is about. */
export type Figure = [name: string, value: string, tone?: 'warn']
export const Figures = ({ list, children }: { list: Figure[]; children?: ReactNode }) =>
  <section aria-label="Key figures" className="grid shrink-0 grid-cols-2 gap-x-9 gap-y-3 border-b border-line px-5 pt-2 pb-4.5 lg:flex lg:flex-wrap lg:items-end lg:px-6">{list.map(([name, value, tone], i) =>
    <div key={name} className={i ? '' : 'max-lg:col-span-2'}><p className="text-sm text-quiet lg:text-[0.8125rem]">{name}</p><p className={`leading-[1.15] tracking-[-0.03em] ${tone ? 'text-warn' : i ? '' : 'text-action'} ${i ? 'text-2xl font-semibold lg:text-[2.125rem]' : 'text-5xl font-[650] lg:text-[2.125rem]'}`}>{value}</p></div>)}{children}</section>

/** The New entry button, for the top right of a screen. On a phone it is the plus in the bar below. */
export const NewEntry = () => { const { open } = useApp(); return <button type="button" onClick={() => open({ k: 'tx' })} className="btn main max-lg:hidden">New entry <span className="key">N</span></button> }

/** Sidebar, work and details on a laptop. On a phone the sidebar is a bar at the bottom, and details open in a sheet when `sheet` is on.
 *  `bare` drops the navigation while there is no budget yet. */
export function Shell({ tab, title, mid, actions, children, aside, label = 'Details', sheet, onClose, bare }: {
  tab: Route; title: string; mid?: ReactNode; actions?: ReactNode; children: ReactNode; aside?: ReactNode; label?: string; sheet?: boolean; onClose?: () => void; bare?: boolean
}) {
  const { open } = useApp(), { kind, label: sync } = useSync(), wide = useWide()
  const phone = PHONE.map(([to, name, Icon]) => { const on = to === tab || to === 'more' && !PHONE.some(x => x[0] === tab); return <a key={to} href={`#${to}`} aria-current={on ? 'page' : undefined} className={`flex h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium ${on ? 'text-action' : 'text-quiet'}`}><Icon size={23} strokeWidth={on ? 2.2 : 1.8} aria-hidden />{name}</a> })
  const strip = 'flex min-h-10 shrink-0 items-center gap-2 border-b border-[#f0dcae] bg-[#fff6df] px-5 text-left text-sm lg:px-6'
  // Across the whole window on a laptop. On a phone it scrolls away with the page.
  const top = <>
      {kind === 'offline' ? <p role="status" className={strip}><CloudOff size={16} aria-hidden className="shrink-0" />Offline. Changes are saved here and will sync later.</p>
        : (kind === 'problem' || kind === 'separate') && tab !== 'account' && <a href="#account" className={strip}><CloudAlert size={16} aria-hidden className="shrink-0" /><span>{sync}. <u>See why</u></span></a>}
      <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 px-5 pt-3 pb-2.5 lg:min-h-16 lg:px-6 lg:py-3">
        {(bare || !wide && !PHONE.some(x => x[0] === tab)) && <a href={bare ? '#today' : '#more'} aria-label="Back" className="-mr-1 -ml-3 flex size-11 items-center justify-center"><ChevronLeft size={24} aria-hidden /></a>}
        <h1 className="text-[1.375rem] font-semibold tracking-tight">{title}</h1>{mid}<span className="flex-1" />{actions}{!bare && (wide || tab === 'today' || tab === 'more') && <Profile tab={tab} />}</header></>
  return <div className="flex h-dvh flex-col lg:flex-row">
    <div aria-hidden className="h-[env(safe-area-inset-top)] shrink-0 bg-action lg:hidden" />
    {!bare && wide && <Side tab={tab} />}
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">{wide && top}<div className="flex min-h-0 flex-1">
    <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain">
      {!wide && top}
      {children}
    </main>
    {aside && (wide ? <aside aria-label={label} className="w-73 shrink-0 overflow-y-auto border-t border-l border-line bg-panel px-5.5 py-5">{aside}</aside> : sheet && <Sheet title={label} onClose={onClose!}>{aside}</Sheet>)}
    </div></div>
    {!bare && !wide && <nav aria-label="Main" className="relative z-10 grid shrink-0 grid-cols-5 border-t border-line bg-white px-2 pb-[max(env(safe-area-inset-bottom),0.25rem)]">
      {phone.slice(0, 2)}
      <button type="button" onClick={() => open({ k: 'tx' })} aria-label="New entry" className="-mt-4 flex size-15 items-center justify-center justify-self-center rounded-full bg-action text-white shadow-raised ring-4 ring-white transition-transform duration-150 active:scale-[0.96]"><Plus size={27} strokeWidth={2.2} aria-hidden /></button>
      {phone.slice(2)}</nav>}
  </div>
}
