// The visual pieces every screen shares. None of them know about the budget itself.
import { useEffect, useRef, type ReactNode } from 'react'
import {
  Banknote, ChevronLeft, ChevronRight, Coins, Gift, HeartPulse, House, Plane, Shapes, ShoppingBag, ShoppingBasket, Tag, Ticket, TrainFront, Tv, Utensils, X, Zap,
} from 'lucide-react'

const LOOK: Record<string, [typeof Tag, string]> = {
  housing: [House, '#8c5f2c'], utilities: [Zap, '#8a6a00'], groceries: [ShoppingBasket, '#2b8a57'], eating: [Utensils, '#d6511f'],
  transport: [TrainFront, '#2b6fd6'], shopping: [ShoppingBag, '#0f7c86'], health: [HeartPulse, '#d12c62'], fun: [Ticket, '#a8328a'],
  subs: [Tv, '#6a4bc4'], travel: [Plane, '#3a5f7d'], gifts: [Gift, '#a34a3d'], other: [Shapes, '#5b6785'], salary: [Banknote, '#1d7a4b'], otherinc: [Coins, '#1d7a4b'],
}
export function Tile({ cat, chosen }: { cat: string; chosen?: boolean }) {
  const [Icon, color] = LOOK[cat] ?? [Tag, '#4d5b9e']
  return <span style={{ background: color }} className={`flex size-11 shrink-0 items-center justify-center rounded-[0.8125rem] text-white ${chosen ? 'ring-[2.5px] ring-action ring-offset-[2.5px] ring-offset-sheet' : ''}`}><Icon size={22} aria-hidden /></span>
}

/** The space between what is spent and the limit above it. */
export const Mark = ({ className }: { className?: string }) =>
  <svg viewBox="0 0 1024 1024" className={className} aria-hidden><rect width="1024" height="1024" fill="#2149c4" /><rect x="232" y="236" width="560" height="104" rx="52" fill="#ffc46b" /><path d="M232 788V716a280 280 0 0 1 560 0v72Z" fill="#fff" /></svg>

/** A label between a pair of arrows. */
export function Stepper({ text, unit, onStep, atStart, atEnd }: { text: string; unit: string; onStep: (n: number) => void; atStart?: boolean; atEnd?: boolean }) {
  const arrow = 'flex size-11 items-center justify-center rounded-full disabled:opacity-30'
  return <div className="flex items-center justify-between lg:w-80">
    <button type="button" aria-label={`Previous ${unit}`} disabled={atStart} onClick={() => onStep(-1)} className={`-ml-3 ${arrow}`}><ChevronLeft aria-hidden /></button>
    <p aria-live="polite" className="text-lg font-semibold">{text}</p>
    <button type="button" aria-label={`Next ${unit}`} disabled={atEnd} onClick={() => onStep(1)} className={`-mr-3 ${arrow}`}><ChevronRight aria-hidden /></button>
  </div>
}

/** One line of a list. With `onFile` a tap chooses a file; with neither handler it is plain text. */
export function Row({ lead, title, detail, value, sub, chevron, danger, onClick, onFile, accept }: {
  lead?: ReactNode; title: string; detail?: ReactNode; value?: ReactNode; sub?: ReactNode; chevron?: boolean; danger?: boolean; onClick?: () => void; onFile?: (f: File) => void; accept?: string
}) {
  const inside = <>{lead}
    <span className="flex min-h-16 min-w-0 flex-1 items-center justify-between gap-4 border-b border-line py-2 group-last:border-0">
      <span className={`min-w-0 text-[1.0625rem] leading-snug font-medium break-words ${danger ? 'text-warn' : ''}`}>{title}{detail && <span className="block text-[0.9375rem] font-normal text-quiet">{detail}</span>}</span>
      <span className="flex shrink-0 items-center gap-1 text-right text-lg leading-snug font-semibold"><span>{value}{sub && <span className="block text-[0.9375rem] font-normal text-quiet">{sub}</span>}</span>
        {chevron && <ChevronRight size={20} aria-hidden className="text-quiet" />}</span></span></>
  const look = 'flex w-full items-center gap-3.5 rounded-lg text-left'
  return <li className="group">{onClick ? <button type="button" onClick={onClick} className={look}>{inside}</button>
    : onFile ? <label className={`${look} has-[:focus-visible]:outline-2`}>{inside}<input type="file" accept={accept} className="sr-only" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} /></label>
    : <div className={look}>{inside}</div>}</li>
}
export const Bar = ({ value, max }: { value: number; max: number }) =>
  <span className="block h-1.5 overflow-hidden rounded-full bg-key-down"><span className={`block h-full rounded-full transition-[width] duration-300 ${value > max ? 'bg-warn' : 'bg-action'}`} style={{ width: `${max > 0 ? Math.min(100, value / max * 100) : value > 0 ? 100 : 0}%` }} /></span>
export const H2 = ({ children, side }: { children: ReactNode; side?: ReactNode }) =>
  <div className="flex items-baseline justify-between gap-4 pb-1"><h2 className="text-[1.0625rem] font-semibold">{children}</h2>{side && <span className="text-[0.9375rem] text-quiet">{side}</span>}</div>
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) =>
  <div className="py-10 text-center"><p className="text-lg font-semibold">{title}</p><p className="mx-auto mt-1 max-w-72 text-[1.0625rem] text-quiet">{children}</p></div>
export const Err = ({ children }: { children?: string }) => children ? <p className="bad" role="alert">{children}</p> : null
export const Field = ({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) => <label className={`label ${className}`}>{label}{children}</label>

/** Two or more choices, one of them on. */
export function Pick<T extends string>({ label, value, options, onChange, night }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; night?: boolean }) {
  return <div role="group" aria-label={label} className={`flex rounded-full p-0.5 ${night ? 'bg-dusk' : 'bg-key-down'}`}>{options.map(([v, name]) =>
    <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)} className={`h-11 flex-1 rounded-full px-4 text-base font-medium ${v === value ? 'bg-white text-night' : night ? 'text-white' : 'text-quiet'}`}>{name}</button>)}</div>
}

/** Opens on top of everything and keeps focus inside. A sheet from the bottom on a phone, a card on a laptop. */
export function Dialog({ label, onClose, className, children, onKeyDown }: { label: string; onClose: () => void; className: string; children: ReactNode; onKeyDown?: (e: KeyboardEvent) => void }) {
  const ref = useRef<HTMLDialogElement>(null), keys = useRef(onKeyDown)
  keys.current = onKeyDown
  // On the document, because focus leaves the dialog when the button just pressed goes away.
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current?.(e); document.addEventListener('keydown', f); return () => document.removeEventListener('keydown', f) }, [])
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); if (!d.querySelector('[autofocus]:focus, input:focus')) d.focus(); return () => d.close() }, [])
  return <dialog ref={ref} tabIndex={-1} aria-label={label} className={`text-ink outline-none ${className}`} onCancel={e => { if (e.target !== ref.current) return; e.preventDefault(); onClose() }} onMouseDown={e => { if (e.target === ref.current) onClose() }}>{children}</dialog>
}
export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return <Dialog label={title} onClose={onClose} className={`mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-[1.75rem] bg-sheet shadow-sheet backdrop:bg-night/70 lg:m-auto lg:rounded-[1.75rem] ${wide ? 'lg:max-w-3xl' : 'lg:max-w-md'}`}>
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 px-6 pt-4 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
      <header className="flex items-center justify-between"><h2 className="text-xl font-semibold">{title}</h2><button type="button" aria-label="Close" onClick={onClose} className="-mr-3 flex size-11 items-center justify-center text-quiet"><X size={24} aria-hidden /></button></header>
      {children}</div></Dialog>
}
