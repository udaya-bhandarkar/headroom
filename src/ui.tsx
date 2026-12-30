// The visual pieces every screen shares. None of them know about the budget itself.
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import {
  Banknote, ChevronLeft, ChevronRight, Coins, Gift, HeartPulse, House, Plane, Shapes, ShoppingBag, ShoppingBasket, Tag, Ticket, TrainFront, Tv, Utensils, X, Zap,
} from 'lucide-react'
import { BRANDS, brandOf } from './brands.ts'
import logos from './logos.webp'

const LOOK: Record<string, [typeof Tag, string]> = {
  housing: [House, '#23356e'], utilities: [Zap, '#8a6200'], groceries: [ShoppingBasket, '#2b7f4c'], eating: [Utensils, '#c2551c'],
  transport: [TrainFront, '#2f5bea'], shopping: [ShoppingBag, '#a8328a'], health: [HeartPulse, '#0f7c86'], fun: [Ticket, '#7a4fd0'],
  subs: [Tv, '#5b6070'], travel: [Plane, '#3a6f8f'], gifts: [Gift, '#b03a2a'], other: [Shapes, '#7a6a35'], salary: [Banknote, '#23683f'], otherinc: [Coins, '#23683f'],
}
const lookOf = (cat: string) => LOOK[cat] ?? [Tag, '#4d5b9e']
export const Dot = ({ cat }: { cat: string }) => <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: lookOf(cat)[1] }} />

const COLS = 16, ROWS = Math.ceil(BRANDS.length / COLS)
/** The shop's logo when the name is one we know, otherwise its category's picture. */
export function Logo({ note, cat, className = 'size-7 rounded-md' }: { note: string; cat: string; className?: string }) {
  const b = brandOf(note), [Icon, color] = lookOf(cat)
  return b ? <span aria-hidden className={`block shrink-0 shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)] ${className}`} style={{ background: `url(${logos}) ${b.at % COLS / (COLS - 1) * 100}% ${Math.floor(b.at / COLS) / (ROWS - 1) * 100}% / ${COLS * 100}% ${ROWS * 100}%` }} />
    : <span aria-hidden className={`flex shrink-0 items-center justify-center text-white ${className}`} style={{ background: color }}><Icon className="size-[58%]" /></span>
}

/** The space between what is spent and the limit above it. */
export const Mark = ({ className }: { className?: string }) =>
  <svg viewBox="0 0 1024 1024" className={className} aria-hidden><rect width="1024" height="1024" fill="#2149c4" /><rect x="232" y="236" width="560" height="104" rx="52" fill="#ffc46b" /><path d="M232 788V716a280 280 0 0 1 560 0v72Z" fill="#fff" /></svg>

const LAPTOP = matchMedia('(min-width: 1024px)')
/** Room for the sidebar and the details panel. Without it, details open in a sheet. */
export const useWide = () => useSyncExternalStore(f => { LAPTOP.addEventListener('change', f); return () => LAPTOP.removeEventListener('change', f) }, () => LAPTOP.matches)

/** A label between a pair of arrows. */
export function Stepper({ text, unit, onStep, atStart, atEnd }: { text: string; unit: string; onStep: (n: number) => void; atStart?: boolean; atEnd?: boolean }) {
  const arrow = 'flex size-11 items-center justify-center rounded-lg hover:bg-side disabled:opacity-30 lg:size-8'
  return <div className="-ml-2.5 flex items-center lg:ml-0">
    <button type="button" aria-label={`Previous ${unit}`} disabled={atStart} onClick={() => onStep(-1)} className={arrow}><ChevronLeft size={18} aria-hidden /></button>
    <p aria-live="polite" className="font-medium">{text}</p>
    <button type="button" aria-label={`Next ${unit}`} disabled={atEnd} onClick={() => onStep(1)} className={arrow}><ChevronRight size={18} aria-hidden /></button>
  </div>
}

/** One line of a list. With `onFile` a click chooses a file; with neither handler it is plain text. */
export function Row({ lead, title, detail, value, chevron, danger, onClick, onFile, accept }: {
  lead?: ReactNode; title: string; detail?: ReactNode; value?: ReactNode; chevron?: boolean; danger?: boolean; onClick?: () => void; onFile?: (f: File) => void; accept?: string
}) {
  const inside = <>{lead}<span className={`min-w-0 flex-1 font-medium break-words ${danger ? 'text-warn' : ''}`}>{title}{detail && <span className="block text-sm font-normal text-quiet">{detail}</span>}</span>
    <span className="flex shrink-0 items-center gap-1 font-medium">{value}{chevron && <ChevronRight size={18} aria-hidden className="text-quiet" />}</span></>
  const look = 'flex min-h-14 w-full items-center gap-3 rounded-md py-2 text-left lg:min-h-12'
  return <li className="border-b border-line">{onClick ? <button type="button" onClick={onClick} className={`${look} hover:text-action`}>{inside}</button>
    : onFile ? <label className={`${look} hover:text-action has-[:focus-visible]:outline-2`}>{inside}<input type="file" accept={accept} className="sr-only" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} /></label>
    : <div className={look}>{inside}</div>}</li>
}
/** `mark` is where an even pace would be. */
export const Bar = ({ value, max, mark, thick }: { value: number; max: number; mark?: number; thick?: boolean }) =>
  <span className={`relative block rounded-full bg-track ${thick ? 'h-2.5' : 'h-1.5'}`}><span className={`block h-full rounded-full transition-[width] duration-300 ${value > max ? 'bg-warn' : 'bg-action'}`} style={{ width: `${max > 0 ? Math.min(100, Math.max(0, value) / max * 100) : value > 0 ? 100 : 0}%` }} />
    {mark !== undefined && max > 0 && <span aria-hidden className="absolute -inset-y-1.5 w-0.5 bg-ink" style={{ left: `${Math.min(100, mark / max * 100)}%` }} />}</span>
export const H2 = ({ children, side }: { children: ReactNode; side?: ReactNode }) =>
  <div className="flex items-baseline justify-between gap-4 pb-1"><h2 className="text-[1.0625rem] font-semibold tracking-tight">{children}</h2>{side && <span className="text-sm text-quiet">{side}</span>}</div>
export const Empty = ({ title, action, children }: { title: string; action?: ReactNode; children?: ReactNode }) =>
  <div className="mx-auto flex max-w-sm flex-col items-center px-5 py-16 text-center"><p className="text-lg font-semibold">{title}</p><p className="mt-1 text-balance text-quiet">{children}</p>{action && <div className="mt-5">{action}</div>}</div>
export const Err = ({ children }: { children?: string }) => children ? <p className="bad" role="alert">{children}</p> : null
export const Field = ({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) => <label className={`label ${className}`}>{label}{children}</label>

/** Two or more choices, one of them on. */
export function Pick<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <div role="group" aria-label={label} className="flex rounded-lg bg-side p-0.5">{options.map(([v, name]) =>
    <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)} className={`h-10 flex-1 rounded-md px-4 font-medium lg:h-8 ${v === value ? 'bg-white shadow-sm' : 'text-quiet'}`}>{name}</button>)}</div>
}

/** Closes the dialog something sits in, if it sits in one. */
export const shut = (el: Element) => { el.closest('dialog')?.dispatchEvent(new Event('cancel', { cancelable: true })) }
/** Opens on top of everything and keeps focus inside. */
export function Dialog({ label, onClose, className, children, onKeyDown }: { label: string; onClose: () => void; className: string; children: ReactNode; onKeyDown?: (e: KeyboardEvent) => void }) {
  const ref = useRef<HTMLDialogElement>(null), keys = useRef(onKeyDown)
  keys.current = onKeyDown
  // On the document, because focus leaves the dialog when the button just pressed goes away.
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current?.(e); document.addEventListener('keydown', f); return () => document.removeEventListener('keydown', f) }, [])
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); (d.querySelector<HTMLElement>('[data-first]') ?? d).focus(); return () => d.close() }, [])
  return <dialog ref={ref} tabIndex={-1} aria-label={label} className={`bg-white text-ink shadow-sheet outline-none backdrop:bg-[#141826]/45 ${className}`} onCancel={e => { if (e.target !== ref.current) return; e.preventDefault(); onClose() }} onMouseDown={e => { if (e.target === ref.current) onClose() }}>{children}</dialog>
}
/** A sheet from the bottom on a phone, a window on a laptop. */
export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return <Dialog label={title} onClose={onClose} className={`mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-2xl lg:m-auto lg:rounded-2xl ${wide ? 'lg:max-w-4xl' : 'lg:max-w-md'}`}>
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 px-5 pt-3 pb-[max(env(safe-area-inset-bottom),1.25rem)] lg:px-6">
      <header className="flex items-center justify-between"><h2 className="text-lg font-semibold tracking-tight">{title}</h2><button type="button" aria-label="Close" onClick={onClose} className="-mr-3 flex size-11 items-center justify-center text-quiet"><X size={20} aria-hidden /></button></header>
      {children}</div></Dialog>
}
