import type { ReactNode } from 'react'
import { ChartPie, ChevronLeft, CloudAlert, CloudOff, Ellipsis, FlaskConical, List, Plus, Sun } from 'lucide-react'
import { useApp, type Route } from './ctx.tsx'
import { useSync } from './cloud.ts'

const TABS: [Route, string, typeof Sun][] = [['today', 'Today', Sun], ['budget', 'Budget', ChartPie], ['entries', 'Entries', List], ['more', 'More', Ellipsis]]

/** Night above, white sheet below, the same bar on every main screen. `bare` drops the bar while there is no budget yet. */
export function Shell({ tab, hero, children, bare }: { tab: Route; hero: ReactNode; children: ReactNode; bare?: boolean }) {
  const { open, sample, leaveSample } = useApp(), { kind, label } = useSync()
  const items = TABS.map(([to, name, Icon]) => {
    const current = to === tab
    return <a key={to} href={`#${to}`} aria-current={current ? 'page' : undefined} className={`flex h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium lg:h-11 lg:flex-row lg:gap-2 lg:rounded-full lg:px-4 lg:text-base ${current ? 'text-action lg:bg-dusk lg:text-white' : 'text-quiet lg:text-mist'}`}>
      <Icon size={24} strokeWidth={current ? 2.25 : 1.9} aria-hidden className="lg:size-5" />{name}</a>
  })
  const line = 'mb-2 flex min-h-11 items-center gap-2 text-left text-[0.9375rem] text-white'
  return <div className="flex h-dvh flex-col bg-night text-ink">
    <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="shrink-0 px-6 pt-[max(calc(env(safe-area-inset-top)+0.75rem),2.25rem)] pb-12 text-white lg:mx-auto lg:w-full lg:max-w-6xl lg:px-10 lg:pt-8">
        {sample ? <button type="button" onClick={leaveSample} className={line}><FlaskConical size={18} aria-hidden className="shrink-0 text-lamp" /><span>Sample data, set on 17 June 2027. <u>Leave</u></span></button>
          : kind === 'offline' ? <p role="status" className={line}><CloudOff size={18} aria-hidden className="shrink-0 text-lamp" />Offline. Changes are saved here and will sync later.</p>
          : (kind === 'problem' || kind === 'separate') && tab !== 'more' && <a href="#account" className={line}><CloudAlert size={18} aria-hidden className="shrink-0 text-lamp" /><span>{label}. <u>See why</u></span></a>}
        {hero}
      </div>
      <div className="relative -mt-6 flex-1 shrink-0 rounded-t-[1.75rem] bg-sheet px-6 pt-5 pb-10 shadow-sheet lg:mx-auto lg:w-full lg:max-w-6xl lg:px-10 lg:pt-8">{children}</div>
    </main>
    {!bare && <nav aria-label="Main" className="relative z-10 grid shrink-0 grid-cols-5 border-t border-line bg-sheet px-2 pb-[max(env(safe-area-inset-bottom),0.5rem)] lg:order-first lg:mx-auto lg:flex lg:w-full lg:max-w-6xl lg:items-center lg:gap-1 lg:border-0 lg:bg-night lg:px-7 lg:pt-5 lg:pb-0 lg:text-white">
      {items.slice(0, 2)}
      <button type="button" onClick={() => open({ k: 'tx' })} aria-label="Add entry" className="-mt-5 flex size-16 items-center justify-center gap-2 justify-self-center rounded-full bg-action text-white shadow-raised ring-4 ring-sheet transition-transform duration-150 ease-out-strong active:scale-[0.96] lg:order-last lg:mt-0 lg:ml-auto lg:h-12 lg:w-auto lg:bg-white lg:pr-5 lg:pl-4 lg:text-night lg:shadow-none lg:ring-0">
        <Plus size={28} strokeWidth={2.25} aria-hidden className="lg:size-5" /><span className="hidden text-base font-semibold lg:inline">Add entry</span></button>
      {items.slice(2)}
    </nav>}
  </div>
}

/** Top of a screen reached from More. */
export const Back = ({ title, to = 'more' }: { title: string; to?: Route }) =>
  <div className="flex items-center gap-1"><a href={`#${to}`} aria-label="Back" className="-ml-3 flex size-11 items-center justify-center"><ChevronLeft size={26} aria-hidden /></a><h1 className="text-2xl font-semibold tracking-tight">{title}</h1></div>
