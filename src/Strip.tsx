import { useEffect, useMemo, useRef, useState } from 'react'
import { iso, MONTHS } from './engine.ts'
import { fmtDate, useApp, useMoney } from './ctx.tsx'

const H = 40
/** The pinned year: one line per day. Solid = happened, dashed = expected. */
export function Strip() {
  const { p, open, s, month, setMonth, go } = useApp(), { m, r } = useMoney()
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(1000)
  const home = Math.max(0, p.now), [at, setAt] = useState<number | null>(null), i = Math.min(p.days - 1, at ?? home), date = (d: number) => iso(p.first + d)
  useEffect(() => { const ro = new ResizeObserver(([e]) => setW(e.contentRect.width)); ro.observe(box.current!); return () => ro.disconnect() }, [])

  const [solid, dashed] = useMemo(() => {
    const all = p.spend.map((v, d) => v + p.planned[d]), max = Math.max(...all, 1), X = (d: number) => ((d + .5) * w / p.days).toFixed(2)
    const line = (d: number, v: number) => v ? `M${X(d)} ${H}V${(H - Math.max(3, Math.sqrt(v / max) * (H - 6))).toFixed(1)}` : ''
    return [all.map((v, d) => d <= p.now ? line(d, v) : '').join(''), all.map((v, d) => d > p.now ? line(d, v) : '').join('')]
  }, [p, w])

  // Pulse the day that just gained spending.
  const prev = useRef({ spend: p.spend, start: s.start, year: p.year }), [pulse, setPulse] = useState<{ d: number; n: number } | null>(null)
  useEffect(() => {
    const changed = p.year !== prev.current.year ? [] : p.spend.flatMap((v, d) => v > prev.current.spend[d] ? [d] : [])
    if (changed.length === 1) setPulse({ d: changed[0], n: Date.now() })
    prev.current = { spend: p.spend, start: s.start, year: p.year }
  }, [p.spend])

  const from = (e: React.PointerEvent) => { const b = box.current!.getBoundingClientRect(); return Math.min(p.days - 1, Math.max(0, Math.floor((e.clientX - b.left) / b.width * p.days))) }
  const down = useRef<number | null>(null)
  const day = date(i), future = i > p.now, out = p.spend[i] + (future ? p.planned[i] : 0)
  const words = `${fmtDate(day, { weekday: 'short', day: 'numeric', month: 'long' })}, ${future ? 'expected out' : 'spent'} ${m(out)}, balance ${future ? 'about ' : ''}${r(p.balance[i])}`
  return <section className="strip" aria-label={`${p.year} at a glance`}>
    <div className="readout"><strong>{fmtDate(day, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}</strong>
      <span>{future ? 'Expected out' : 'Spent'} <b>{m(out)}</b></span><span>Balance <b>{future && '≈ '}{r(p.balance[i])}</b></span></div>
    <div ref={box} className="days" role="slider" tabIndex={0} aria-label="Day of the year. Arrow keys move, Enter opens the day." aria-valuemin={1} aria-valuemax={p.days} aria-valuenow={i + 1} aria-valuetext={words}
      onPointerDown={e => { down.current = e.clientX; setAt(from(e)); e.currentTarget.setPointerCapture(e.pointerId) }}
      onPointerMove={e => setAt(from(e))}
      onPointerUp={e => { if (down.current !== null && Math.abs(e.clientX - down.current) < 5 && e.pointerType === 'mouse') open({ k: 'day', date: date(from(e)) }); down.current = null }}
      onPointerLeave={() => { if (down.current === null) setAt(null) }} onPointerCancel={() => { down.current = null }} onBlur={() => setAt(null)}
      onKeyDown={e => {
        const step = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -7, ArrowUp: 7, PageDown: -30, PageUp: 30 }[e.key]
        if (step) { e.preventDefault(); setAt(Math.min(p.days - 1, Math.max(0, i + step))) }
        if (e.key === 'Home') { e.preventDefault(); setAt(0) }
        if (e.key === 'End') { e.preventDefault(); setAt(p.days - 1) }
        if (e.key === 'Enter') open({ k: 'day', date: date(i) })
      }}>
      <svg width="100%" height={H} aria-hidden="true">
        <path d={solid} className="past" style={{ strokeWidth: Math.max(1, w / p.days * .62) }} /><path d={dashed} className="plan" style={{ strokeWidth: Math.max(1, w / p.days * .62) }} />
        {p.now >= 0 && p.now < p.days - 1 && <line className="now" x1={(home + .5) * w / p.days} x2={(home + .5) * w / p.days} y1="0" y2={H} />}
        {at !== null && <line className="cursor" x1={(i + .5) * w / p.days} x2={(i + .5) * w / p.days} y1="0" y2={H} />}
        {pulse && <circle key={pulse.n} className="pulse" cx={(pulse.d + .5) * w / p.days} cy={H - 6} r="5" />}
      </svg>
    </div>
    <div className="months">{MONTHS.map((n, k) => <button key={n} style={{ left: `${p.months[k].at / p.days * 100}%`, width: `${p.months[k].days / p.days * 100}%` }} aria-label={`${n} ${p.year} budget`}
      aria-pressed={k === month % 12} onClick={() => { setMonth(p.year * 12 + k); if (!/budget|review|transactions/.test(location.hash)) go('budget') }}><span>{n[0]}</span><span>{n.slice(1, 3)}</span></button>)}</div>
  </section>
}
