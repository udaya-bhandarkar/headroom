import { useState, type ReactNode } from 'react'
import { CalendarClock, ChartLine, Import, Plus, Search, Target, UserRound } from 'lucide-react'
import { activeDay, carry, everyday, goalPlan, idx, isEveryday, iso, kindOf, limitFor, monthDays, monthName, monthOf, MONTHS, monthStart, occurrences, pending, safeToSpend, savedIn, setLimit, shift, totals, yearlyCost, yearOf, type Cat, type Freq, type Projection, type Rec, type State, type Tx } from './engine.ts'
import { fmtDate, fmtNear, LONG, MonthStep, useApp, useMoney, YearStep, type Route } from './ctx.tsx'
import { Bar, Empty, Err, H2, Row, Tile } from './ui.tsx'
import { Back, Shell } from './shell.tsx'
import { useSync } from './cloud.ts'

export const FREQ: Record<Freq, string> = { weekly: 'Weekly', fortnightly: 'Every 2 weeks', fourweekly: 'Every 4 weeks', monthly: 'Monthly', quarterly: 'Every 3 months', yearly: 'Yearly' }
const total = (a: { amount: number }[]) => a.reduce((n, x) => n + x.amount, 0)
const lastOf = (m: number) => iso(monthStart(m + 1) - 1)

/** Each repeating item with its next date and how much of it is still to come this month. */
function upcoming(s: State, today: string) {
  const day = activeDay(s, today), end = lastOf(monthOf(day)), kind = kindOf(s)
  const all = s.recs.map(rec => {
    const until = shift(rec.start > day ? rec.start : day, 366)
    return { rec, next: pending(s, rec, until)[0] ?? occurrences(rec, until).find(d => d > day), due: pending(s, rec, end).length * rec.amount }
  }).sort((a, b) => (a.next ?? '9') < (b.next ?? '9') ? -1 : 1)
  const bills = all.filter(x => kind(x.rec.cat) === 'expense'), now = bills.filter(x => x.due)
  return { bills, pay: all.filter(x => kind(x.rec.cat) === 'income'), now, due: now.reduce((n, x) => n + x.due, 0), month: monthName(monthOf(day)) }
}
/** What goals take out of a month: planned from now on, and what was really saved before that. */
function goalsIn(s: State, month: number, today: string) {
  const cur = monthOf(activeDay(s, today))
  return s.goals.reduce((n, g) => { const q = goalPlan(g, activeDay(s, today)); return n + (month === cur ? q.monthly : month < cur ? savedIn(g, month) : month <= q.dueM && q.status !== 'missed' ? q.later : 0) }, 0)
}
const dayName = (d: string, today: string) => d === today ? 'Today' : d === shift(today, -1) ? 'Yesterday' : fmtNear(d, today)
const byDay = (list: Tx[]) => Object.entries(Object.groupBy(list, t => t.date)).sort(([a], [b]) => a < b ? 1 : -1) as [string, Tx[]][]

function EntryRow({ t }: { t: Tx }) {
  const { s, open } = useApp(), { m } = useMoney(), c = s.cats.find(c => c.id === t.cat)!, inc = c.kind === 'income', name = t.note || c.name
  return <Row onClick={() => open({ k: 'tx', id: t.id })} lead={<Tile cat={c.id} />} title={name} detail={[name !== c.name && c.name, t.group && 'Split'].filter(Boolean).join(' · ')}
    value={<span className={inc ? 'text-gain' : ''}>{inc && '+'}{m(t.amount)}</span>} />
}
const Dot = ({ x, y }: { x: number; y: number }) => <span aria-hidden className="absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-lamp ring-4 ring-night" style={{ left: `${x}%`, top: `${y}%` }} />
const stroke = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round', vectorEffect: 'non-scaling-stroke' } as const

/** Everyday spending so far, against spending the month's budget evenly. */
function SpendingChart({ upTo, budget, month }: { upTo: number[]; budget: number; month: number }) {
  const { r } = useMoney(), days = monthDays(month), n = upTo.length, spent = upTo[n - 1], top = Math.max(budget, spent, 1) * 1.03
  const x = (d: number) => d / days * 100, y = (v: number) => 100 - v / top * 100, line = `M0 100 ${upTo.map((v, i) => `L${x(i + 1)} ${y(v)}`).join(' ')}`, name = monthName(month)
  return <figure className="mt-3">
    <div className="relative h-28 lg:h-48">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" role="img" aria-label={`${r(spent)} of everyday spending by day ${n} of ${name}.${budget > 0 ? ` An even pace would be ${r(budget * n / days)}.` : ''}`}>
        <path d={`${line} L${x(n)} 100 Z`} className="fill-dusk" /><path d="M0 100 H100" className="stroke-mist/40" strokeWidth={1} {...stroke} />
        {budget > 0 && <path d={`M0 100 L100 ${y(budget)}`} className="stroke-mist" strokeWidth={1.5} strokeDasharray="2 6" {...stroke} />}
        <path d={line} className="stroke-lamp" strokeWidth={3} {...stroke} /></svg>
      <Dot x={x(n)} y={y(spent)} />
      {budget > 0 && spent <= budget && <span aria-hidden className={`absolute text-[0.8125rem] text-mist ${n / days > .55 && n / days < .9 ? 'top-0 left-[35%]' : 'top-0 right-[24%]'}`}>Expected pace</span>}
    </div>
    <figcaption className="relative mt-1.5 flex justify-between text-[0.8125rem] text-mist"><span className={x(n) < 24 ? 'invisible' : ''}>1 {name}</span>
      <span className="absolute -translate-x-1/2" style={{ left: `${Math.min(95, Math.max(5, x(n)))}%` }}>Today</span><span className={x(n) > 74 ? 'invisible' : ''}>{days} {name}</span></figcaption>
  </figure>
}

export function Today() {
  const { s, today, current, open } = useApp(), { m, r } = useMoney(), day = activeDay(s, today), k = safeToSpend(s, today), name = monthName(k.m), n = +day.slice(8)
  const e = everyday(s, k.m, n), spent = e.upTo[n - 1], ahead = spent - Math.round(e.budget * n / monthDays(k.m)), left = k.perDay - k.spentToday
  const up = upcoming(s, today), next = up.bills.find(x => x.next), pay = up.pay.find(x => x.next), recent = byDay(s.tx.filter(t => t.date <= today)).slice(0, 3)
  const say = (title: string, value: number, text: string) => <><h1 className="mt-3 text-[1.0625rem] font-medium">{title}</h1>
    <p className={`leading-[1.1] font-semibold tracking-[-0.045em] ${m(value).length > 8 ? 'text-[3.5rem] lg:text-[4.75rem]' : 'text-[4.75rem] lg:text-[6.25rem]'}`}>{m(value)}</p><p className="text-[1.0625rem]">{text}</p></>
  const wait = (title: string, text: string, action?: ReactNode) => <><h1 className="mt-3 text-3xl font-semibold tracking-tight">{title}</h1><p className="mt-2 text-[1.0625rem] text-mist">{text}</p>{action}</>
  // A budget started after payday has no pay in its first month, and a refund alone shouldn't start the figure.
  const paid = up.pay.some(x => x.due || s.tx.some(t => t.rec === x.rec.id && monthOf(t.date) === k.m))
  const running = today >= s.start && k.income > 0 && (paid || !pay || k.m > monthOf(s.start))
  return <Shell tab="today" hero={<section className={running ? 'lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-end lg:gap-16' : ''}>
    <div className="lg:pb-7">
      <p className="text-[0.9375rem] text-white">{fmtDate(today, { weekday: 'long', ...LONG })}</p>
      {!pay && !k.income ? wait('Ready when you are', 'Add your pay to see what’s safe to spend each day.', <button type="button" onClick={() => open({ k: 'rec', income: true })} className="btn mt-5 bg-white text-night">Add your pay</button>)
        : !running ? wait(`Your daily figure starts on ${fmtDate(today < s.start ? s.start : `${pay!.next!.slice(0, 7)}-01`, LONG)}`, 'That’s when your next month’s pay counts. You can add entries and set your budget now.')
        : k.left < 0 ? say(`Short for ${name}`, -k.left, 'Spending, bills and goals come to more than this month’s income.')
        : left < 0 ? say('Over for today', -left, k.daysLeft > 1 ? 'A little over. Tomorrow’s figure adjusts for it.' : 'A little over, on the last day of the month.')
        : say('Safe to spend today', left, k.spentToday ? `You’ve spent ${m(k.spentToday)} and still have room.` : 'Nothing spent yet. All of it is yours.')}
    </div>
    {running && <div className="mt-6 lg:mt-0">
      <div className="flex items-baseline justify-between gap-4 text-[0.9375rem]"><p className="flex items-center gap-2"><span aria-hidden className="h-[3px] w-4 rounded-full bg-lamp" /><span><b className="font-semibold">{r(spent)}</b>{e.budget > 0 && ` of ${r(e.budget)}`} everyday</span></p>
        <p className="shrink-0 text-mist">{k.daysLeft === 1 ? 'Last day' : `${k.daysLeft} days left`}</p></div>
      <SpendingChart upTo={e.upTo} budget={e.budget} month={k.m} />
      <p className="mt-3 text-[0.9375rem]">{e.budget <= 0 ? <a href="#budget" className="inline-flex min-h-11 items-center underline underline-offset-4">Set a budget to see your pace</a> : Math.abs(ahead) < 100 ? `Right on pace for ${name}.` : `${r(Math.abs(ahead))} ${ahead < 0 ? 'under' : 'over'} your expected pace for ${name}.`}</p>
    </div>}
  </section>}>
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-20">
      <div>{recent.length ? recent.map(([d, ts]) => <section key={d} className="mb-4"><H2>{dayName(d, today)}</H2><ul>{ts.toReversed().map(t => <EntryRow key={t.id} t={t} />)}</ul></section>)
        : <Empty title="No entries yet">Tap the plus button to add your first one.</Empty>}</div>
      <div><H2 side={up.now.length ? `${up.now.length} ${up.now.length === 1 ? 'bill' : 'bills'}, ${r(up.due)} left in ${up.month}` : undefined}>Coming up</H2><ul>
        {next ? <Row lead={<Tile cat={next.rec.cat} />} title={next.rec.name} detail={fmtNear(next.next!, today)} value={m(next.rec.amount)} chevron onClick={() => { location.hash = 'bills' }} />
          : <Row title="Add your bills" detail="So they’re kept out of what’s safe to spend" chevron onClick={() => open({ k: 'rec' })} />}
        <Row title="Year-end forecast" detail={`31 December ${current.year}`} value={r(current.yearEnd)} chevron onClick={() => { location.hash = 'year' }} /></ul></div>
    </div>
  </Shell>
}

export function Budget() {
  const { s, up, month, today, open, p } = useApp(), { m, r } = useMoney(), [editing, setEditing] = useState(''), [was, setWas] = useState(month)
  if (was !== month) { setWas(month); setEditing('') }
  const t = totals(s), cur = monthOf(activeDay(s, today)), short = monthName(month), end = lastOf(month)
  const lines = s.cats.filter(c => c.kind === 'expense').map(c => {
    const limit = limitFor(c, month), roll = month <= cur ? carry(s, c, month, t) : 0
    return { c, limit, roll, avail: limit + roll, spent: t(c.id, month), due: total(s.recs.filter(x => x.cat === c.id).flatMap(x => pending(s, x, end).filter(d => monthOf(d) === month).map(() => x))) }
  })
  const plan = lines.reduce((n, x) => n + x.limit, 0), budget = lines.reduce((n, x) => n + x.avail, 0), spent = lines.reduce((n, x) => n + x.spent, 0)
  const income = p.months[month % 12].income, goals = goalsIn(s, month, today), spare = income - plan - goals
  // The same stretch of last month, so a half-finished month compares fairly.
  const ids = new Set(s.cats.filter(isEveryday).map(c => c.id)), stop = month === cur ? today.slice(8) : '31', upTo = (k: number) => total(s.tx.filter(x => ids.has(x.cat) && monthOf(x.date) === k && x.date.slice(8) <= stop))
  const last = upTo(month - 1), change = upTo(month) - last, before = monthName(month - 1)
  return <Shell tab="budget" hero={<>
    <h1 className="sr-only">Budget</h1><MonthStep />
    <div className="lg:mt-4 lg:grid lg:grid-cols-2 lg:items-end lg:gap-16">
      <div><p className="mt-4 text-[1.0625rem]">{!budget && !spent ? 'No budget set yet' : spent > budget ? 'Over budget by' : 'Left in the budget'}</p><p className="big">{r(Math.abs(budget - spent))}</p><p className="text-[1.0625rem] text-mist">{r(spent)} of {r(budget)} spent</p></div>
      <dl className="mt-6 grid grid-cols-3 text-[0.9375rem] lg:mt-0">{([['Income', income], ['Goals', goals], [spare < 0 ? 'Over-assigned' : 'Unassigned', Math.abs(spare)]] as const).map(([name, v]) => <div key={name}><dt className="text-mist">{name}</dt><dd className="text-xl font-semibold">{r(v)}</dd></div>)}</dl>
    </div></>}>
    {month <= cur && last > 0 && <p className="mb-5 text-[1.0625rem]">{!change ? `Everyday spending matches ${before}.` : <>Everyday spending is <b className="font-semibold">{r(Math.abs(change))} {change < 0 ? 'less' : 'more'}</b> than {month === cur ? 'by this day in' : 'in'} {before}.</>}</p>}
    <H2 side="Tap to change a limit">Categories</H2>
    <ul className="lg:grid lg:grid-cols-2 lg:gap-x-16">{lines.map(({ c, limit, roll, avail, spent, due }) => <li key={c.id} className="border-b border-line">
      <button type="button" aria-expanded={editing === c.id} onClick={() => setEditing(editing === c.id ? '' : c.id)} className="flex w-full items-center gap-3.5 rounded-lg py-3 text-left"><Tile cat={c.id} />
        <span className="min-w-0 flex-1"><span className="flex justify-between gap-3 text-[1.0625rem] font-medium"><span className="min-w-0 break-words">{c.name}</span><span className={`shrink-0 font-semibold ${spent > avail ? 'text-warn' : !avail ? 'text-quiet' : ''}`}>{!avail && !spent ? 'No limit' : `${r(Math.abs(avail - spent))} ${spent > avail ? 'over' : 'left'}`}</span></span>
          <span className="my-1.5 block"><Bar value={spent} max={avail} /></span>
          <span className="block text-[0.9375rem] text-quiet">{r(spent)} of {r(avail)}{due > 0 && ` · ${r(due)} due`}{roll !== 0 && ` · ${r(Math.abs(roll))} ${roll > 0 ? 'carried over' : 'overspent before'}`}</span></span></button>
      {editing === c.id && <Limit c={c} month={short} value={limit} onEdit={() => open({ k: 'cat', id: c.id })} onSave={(n, on) => { up(s => ({ ...s, cats: s.cats.map(v => v.id === c.id ? setLimit(v, month, n, on) : v) }), `${c.name}: ${m(n)} ${on ? `from ${short} on` : `in ${short}`}`, true); setEditing('') }} />}
    </li>)}</ul>
    <button type="button" className="link mt-3" onClick={() => open({ k: 'cat' })}><Plus size={20} aria-hidden />Add a category</button>
  </Shell>
}
function Limit({ c, month, value, onSave, onEdit }: { c: Cat; month: string; value: number; onSave: (n: number, onwards: boolean) => void; onEdit: () => void }) {
  const { str, parse, symbol } = useMoney(), [text, setText] = useState(str(value)), n = parse(text), bad = n === null || n < 0
  return <form className="pb-3" onSubmit={e => { e.preventDefault(); if (!bad) onSave(n, true) }}>
    <label className="flex h-13 items-center rounded-[0.875rem] bg-key px-4 text-xl font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-action">{symbol}<input autoFocus inputMode="decimal" autoComplete="off" placeholder="0" aria-label={`${c.name} limit`} aria-invalid={bad} value={text} onChange={e => setText(e.target.value)} className="min-w-0 flex-1 pl-1 outline-none" /></label>
    {bad && <div className="mt-2"><Err>Enter an amount, such as 320.</Err></div>}
    <div className="mt-2 flex gap-2"><button type="button" disabled={bad} onClick={() => onSave(n!, false)} className="btn soft flex-1">{month} only</button><button disabled={bad} className="btn main flex-1">From {month} on</button></div>
    <button type="button" className="link mt-1" onClick={onEdit}>Rename, carry over or delete</button>
  </form>
}

export function Entries() {
  const { s, open, month, today } = useApp(), { m } = useMoney(), [all, setAll] = useState(false), [text, setText] = useState(''), [cat, setCat] = useState(''), [n, setN] = useState(200)
  const kind = kindOf(s), name = new Map(s.cats.map(c => [c.id, c.name])), needle = text.trim().toLowerCase()
  const hits = s.tx.filter(t => (all || monthOf(t.date) === month) && (!cat || t.cat === cat || kind(t.cat) === cat) && (!needle || `${t.note} ${name.get(t.cat)} ${m(t.amount)} ${t.amount / 100}`.toLowerCase().includes(needle))).toSorted((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0)
  const sums = (k: string) => total(hits.filter(t => kind(t.cat) === k))
  return <Shell tab="entries" hero={<>
    <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold tracking-tight">Entries</h1><button type="button" onClick={() => open({ k: 'import' })} className="flex h-11 items-center gap-2 text-base font-medium text-mist"><Import size={19} aria-hidden /> Import CSV</button></div>
    <div className="mt-2 flex items-center justify-between gap-4"><div className="min-w-0 flex-1 lg:flex-none">{all ? <p className="flex h-11 items-center text-lg font-semibold">All time</p> : <MonthStep />}</div>
      <button type="button" aria-pressed={all} onClick={() => setAll(!all)} className={`h-11 shrink-0 rounded-full px-4 text-base font-medium ${all ? 'bg-white text-night' : 'bg-dusk text-white'}`}>All time</button></div>
    <p className="mt-2 text-[1.0625rem]">{m(sums('expense'))} spent <span className="text-mist">· {m(sums('income'))} in</span></p></>}>
    <div className="mb-5 flex gap-2">
      <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-[0.875rem] bg-key px-3.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-action"><Search size={20} aria-hidden className="shrink-0 text-quiet" />
        <input id="search" type="search" aria-label="Search entries" placeholder="Search" value={text} onChange={e => setText(e.target.value)} className="min-w-0 flex-1 text-[1.0625rem] outline-none placeholder:text-quiet" /></label>
      <select aria-label="Category" value={cat} onChange={e => setCat(e.target.value)} className="h-12 w-36 rounded-[0.875rem] pr-9 pl-3 text-base font-medium"><option value="">All types</option><option value="expense">All spending</option><option value="income">All income</option>{s.cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
    </div>
    {!hits.length && (!s.tx.length ? <Empty title="No entries yet">Tap the plus button, or import a file from your bank.</Empty> : <Empty title="Nothing here">{needle || cat ? 'Try another word, category or month.' : `No entries in ${monthName(month)}.`}</Empty>)}
    {byDay(hits.slice(0, n)).map(([d, ts]) => { const out = total(ts.filter(t => kind(t.cat) === 'expense')); return <section key={d} className="mb-4"><H2 side={out ? m(out) : undefined}>{dayName(d, today)}</H2><ul>{ts.toReversed().map(t => <EntryRow key={t.id} t={t} />)}</ul></section> })}
    {hits.length > n && <button type="button" className="btn soft w-full" onClick={() => setN(n + 200)}>Show {Math.min(200, hits.length - n)} more</button>}
  </Shell>
}

export function More() {
  const { s, today, current, sample } = useApp(), { r } = useMoney(), { email, label } = useSync(), b = upcoming(s, today), kept = goalsIn(s, monthOf(activeDay(s, today)), today)
  const rows: [Route, string, string, typeof Target][] = [['bills', 'Bills', b.due ? `${r(b.due)} still due in ${b.month}` : b.bills.length ? `All paid for ${b.month}` : 'Rent, energy and subscriptions', CalendarClock], ['goals', 'Goals', s.goals.length ? `${r(kept)} a month set aside` : 'Save towards something', Target],
    ['year', 'Year', `${r(current.yearEnd)} forecast for 31 December`, ChartLine], ['account', 'Account and settings', sample ? 'Not used with sample data' : email ? label || 'Signed in' : 'Not signed in', UserRound]]
  return <Shell tab="more" hero={<h1 className="text-2xl font-semibold tracking-tight">More</h1>}><ul className="lg:max-w-xl">{rows.map(([to, name, detail, Icon]) =>
    <Row key={to} title={name} detail={detail} chevron onClick={() => { location.hash = to }} lead={<span className="flex size-11 shrink-0 items-center justify-center rounded-[0.8125rem] bg-key-down text-night"><Icon size={22} aria-hidden /></span>} />)}</ul></Shell>
}

export function Bills() {
  const { s, today, open } = useApp(), { m, r } = useMoney(), b = upcoming(s, today), day = activeDay(s, today), some = s.recs.length > 0
  const row = ({ rec, next }: { rec: Rec; next?: string }) => { const inc = b.pay.some(x => x.rec === rec); return <Row key={rec.id} lead={<Tile cat={rec.cat} />} title={rec.name} detail={`${FREQ[rec.freq]} · ${next ? fmtNear(next, today) : 'Finished'}`} onClick={() => open({ k: 'rec', rec })} value={<span className={inc ? 'text-gain' : ''}>{inc && '+'}{m(rec.amount)}</span>} /> }
  const list = (title: string, items: typeof b.bills, side?: string) => items.length > 0 && <section className="mb-6"><H2 side={side}>{title}</H2><ul>{items.map(row)}</ul></section>
  return <Shell tab="more" hero={<><Back title="Bills" />{some && <><p className="mt-4 text-[1.0625rem]">Still due in {b.month}</p><p className="big">{r(b.due)}</p><p className="text-[1.0625rem] text-mist">Bills average {r(b.bills.reduce((n, x) => n + yearlyCost(x.rec, day), 0) / 12)} a month</p></>}</>}>
    {!some && <Empty title="No bills yet">Add rent, energy or your pay once. Each one records itself when its date arrives.</Empty>}
    <div className="lg:grid lg:grid-cols-2 lg:gap-16">{list('Due this month', b.now, `${b.now.length} ${b.now.length === 1 ? 'bill' : 'bills'}`)}<div>{list('Later', b.bills.filter(x => !x.due))}{list('Income', b.pay)}</div></div>
    <button type="button" onClick={() => open({ k: 'rec' })} className="btn soft w-full lg:w-60"><Plus size={20} aria-hidden />Add a bill or pay</button>
  </Shell>
}

export function Goals() {
  const { s, open, today } = useApp(), { r } = useMoney(), day = activeDay(s, today)
  return <Shell tab="more" hero={<><Back title="Goals" />{s.goals.length > 0 && <><p className="mt-4 text-[1.0625rem]">Set aside each month</p><p className="big">{r(goalsIn(s, monthOf(day), today))}</p><p className="text-[1.0625rem] text-mist">Already kept out of what’s safe to spend</p></>}</>}>
    {!s.goals.length ? <Empty title="No goals yet">Name something you’re saving for and when you need it. Headroom works out the monthly amount.</Empty>
      : <ul className="lg:grid lg:grid-cols-2 lg:gap-16">{s.goals.map(g => { const q = goalPlan(g, day), late = q.status === 'behind' || q.status === 'missed'; return <li key={g.id} className="border-b border-line py-5 first:pt-1 lg:pt-1">
        <div className="flex items-baseline justify-between gap-4"><h2 className="min-w-0 text-xl font-semibold break-words">{g.name}</h2><p className={`shrink-0 text-[0.9375rem] font-medium ${late ? 'text-warn' : 'text-gain'}`}>{q.status === 'done' ? 'Reached' : q.status === 'missed' ? 'Date passed' : late ? `${r(q.shortBy)} behind` : 'On track'}</p></div>
        <p className="mt-2 mb-2.5 text-[1.0625rem]"><b className="text-2xl font-semibold">{r(q.saved)}</b> <span className="text-quiet">of {r(g.target)}</span></p><Bar value={Math.min(q.saved, g.target)} max={g.target} />
        <p className="mt-2.5 text-[1.0625rem] text-quiet">{q.status === 'done' ? 'You have all of it.' : q.status === 'missed' ? `${r(q.left)} short. Choose a new date to carry on.` : `${r(q.monthly)} a month gets you there by ${fmtDate(g.due, { ...LONG, year: 'numeric' })}.`}</p>
        <div className="mt-3 flex gap-2"><button type="button" onClick={() => open({ k: 'save', goal: g })} className="btn soft flex-1">Add money</button><button type="button" onClick={() => open({ k: 'goal', goal: g })} className="btn soft flex-1">Edit</button></div></li> })}</ul>}
    <button type="button" onClick={() => open({ k: 'goal' })} className="btn soft mt-6 w-full lg:w-60"><Plus size={20} aria-hidden />Add a goal</button>
  </Shell>
}

/** Month-end balances: solid up to today, dashed from there. */
function Balance({ p }: { p: Projection }) {
  const { s } = useApp(), { r } = useMoney(), from = Math.max(0, idx(s.start) - p.first), ends = p.months.map(x => x.at + x.days - 1), at = (i: number): [number, number] => [(i + 1) / p.days * 100, p.balance[i]]
  const start: [number, number] = [from / p.days * 100, from ? p.balance[from - 1] : p.before], live = p.now >= from
  const solid = live ? [start, ...ends.filter(e => e >= from && e < p.now).map(at), at(p.now)] : [], dashed = [live ? at(p.now) : start, ...ends.filter(e => e > p.now && e >= from).map(at)]
  const all = [...solid, ...dashed].map(x => x[1]), top = Math.max(...all, 1), low = Math.min(...all, 0), span = (top - low) * 1.05, y = (v: number) => 100 - (v - low) / span * 100, x = live ? at(p.now)[0] : 0
  const path = (ps: [number, number][]) => ps.map(([a, v], i) => `${i ? 'L' : 'M'}${a} ${y(v)}`).join('')
  return <figure className="mt-5 lg:mt-0"><div className="relative h-28 lg:h-44">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full overflow-visible" role="img" aria-label={`Balance through ${p.year}, ending near ${r(p.yearEnd)}`}>
      {live && <path d={`${path(solid)}L${x} ${y(0)}L${start[0]} ${y(0)}Z`} className="fill-dusk" />}<path d={`M0 ${y(0)}H100`} className="stroke-mist/40" strokeWidth={1} {...stroke} />
      {dashed.length > 1 && <path d={path(dashed)} className="stroke-lamp" strokeWidth={2.5} strokeDasharray="2 6" {...stroke} />}{live && <path d={path(solid)} className="stroke-lamp" strokeWidth={3} {...stroke} />}</svg>
    {live && p.now < p.days - 1 && <Dot x={x} y={y(p.balance[p.now])} />}</div>
    <figcaption className="relative mt-1.5 flex justify-between text-[0.8125rem] text-mist"><span className={live && x < 24 ? 'invisible' : ''}>January</span>{live && p.now < p.days - 1 && <span className="absolute -translate-x-1/2" style={{ left: `${Math.min(95, Math.max(5, x))}%` }}>Today</span>}<span className={live && x > 74 && p.now < p.days - 1 ? 'invisible' : ''}>December</span></figcaption></figure>
}
export function Year() {
  const { s, p, today, setMonth } = useApp(), { r } = useMoney(), cur = monthOf(activeDay(s, today)), base = p.year * 12, over = p.now === p.days - 1, known = p.year >= yearOf(s.start)
  const bars = p.months.map((x, i) => ({ ...x, m: base + i, seen: x.actual > 0 || base + i >= monthOf(s.start) && base + i <= cur && today >= s.start })), done = bars.filter(b => b.seen)
  const top = Math.max(...bars.map(b => Math.max(b.plan, b.actual)), 1) * 1.08, within = done.filter(b => b.actual <= b.plan).length, now = Math.max(0, p.now), dip = known ? p.balance.findIndex((v, i) => i >= now && v < 0) : -1, plan = (bars.find(b => b.m === cur) ?? bars[0]).plan
  return <Shell tab="more" hero={<><Back title="Year" /><YearStep />
    {known && <div className="lg:grid lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-end lg:gap-16"><div>
      <p className="mt-3 text-[1.0625rem]">{over ? 'Balance on' : 'Forecast for'} 31 December</p><p className={p.yearEnd < 0 || r(p.yearEnd).length > 9 ? 'text-5xl leading-tight font-semibold tracking-[-0.04em]' : 'big'}>{r(p.yearEnd)}</p>
      <p className="text-[1.0625rem] text-mist">{p.now >= 0 && !over ? `${r(p.balance[p.now])} in hand today` : over ? 'How the year ended' : 'If your budget stays as it is'}{p.inGoals > 0 && `, plus ${r(p.inGoals)} in goals${p.now >= 0 && !over ? ' by then' : ''}`}</p>
      {dip >= 0 && !over && <p role="status" className="mt-2 text-[1.0625rem] font-medium text-lamp">Could drop below zero on {fmtDate(iso(p.first + dip), LONG)}.</p>}</div><Balance p={p} /></div>}</>}>
    {!done.length ? known ? <Empty title={`${p.year} hasn’t started`}>The forecast carries on from {p.year - 1}. Months fill in as you spend.</Empty> : <Empty title={`Nothing recorded in ${p.year}`}>Entries dated in {p.year} would appear here.</Empty>
      : <section><H2 side={plan ? `Budget ${r(plan)}` : undefined}>Spending by month</H2>
        <ul className="mt-4 grid h-44 grid-cols-12 items-end gap-1.5 lg:gap-5">{bars.map((b, i) => <li key={i} className="relative h-full"><button type="button" onClick={() => { setMonth(b.m); location.hash = 'budget' }} className="flex h-full w-full items-end" aria-label={`${MONTHS[i]}: ${b.seen ? `${r(b.actual)}${b.plan && b.actual > b.plan ? ', over budget' : ''}` : 'nothing yet'}. Open its budget`}>
          <span className={`w-full rounded-t-md ${!b.seen ? 'bg-key' : b.plan && b.actual > b.plan ? 'bg-warn' : 'bg-action'}`} style={{ height: `${(b.seen ? b.actual : b.plan) / top * 100}%` }} /></button>
          {b.plan > 0 && <span aria-hidden className="pointer-events-none absolute -inset-x-[3px] border-t border-dashed border-quiet lg:-inset-x-2.5" style={{ bottom: `${b.plan / top * 100}%` }} />}</li>)}</ul>
        <div aria-hidden className="mt-2 grid grid-cols-12 gap-1.5 text-center text-[0.8125rem] text-quiet lg:gap-5">{MONTHS.map(x => <span key={x}>{x[0]}</span>)}</div>
        {plan > 0 && <p className="mt-4 text-[1.0625rem] text-quiet">{within} of {done.length} {done.length === 1 ? 'month' : 'months'} within budget{over ? '' : ' so far'}.</p>}</section>}
  </Shell>
}
