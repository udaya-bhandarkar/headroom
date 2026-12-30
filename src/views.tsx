// Layout: "Classic strip" from the dashboard-design skill. Header, target tiles, stat strip, main view, breakdowns.
// Deviations: the year strip is pinned navigation, and the first tile is the one accent card because it is the answer.
import { useEffect, useMemo, useRef, useState } from 'react'
import { activeDay, carry, digitsOf, goalPlan, idx, iso, kindOf, limitFor, monthDays, monthName, monthOf, MONTHS, monthStart, occurrences, parseQuick, pending, safeToSpend, savedIn, setLimit, shift, totals, uid, yearlyCost, type Projection, type State, type Tx } from './engine.ts'
import { CatSelect, fmtDate, fmtNear, MoneyInput, MonthPick, useApp, useMoney, YearPick } from './ctx.tsx'
import { Card, Icon, Info, Stats, Tile } from './ui.tsx'

export const FREQ = { weekly: 'Weekly', fortnightly: 'Every 2 weeks', fourweekly: 'Every 4 weeks', monthly: 'Monthly', quarterly: 'Every 3 months', yearly: 'Yearly' }

/** Final on load; animates only when the value later changes. */
function useTween(n: number) {
  const [v, setV] = useState(n), from = useRef(n)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) { from.current = n; setV(n); return }
    const a = from.current, t0 = performance.now(); let f = 0
    if (a === n) return
    const tick = (t: number) => { const k = Math.min(1, Math.max(0, (t - t0) / 350)), x = a + (n - a) * (1 - (1 - k) ** 3); from.current = x; setV(k === 1 ? n : x); if (k < 1) f = requestAnimationFrame(tick) }
    f = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(f)
  }, [n])
  return v
}

/** Each spending category's month: one source for Today, Budget and Review. */
function catLines(s: State, month: number, today: string) {
  const t = totals(s), cur = monthOf(activeDay(s, today)), end = iso(monthStart(month + 1) - 1)
  return s.cats.filter(c => c.kind === 'expense').map(c => {
    const roll = month <= cur ? carry(s, c, month, t) : 0, avail = limitFor(c, month) + roll, spent = t(c.id, month)
    const due = s.recs.filter(x => x.cat === c.id).reduce((a, x) => a + x.amount * pending(s, x, end).filter(d => monthOf(d) === month).length, 0)
    return { c, roll, avail, spent, due, left: avail - spent - due }
  })
}
type Line = ReturnType<typeof catLines>[0]
function Bullet({ x }: { x: Line }) {
  const max = Math.max(x.avail, x.spent + x.due, 1), over = x.left < 0
  return <span className="bullet"><i className={over ? 'over' : ''} style={{ width: `${x.spent / max * 100}%` }} /><i className="exp" style={{ width: `${x.due / max * 100}%` }} />{over && x.avail > 0 && <em style={{ left: `${x.avail / max * 100}%` }} />}</span>
}
function Left({ x }: { x: Line }) {
  const { m } = useMoney()
  return !x.avail && !x.spent && !x.due ? <span className="num none">—</span> : x.left < 0 ? <span className="chip bad">▲ {m(-x.left)} over</span> : <span className="num">{m(x.left)}<small>left</small></span>
}
const lineTip = (x: Line, m: (n: number) => string) => `${m(x.spent)} spent${x.due ? `, ${m(x.due)} due` : ''} of ${m(x.avail)}${x.roll ? `, including ${m(x.roll)} carried over` : ''}`

export function QuickAdd() {
  const { s, today, up } = useApp(), { m } = useMoney(), [text, setText] = useState(''), [cat, setCat] = useState('')
  const q = parseQuick(text, s, today), c = cat || q.cat, ready = q.amount && !q.dateError
  return <form className="quick" onSubmit={e => {
    e.preventDefault(); if (!ready) return
    const t: Tx = { id: uid(), date: q.date, amount: q.amount!, cat: c, note: q.note || s.cats.find(x => x.id === c)!.name }
    up(s => ({ ...s, tx: [...s.tx, t] }), `Added ${m(t.amount)} on ${fmtNear(t.date, today)}`, true); setText(''); setCat('')
  }}>
    <div className="line"><input id="quick" aria-label="Quick add" autoComplete="off" placeholder="12.50 lunch yesterday" value={text} onChange={e => { setText(e.target.value); setCat('') }} />
      <Info>Type an amount, what it was, and when. Start with + for money in.</Info><button className="primary" disabled={!ready}>Add</button></div>
    {text.trim() && <div className="preview" aria-live="polite">{q.dateError ? <span className="bad">Not a real date</span> : !q.amount ? <span className="muted">Amount needed</span>
      : <><b>{m(q.amount)}</b><span>{q.note || 'No description'}</span><CatSelect id="quick-cat" value={c} onChange={setCat} /><span className="muted">{fmtNear(q.date, today)}</span></>}</div>}
  </form>
}

export function TxRow({ t, date }: { t: Tx; date?: boolean }) {
  const { s, open, today } = useApp(), { m } = useMoney(), c = s.cats.find(c => c.id === t.cat)!, inc = c.kind === 'income'
  return <li><button className="row" onClick={() => open({ k: 'tx', id: t.id })}>
    <span className="grow"><b>{t.note || c.name}</b><small>{c.name}{t.rec && ' · recurring'}{t.group && ' · split'}{date && ` · ${fmtNear(t.date, today, { day: 'numeric', month: 'short' })}`}</small></span>
    <span className={inc ? 'num in' : 'num'}>{inc && '+'}{m(t.amount)}</span></button></li>
}

export function niceTicks(lo: number, hi: number, n = 4) {
  const raw = (hi - lo) / n || 1, p = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 5, 10].find(k => k * p >= raw)! * p, a: number[] = []
  for (let v = Math.floor(lo / st) * st; v < hi + st; v += st) a.push(v)
  return a
}
function BalanceChart({ H, p }: { H: number; p: Projection }) {
  const { s, open } = useApp(), { r, m } = useMoney(), ref = useRef<HTMLDivElement>(null), [w, setW] = useState(800), [at, setAt] = useState<number | null>(null)
  useEffect(() => { const ro = new ResizeObserver(([e]) => setW(e.contentRect.width)); ro.observe(ref.current!); return () => ro.disconnect() }, [])
  const unit = 10 ** digitsOf(s.currency), ticks = niceTicks(Math.min(0, ...p.balance) / unit, Math.max(...p.balance, unit) / unit).map(v => v * unit), lo = ticks[0], hi = ticks.at(-1)!
  const L = 48, B = 22, T = 10, end = p.days - 1, date = (i: number) => iso(p.first + i), X = (i: number) => L + i * (w - L - 2) / end, Y = (v: number) => T + (hi - v) / (hi - lo) * (H - B - T)
  const axis = (v: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: s.currency, notation: 'compact', maximumFractionDigits: 1 }).format(v / unit)
  const path = (a: number, b: number) => p.balance.slice(a, b + 1).map((v, k) => `${k ? 'L' : 'M'}${X(a + k).toFixed(1)} ${Y(v).toFixed(1)}`).join('')
  const n = Math.max(0, p.now), i = at ?? n, dip = p.balance.findIndex((v, k) => k >= n && v < 0), every = w < 520 ? 3 : w < 760 ? 2 : 1
  return <div className="chart" ref={ref} style={{ height: H }} onPointerLeave={() => setAt(null)} onClick={() => at !== null && open({ k: 'day', date: date(at) })}
    onPointerMove={e => { const b = ref.current!.getBoundingClientRect(); setAt(Math.min(end, Math.max(0, Math.round((e.clientX - b.left - L) / (b.width - L - 2) * end)))) }}>
    <svg width="100%" height={H} role="img" aria-label={`Balance through ${p.year}, ending near ${r(p.yearEnd)}${dip >= 0 ? `, below zero from ${fmtDate(date(dip))}` : ''}`}>
      <defs><linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--money)" stopOpacity=".16" /><stop offset="1" stopColor="var(--money)" stopOpacity="0" /></linearGradient></defs>
      {ticks.map(v => <g key={v}><line className={v === 0 ? 'zero' : 'grid'} x1={L} x2={w} y1={Y(v)} y2={Y(v)} /><text x={L - 8} y={Y(v) + 4} textAnchor="end">{axis(v)}</text></g>)}
      {MONTHS.map((x, k) => k % every === 0 && <text key={x} x={X(p.months[k].at)} y={H - 4}>{x.slice(0, 3)}</text>)}
      {p.now > 0 && <><path fill="url(#fade)" d={`${path(0, n)}L${X(n)} ${Y(0)}L${X(0)} ${Y(0)}Z`} /><path className="ln" d={path(0, n)} /></>}
      {p.now < end && <path className="ln dash" d={path(n, end)} />}
      {dip >= 0 && <g className="ann"><line x1={X(dip)} x2={X(dip)} y1={T} y2={H - B} /><circle cx={X(dip)} cy={Y(p.balance[dip])} r="4" /></g>}
      {at !== null && <line className="hair" x1={X(i)} x2={X(i)} y1={T} y2={H - B} />}
      <circle cx={X(i)} cy={Y(p.balance[i])} r="4" className="dot" />
    </svg>
    {at !== null && <div className="ctip" style={{ left: Math.min(w - 128, Math.max(0, X(i) - 64)), top: Math.max(0, Y(p.balance[i]) - 66) }}><b>{i > p.now && '≈ '}{m(p.balance[i])}</b><span>{fmtDate(date(i))}</span></div>}
  </div>
}
const Dip = ({ p }: { p: Projection }) => { const n = Math.max(0, p.now), d = p.balance.findIndex((v, k) => k >= n && v < 0); return d < 0 ? null : <span className="chip bad" data-tip="Your expected balance drops below zero on this date. The daily number spreads the month's pay evenly, so it can't show this.">▲ Below zero {fmtDate(iso(p.first + d), { day: 'numeric', month: 'short' })}</span> }

export function Today() {
  const { s, today, current: p, open, go } = useApp(), { m, r } = useMoney(), k = safeToSpend(s, today), big = useTween(k.today)
  const kind = kindOf(s), before = today < s.start, day = activeDay(s, today), mon = monthName(k.m), from = fmtDate(s.start, { day: 'numeric', month: 'short' }), short = k.left < 0
  const soon = s.recs.flatMap(rec => pending(s, rec, shift(day, 366)).slice(0, 1).map(date => ({ date, rec }))).sort((a, b) => a.date < b.date ? -1 : 1)
  const next = soon.filter(d => kind(d.rec.cat) === 'expense').slice(0, 6), pay = soon.find(d => kind(d.rec.cat) === 'income')
  const recent = s.tx.filter(t => t.date <= day).toSorted((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : s.tx.indexOf(b) - s.tx.indexOf(a)).slice(0, 6)
  const lines = catLines(s, k.m, today).filter(x => x.avail || x.spent || x.due).sort((a, b) => a.left < 0 || b.left < 0 ? a.left - b.left : (b.spent + b.due) / (b.avail || 1) - (a.spent + a.due) / (a.avail || 1)).slice(0, 8)
  const plan = p.months[k.m % 12].plan, pace = +day.slice(8) / monthDays(k.m) * 100
  const paid = s.tx.filter(t => t.rec && monthOf(t.date) === k.m && kind(t.cat) === 'expense').reduce((a, t) => a + t.amount, 0), bills = paid + k.bills
  const saved = s.goals.reduce((a, g) => a + savedIn(g, k.m), 0), togo = p.due.filter(d => monthOf(d.date) === k.m && kind(d.rec.cat) === 'expense').length
  const wait = Math.max(0, idx(s.start) - idx(today)), balance = p.balance[idx(day) - p.first], share = Math.max(0, k.perDay)
  return <>
    <div className="head"><h1>Today<span>{fmtDate(day, { weekday: 'long', day: 'numeric', month: 'long' })}</span></h1><QuickAdd /></div>
    <div className="tiles">
      {!k.income ? <Tile tone="hero" label="Safe to spend" right={mon} value="—" left={pay ? `Starts ${fmtNear(`${pay.date.slice(0, 7)}-01`, today, { day: 'numeric', month: 'short' })}, with that month's pay` : <button className="link" onClick={() => open({ k: 'rec' })}>Add income</button>} />
        : <Tile tone={`hero${short ? ' alarm' : ''}`} label={before ? 'Safe to spend a day' : 'Safe to spend today'} right={before ? `from ${from}` : k.daysLeft === 1 ? 'last day' : `${k.daysLeft} days left`} value={m(big)} of={before ? undefined : `of ${m(share)}`} pct={before ? undefined : share ? k.today / share * 100 : 0}
          left={short ? `▲ ${m(-k.left)} short this month` : before ? `Starts in ${wait} ${wait === 1 ? 'day' : 'days'}` : `${m(k.spentToday)} spent`} end={before || short ? '' : `${share ? Math.floor(k.today / share * 100) : 0}% left`}
          tip={`${mon} income, less what's spent, bills still due and goal savings, shared over the days left.`} />}
      <Tile label="Spending" right={mon} value={r(k.spent)} of={plan ? `of ${r(plan)}` : undefined} pct={plan ? k.spent / plan * 100 : undefined} mark={before || !plan ? undefined : pace} tone={plan && k.spent > plan ? 'alarm' : ''}
        left={plan ? k.spent > plan ? `▲ ${m(k.spent - plan)} over` : `${m(plan - k.spent)} to go` : <button className="link" onClick={() => go('budget')}>Set budget</button>} end={plan ? `${Math.floor(k.spent / plan * 100)}%` : ''} tip="The dark tick marks how far through the month you are." />
      <Tile label="Bills" right={mon} value={r(paid)} of={bills ? `of ${r(bills)}` : undefined} pct={bills ? paid / bills * 100 : undefined} left={bills ? togo ? `${togo} still due` : 'All paid' : <button className="link" onClick={() => open({ k: 'rec' })}>Add bill</button>} end={bills ? `${Math.floor(paid / bills * 100)}%` : ''} />
      <Tile label="Goals" right={mon} value={r(saved)} of={k.saving ? `of ${r(k.saving)}` : undefined} pct={k.saving ? saved / k.saving * 100 : undefined} left={k.saving ? saved < k.saving ? `${m(k.saving - saved)} to go` : 'All saved' : <button className="link" onClick={() => go('goals')}>{s.goals.length ? 'View goals' : 'Add goal'}</button>} end={k.saving ? `${Math.floor(saved / k.saving * 100)}%` : ''} />
    </div>
    <Stats items={[
      { label: 'Balance', value: r(balance), sub: before ? `on ${from}` : 'today', bad: balance < 0, tip: 'Opening balance plus income, less spending and money moved to goals.' }, { label: 'Income', value: r(k.income), sub: mon },
      { label: 'Left to spend', value: r(k.left), sub: mon, bad: short }, { label: 'Year end', value: `≈ ${r(p.yearEnd)}`, sub: 'forecast', bad: p.yearEnd < 0, tip: 'Assumes bills arrive on time and every category uses its full budget.' }, { label: 'In goals', value: `≈ ${r(p.inGoals)}`, sub: 'by 31 Dec' }]} />
    <div className="g75">
      <Card title="Balance" side={<Dip p={p} />}><BalanceChart H={286} p={p} /></Card>
      <Card title={`${mon} budget`} side={<a href="#budget">All</a>}>{lines.length ? <ul className="mini">{lines.map(x => <li key={x.c.id}><button className="row" data-tip={lineTip(x, m)} onClick={() => open({ k: 'cat', id: x.c.id })}><b>{x.c.name}</b><Bullet x={x} /><Left x={x} /></button></li>)}</ul> : <p className="empty">Category limits appear here. <button className="link" onClick={() => go('budget')}>Set limits</button></p>}</Card>
    </div>
    <div className="g2">
      <Card title="Coming up" side={<a href="#recurring">All</a>}>{next.length ? <ul className="rows">{next.map(d => <li key={d.rec.id}><button className="row" onClick={() => open({ k: 'rec', rec: d.rec })}><span className="grow"><b>{d.rec.name}</b><small>{fmtNear(d.date, today)}</small></span><span className="num">{m(d.rec.amount)}</span></button></li>)}</ul> : <p className="empty">Bills appear here before they're due. <button className="link" onClick={() => open({ k: 'rec' })}>Add a bill</button></p>}</Card>
      <Card title="Recent" side={<a href="#transactions">All</a>}>{recent.length ? <ul className="rows">{recent.map(t => <TxRow key={t.id} t={t} date />)}</ul> : <p className="empty">Entries appear here once added. <button className="link" onClick={() => open({ k: 'import' })}>Import a bank CSV</button></p>}</Card>
    </div>
  </>
}

export function Year() {
  const { p, open, setMonth, go } = useApp(), { r, m } = useMoney(), [f, setF] = useState(Math.max(0, p.now)), done = p.now === p.days - 1, grid = useRef<HTMLDivElement>(null)
  const cut = useMemo(() => { const v = p.spend.filter(Boolean).sort((a, b) => a - b); return [.35, .65, .88].map(q => v[Math.floor(v.length * q)] ?? 0) }, [p.spend])
  const level = (v: number) => v ? 1 + cut.filter(c => v > c).length : 0, max = Math.max(1, ...p.months.map(x => Math.max(x.plan, x.forecast)))
  const move = (n: number) => { n = Math.min(p.days - 1, Math.max(0, n)); setF(n); (grid.current!.querySelector(`[data-i="${n}"]`) as HTMLElement)?.focus() }
  return <>
    <div className="head"><h1>Year</h1><YearPick /></div>
    <section className="card"><header><div className="lead"><h2>{done ? 'Year end' : 'Year end forecast'}<Info>The dashed line assumes bills arrive on time and every category uses its full budget.</Info></h2><p className={p.yearEnd < 0 ? 'bad' : ''}>{r(p.yearEnd)}<span>+ {r(p.inGoals)} in goals</span></p></div><Dip p={p} /></header><BalanceChart H={300} p={p} /></section>
    <div className="g75">
      <Card title="Daily spending" side={<p className="key"><span>Less</span>{[1, 2, 3, 4].map(l => <i key={l} className={`l${l}`} />)}<span>More</span><i className="due" /><span>Due</span></p>}>
        <div className="heat" ref={grid} role="group" aria-label="Spending by day. Arrow keys move between days." onKeyDown={e => {
          const mm = p.months.findLastIndex(x => x.at <= f), dd = f - p.months[mm].at, to = (k: number) => p.months[k].at + Math.min(dd, p.months[k].days - 1)
          const t = { ArrowLeft: f - 1, ArrowRight: f + 1, ArrowUp: mm ? to(mm - 1) : f, ArrowDown: mm < 11 ? to(mm + 1) : f }[e.key]
          if (t !== undefined) { e.preventDefault(); move(t) }
        }}>{MONTHS.map((n, k) => <div className="hrow" key={n}><span>{n.slice(0, 3)}</span>{Array.from({ length: p.months[k].days }, (_, d) => {
          const i = p.months[k].at + d, fut = i > p.now, due = fut && p.planned[i], text = due ? `${m(p.planned[i])} due` : `${m(p.spend[i])} spent`
          return <button key={d} data-i={i} tabIndex={i === f ? 0 : -1} onFocus={() => setF(i)} className={`l${level(p.spend[i])}${due ? ' due' : ''}${i === p.now ? ' now' : ''}${fut ? ' fut' : ''}`} aria-label={`${d + 1} ${n}: ${text}`} data-tip={`${d + 1} ${n} · ${text}`} onClick={() => open({ k: 'day', date: iso(p.first + i) })} />
        })}</div>)}</div></Card>
      <Card title="Months against budget" side={<p className="key"><i className="l3" /><span>Spent</span><i className="due" /><span>Expected</span><i className="tick" /><span>Budget</span></p>}><ul className="mini months12">{p.months.map((x, k) => {
        const past = x.at + x.days - 1 <= p.now, v = past ? x.actual : x.forecast, over = x.plan > 0 && v > x.plan
        return <li key={k}><button className="row" data-tip={`${m(x.actual)} spent, ${m(v)} ${past ? 'final' : 'expected'}${x.plan ? `, budget ${m(x.plan)}` : ''}`} onClick={() => { setMonth(p.year * 12 + k); go('budget') }}><b>{MONTHS[k].slice(0, 3)}</b>
          <span className="bullet"><i className={over ? 'over' : ''} style={{ width: `${x.actual / max * 100}%` }} /><i className="exp" style={{ width: `${Math.max(0, x.forecast - x.actual) / max * 100}%` }} />{x.plan > 0 && <em style={{ left: `${x.plan / max * 100}%` }} />}</span>
          {over ? <span className="chip bad">▲ {r(v - x.plan)}</span> : <span className={past || x.actual ? 'num' : 'num soft'}>{v ? r(v) : '—'}</span>}</button></li>
      })}</ul></Card>
    </div>
  </>
}

export function Budget() {
  const { s, up, month, today, open, p } = useApp(), { m, r } = useMoney(), [later, setLater] = useState(true), cur = monthOf(activeDay(s, today)), lines = catLines(s, month, today)
  const { income, plan } = p.months[month % 12], goals = s.goals.reduce((a, g) => { const q = goalPlan(g, today); return a + (month === cur ? q.monthly : month > cur && month <= q.dueM && q.status !== 'missed' ? q.later : month < cur ? savedIn(g, month) : 0) }, 0), free = income - plan - goals
  const scope = (v: boolean, name: string) => <label><input type="radio" name="scope" checked={later === v} onChange={() => setLater(v)} /><span>{name}</span></label>
  return <>
    <div className="head"><h1>Budget</h1><MonthPick /></div>
    <Stats items={[{ label: 'Income', value: r(income), sub: monthName(month) }, { label: 'Budgeted', value: r(plan), sub: `${income ? Math.round(plan / income * 100) : 0}% of pay` }, { label: 'Goals', value: r(goals), sub: 'set aside' }, { label: 'Unassigned', value: r(free), sub: free < 0 ? 'over income' : 'spare', bad: free < 0 }]} />
    <Card title="Categories" side={<div className="acts"><fieldset className="seg"><legend className="sr">Limit changes apply to</legend>{scope(true, `${monthName(month).slice(0, 3)} onwards`)}{scope(false, `${monthName(month).slice(0, 3)} only`)}</fieldset><Info>Choose which months a changed limit applies to. Click a category name to plan each month separately.</Info></div>}>
      <div className="cat th" aria-hidden="true"><span>Category</span><span>Limit</span><span>Progress</span><span>Spent</span><span>Left</span></div>
      <ul className="rows">{lines.map(x => <li key={x.c.id} className="cat"><button className="name" onClick={() => open({ k: 'cat', id: x.c.id })}>{x.c.name}</button>
        <MoneyInput id={`lim-${x.c.id}`} label={`${x.c.name} limit`} value={limitFor(x.c, month)} onCommit={n => up(s => ({ ...s, cats: s.cats.map(v => v.id === x.c.id ? setLimit(v, month, n, later) : v) }), `${x.c.name} set to ${r(n)}`, true)} />
        <span className="prog" data-tip={lineTip(x, m)}><Bullet x={x} /></span><span className="num spent">{x.spent ? m(x.spent) : '—'}{x.due > 0 && <small>+{m(x.due)} due</small>}</span><Left x={x} /></li>)}</ul>
      <button className="after" onClick={() => open({ k: 'cat' })}><Icon n="add" />Add category</button></Card>
  </>
}

export function Transactions() {
  const { s, open, month, today } = useApp(), { m } = useMoney(), [q, setQ] = useState(''), [cat, setCat] = useState(''), [all, setAll] = useState(true), [n, setN] = useState(200), first = useRef(true)
  useEffect(() => { if (first.current) first.current = false; else setAll(false) }, [month])
  const kind = kindOf(s), name = new Map(s.cats.map(c => [c.id, c.name])), needle = q.trim().toLowerCase()
  const hit = s.tx.filter(t => (all || monthOf(t.date) === month) && (!cat || t.cat === cat || kind(t.cat) === cat) && (!needle || `${t.note} ${name.get(t.cat)} ${t.date} ${m(t.amount)}`.toLowerCase().includes(needle))).toSorted((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0)
  const tot = (k: string) => hit.filter(t => kind(t.cat) === k).reduce((a, t) => a + t.amount, 0), days = Object.entries(Object.groupBy(hit.slice(0, n), t => t.date))
  return <>
    <div className="head"><h1>Transactions</h1><div className="acts"><button onClick={() => open({ k: 'import' })}><Icon n="import" />Import CSV</button><button className="primary" onClick={() => open({ k: 'tx' })}><Icon n="add" />Add</button></div></div>
    <Stats items={[{ label: 'Entries', value: String(hit.length) }, { label: 'Money out', value: m(tot('expense')) }, { label: 'Money in', value: m(tot('income')) }]} />
    <section className="card"><div className="filters"><input id="search" type="search" placeholder="Search" aria-label="Search transactions" value={q} onChange={e => setQ(e.target.value)} />
      <select id="f-cat" aria-label="Filter by category" value={cat} onChange={e => setCat(e.target.value)}><option value="">All categories</option><option value="expense">All spending</option><option value="income">All income</option>{s.cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <fieldset className="seg"><legend className="sr">Period</legend><label><input type="radio" name="per" checked={all} onChange={() => setAll(true)} /><span>All</span></label><label><input type="radio" name="per" checked={!all} onChange={() => setAll(false)} /><span>Month</span></label></fieldset>{!all && <MonthPick />}</div>
      {days.length ? days.map(([d, ts]) => <section key={d} className="day"><h3>{fmtNear(d, today, { weekday: 'short', day: 'numeric', month: 'long' })}<span>{m(ts!.filter(t => kind(t.cat) === 'expense').reduce((a, t) => a + t.amount, 0))}</span></h3><ul className="rows">{ts!.map(t => <TxRow key={t.id} t={t} />)}</ul></section>)
        : <p className="empty">{s.tx.length ? 'No entries match these filters.' : 'Entries appear here once added or imported from your bank.'}</p>}
      {hit.length > n && <button className="after" onClick={() => setN(n + 200)}>Show {Math.min(200, hit.length - n)} more</button>}</section>
  </>
}

export function Recurring() {
  const { s, open, today } = useApp(), { m, r } = useMoney(), kind = kindOf(s), day = activeDay(s, today)
  const list = (k: string) => s.recs.filter(x => kind(x.cat) === k).map(x => ({ x, next: (u => pending(s, x, u)[0] ?? occurrences(x, u).find(d => d > day))(shift(x.start > day ? x.start : day, 366)), year: yearlyCost(x, day) })).sort((a, b) => b.year - a.year)
  const bills = list('expense'), inc = list('income'), sum = (a: typeof bills) => a.reduce((x, y) => x + y.year, 0), bt = sum(bills), it = sum(inc)
  const block = (title: string, rows: typeof bills, total: number, none: string) => <Card title={title} side={<span className="muted">next 12 months</span>}>{rows.length ? <ul className="rows">{rows.map(({ x, next, year }) => <li key={x.id}><button className="row share" onClick={() => open({ k: 'rec', rec: x })}>
    <span className="grow"><b>{x.name}</b><small>{m(x.amount)} · {FREQ[x.freq].toLowerCase()} · {next ? fmtNear(next, today, { day: 'numeric', month: 'short' }) : 'finished'}</small></span><span className="num">{r(year)}</span><span className="pc">{Math.floor(year / (total || 1) * 100) || (year ? '<1' : 0)}%</span><i className="sbar"><i style={{ width: `${year / (total || 1) * 100}%` }} /></i></button></li>)}</ul> : <p className="empty">{none}</p>}</Card>
  return <>
    <div className="head"><h1>Recurring<Info>Each item is recorded for you when its date arrives. If a payment didn't happen, delete that entry.</Info></h1><button className="primary" onClick={() => open({ k: 'rec' })}><Icon n="add" />Add</button></div>
    <Stats items={[{ label: 'Bills', value: r(bt), sub: 'next 12 months' }, { label: 'Average', value: r(bt / 12), sub: 'per month' }, { label: 'Share of pay', value: it ? `${Math.round(bt / it * 100)}%` : '—', sub: 'bills' }, { label: 'Income', value: r(it), sub: 'next 12 months' }]} />
    <div className="g75 top0">{block('Bills and subscriptions', bills, bt, 'Rent, energy and streaming appear here once added.')}{block('Income', inc, it, 'Your salary appears here once added.')}</div>
  </>
}

export function Goals() {
  const { s, open, today } = useApp(), { m, r } = useMoney()
  return <>
    <div className="head"><h1>Goals<Info>The monthly amount is held back from what's safe to spend.</Info></h1><button className="primary" onClick={() => open({ k: 'goal' })}><Icon n="add" />Add</button></div>
    {s.goals.length ? <div className="goals">{s.goals.map(g => {
      const q = goalPlan(g, today), warn = q.status === 'behind' || q.status === 'missed'
      return <div key={g.id} className="goal"><Tile label={g.name} right={fmtDate(g.due, { day: 'numeric', month: 'short', year: 'numeric' })} value={m(q.saved)} of={`of ${r(g.target)}`} pct={q.saved / g.target * 100}
        mark={q.status === 'done' ? undefined : Math.min(100, q.expected / g.target * 100)} left={q.left ? `${m(q.left)} to go` : 'Reached'} end={`${Math.floor(q.saved / g.target * 100)}%`} />
        <div className="gfoot"><span>{warn ? <span className="chip warn">▲ {q.status === 'missed' ? 'Date passed' : `${r(q.shortBy)} behind`}</span> : <span className="chip">{q.status === 'done' ? 'Reached' : 'On track'}</span>}{q.now > 0 && <small>{m(q.now)} this month</small>}</span><button onClick={() => open({ k: 'goal', goal: g })}>Edit</button><button onClick={() => open({ k: 'save', goal: g })}>Add money</button></div></div>
    })}</div> : <section className="card"><p className="empty">Goals appear here with the monthly amount each one needs. <button className="link" onClick={() => open({ k: 'goal' })}>Add a goal</button></p></section>}
  </>
}

export function Review() {
  const { s, month, up, p, open, today } = useApp(), { m, r } = useMoney(), t = totals(s), lines = catLines(s, month, today), x = p.months[month % 12]
  const started = x.at <= p.now, going = x.at + x.days - 1 > p.now, name = monthName(month), next = monthName(month + 1), had = lines.some(({ c }) => t(c.id, month - 1)), prev = had ? monthName(month - 1).slice(0, 3) : ''
  const head = <div className="head"><h1>Review</h1><MonthPick /></div>
  if (!started) return <>{head}<section className="card"><p className="empty">{name}'s review appears here once the month begins.</p></section></>
  const ch = had && !going ? lines.map(({ c }) => ({ c, d: t(c.id, month) - t(c.id, month - 1) })).filter(v => v.d).sort((a, b) => b.d - a.d) : []
  const ranked = ch.map(v => ({ id: v.c.id, name: v.c.name, d: v.d })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)), tail = ranked.slice(6).reduce((a, v) => a + v.d, 0)
  // Rises first, then falls, largest first. "Other" keeps the rows adding up to the net.
  const shown = [...ranked.slice(0, 6), ...(tail ? [{ id: '', name: 'Other', d: tail }] : [])].sort((a, b) => Number(b.d > 0) - Number(a.d > 0) || Math.abs(b.d) - Math.abs(a.d)), max = Math.max(1, ...shown.map(v => Math.abs(v.d))), net = ch.reduce((a, v) => a + v.d, 0)
  const over = lines.filter(v => v.left < 0).sort((a, b) => a.left - b.left), got = s.cats.filter(c => c.kind === 'income').reduce((a, c) => a + t(c.id, month), 0), diff = x.plan - x.actual
  // Suggest next month's limit from the last three months when it differs by more than 10%.
  const unit = 10 ** digitsOf(s.currency) * 5, ms = [month - 2, month - 1, month].filter(k => k >= monthOf(s.start))
  const tips = !going ? lines.map(({ c }) => ({ c, now: limitFor(c, month + 1), to: Math.ceil(ms.reduce((a, k) => a + t(c.id, k), 0) / Math.max(1, ms.length) / unit) * unit })).filter(v => v.now && v.to && Math.abs(v.to - v.now) > v.now * .1) : []
  const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${m(Math.abs(n))}`
  return <>{head}
    <Stats items={[{ label: 'Spent', value: r(x.actual), sub: going ? 'so far' : name }, { label: 'Budget', value: x.plan ? r(x.plan) : '—', sub: name }, { label: diff < 0 ? 'Over' : 'Under', value: x.plan ? r(Math.abs(diff)) : '—', sub: going ? 'so far' : 'budget', bad: diff < 0 && x.plan > 0 }, { label: 'Received', value: r(got), sub: name }]} />
    <div className="g2 top0">
      <section className="card"><header><div className="lead"><h2>Spending change</h2><p>{ch.length ? signed(net) : '—'}<span>{prev && `vs ${prev}`}</span></p></div></header>{shown.length ? <ul className="moves">{shown.map(({ id, name, d }) => <li key={id}><span>{name}</span><b className={d > 0 ? 'bad' : 'in'}>{signed(d)}</b><i><i className={d > 0 ? 'up' : 'down'} style={{ width: `${Math.abs(d) / max * 100}%` }} /></i></li>)}</ul> : <p className="empty">{going ? `The comparison appears when ${name} ends.` : had ? 'No category changed.' : 'Comparisons need spending in the month before.'}</p>}</section>
      <Card title="Over budget" side={<span className="muted">{over.length || ''}</span>}>{over.length ? <ul className="mini">{over.map(v => <li key={v.c.id}><button className="row" data-tip={lineTip(v, m)} onClick={() => open({ k: 'cat', id: v.c.id })}><b>{v.c.name}</b><Bullet x={v} /><Left x={v} /></button></li>)}</ul> : <p className="empty">{x.plan ? 'Every category is within its limit.' : 'Set limits to see this.'}</p>}</Card>
    </div>
    <Card title={`${next} limits`} side={<Info>Suggested from your average over the last three months, where it differs from the limit by more than 10%.</Info>}>{tips.length ? <><div className="adj th" aria-hidden="true"><span>Category</span><span>Limit</span><span>Average</span><span /></div><ul className="rows">{tips.map(({ c, now, to }) => <li key={c.id} className="adj"><b>{c.name}</b><span className="num soft">{r(now)}</span><span className="num">{r(to)}</span>
      <button onClick={() => up((s: State) => ({ ...s, cats: s.cats.map(v => v.id === c.id ? setLimit(v, month + 1, to, false) : v) }), `${c.name} set to ${r(to)} for ${next}`, true)}>Set {r(to)}</button></li>)}</ul></> : <p className="empty">{going ? `Suggestions appear when ${name} ends.` : 'Limits already match your spending.'}</p>}</Card>
  </>
}
