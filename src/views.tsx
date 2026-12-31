import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { CalendarDays, ChartLine, Import, Search, Target, UserRound } from 'lucide-react'
import { activeDay, everyday, goalIn, goalNote, goalPlan, goalsOf, idx, iso, kindOf, monthDays, monthName, monthOf, MONTHS, monthStart, paysNext, safeToSpend, savedIn, setLimit, shift, totals, limitFor, yearlyCost, yearOf, type Goal, type State, type Tx } from './engine.ts'
import { fmtDate, fmtNear, LONG, MonthStep, useApp, useMoney, YearStep, type Route } from './ctx.tsx'
import { Bar, Dot, Empty, Err, H2, Logo, Row, shut, useWide } from './ui.tsx'
import { Figures, NewEntry, Shell, type Figure } from './shell.tsx'
import { budgetLines, dayIn, dues, freqName, goalsIn, lastOf, newest, total, upcoming, type Due, type Line } from './figures.ts'
import { EntryForm, GoalForm, RecForm, SaveForm } from './dialogs.tsx'
import { brandOf } from './brands.ts'
import { useSync } from './cloud.ts'

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const stroke = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round', vectorEffect: 'non-scaling-stroke' } as const
/** An entry's or a bill's line in a list. */
function Item({ note, cat, detail, amount, income, onClick }: { note: string; cat: string; detail?: ReactNode; amount: number; income?: boolean; onClick?: () => void }) {
  const { m } = useMoney()
  return <Row lead={<Logo note={note} cat={cat} className="size-9 rounded-lg lg:size-8" />} title={note} detail={detail} onClick={onClick} value={<span className={income ? 'text-gain' : ''}>{income && '+'}{m(amount)}</span>} />
}

/** The month day by day: the balance as a line, everyday spending as bars, bills and pay as logos. */
function Timeline({ day, onPick }: { day: string; onPick: (d: string) => void }) {
  const { s, today, current: p } = useApp(), { r } = useMoney(), month = monthOf(activeDay(s, today)), days = monthDays(month), now = dayIn(today, month)
  const from = monthStart(month) - p.first, bal = p.balance.slice(from, from + days), lo = Math.min(...bal), hi = Math.max(...bal), y = (v: number) => hi === lo ? 50 : 100 - (v - lo) / (hi - lo) * 100, x = (i: number) => (i + .5) / days * 100
  const upTo = everyday(s, month, days).upTo, spent = upTo.map((v, i) => v - (upTo[i - 1] ?? 0)), top = Math.max(...spent, 1), due = dues(s, iso(monthStart(month)), lastOf(month))
  const path = (a: number, b: number) => bal.slice(a, b + 1).map((v, i) => `${i ? 'L' : 'M'}${x(a + i)} ${y(v)}`).join(''), at = Math.max(0, now)
  useEffect(() => { const now = document.getElementById('now'), box = now?.closest('.overflow-x-auto'); if (now && box) { const a = now.getBoundingClientRect(), b = box.getBoundingClientRect(); box.scrollLeft += a.left + a.width / 2 - b.left - b.width / 2 } }, [])
  return <div className="mt-2.5 overflow-x-auto max-lg:-mx-5 max-lg:px-5 lg:min-h-52 lg:flex-1"><div className="relative flex h-80 min-w-[46rem] overflow-hidden rounded-xl border border-line lg:h-full lg:min-w-0">
    {bal.map((b, i) => { const d = iso(monthStart(month) + i), here = due.filter(x => x.date === d); return <button key={d} id={i === now ? 'now' : undefined} type="button" aria-pressed={d === day} aria-label={`${fmtDate(d, { weekday: 'long', ...LONG })}. ${i <= now ? `${r(spent[i])} everyday spending` : 'Still to come'}${here.length ? `. ${here.map(h => h.name).join(', ')}` : ''}. ${r(b)} in hand`} onClick={() => onPick(d)}
      className={`relative min-w-0 flex-1 border-l pt-2 focus-visible:-outline-offset-2 ${i && (monthStart(month) + i + 3) % 7 === 0 ? 'border-line' : 'border-transparent'} ${d === day ? 'bg-pick' : 'hover:bg-panel'}`}>
      <span className="absolute inset-x-0 top-2 flex flex-col items-center gap-1">{here.slice(0, 3).map((h, k) => <span key={k} title={`${h.name} ${r(h.amount)}`} className={h.paid ? '' : `rounded-md ring-2 ${h.income ? 'ring-gain/55' : 'ring-warn/55'}`}><Logo note={h.name} cat={h.rec.cat} className="size-[1.375rem] rounded-md" /></span>)}</span>
      <span aria-hidden className="absolute inset-x-[20%] bottom-8 rounded-t-[3px] bg-soft" style={{ height: `${spent[i] / top * 22.5}%` }} />
      <span className={`absolute inset-x-0 bottom-1.5 text-[0.8125rem] ${i === now ? 'font-bold text-action' : i > now ? 'text-quiet' : ''}`}>{i + 1}</span></button> })}
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-[30%] h-[30%]">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full overflow-visible">{now >= 0 && <path d={path(0, at)} stroke="#1b1d22" strokeWidth={2.5} {...stroke} />}{at < days - 1 && <path d={path(at, days - 1)} stroke="#5c616c" strokeWidth={2} strokeDasharray="2 6" {...stroke} />}</svg>
      {now >= 0 && <><span className="absolute size-3 -translate-1/2 rounded-full bg-action ring-3 ring-white" style={{ left: `${x(at)}%`, top: `${y(bal[at])}%` }} />
        <span className={`absolute rounded bg-white/85 px-1 text-[0.8125rem] font-semibold ${x(at) > 90 ? '-translate-x-full' : x(at) < 10 ? '' : '-translate-x-1/2'}`} style={{ left: `${x(at)}%`, top: `calc(${y(bal[at])}% - 2rem)` }}>{r(bal[at])}</span></>}
      {at < days - 4 && <span className="absolute right-1.5 rounded bg-white/85 px-1 text-[0.8125rem] text-quiet" style={{ top: `calc(${y(bal[days - 1])}% + 0.5rem)` }}>{r(bal[days - 1])}</span>}
    </div></div></div>
}
function DayPanel({ day }: { day: string }) {
  const { s, today, current: p, open, show, go } = useApp(), { m, r } = useMoney(), kind = kindOf(s), name = new Map(s.cats.map(c => [c.id, c.name]))
  const made = newest(s.tx.filter(t => t.date === day)), soon = dues(s, day, day).filter(d => !d.paid), out = total(made.filter(t => kind(t.cat) === 'expense'))
  return <><h2 className="text-xl font-semibold tracking-tight max-lg:hidden">{fmtDate(day, { weekday: 'long', ...LONG })}</h2><p className="mb-3 text-quiet">{out ? `${m(out)} spent` : day > today ? soon.length ? `${m(total(soon))} due` : 'Nothing due' : 'Nothing spent'}</p>
    {made.length + soon.length > 0 && <ul className="border-t border-line">{made.map(t => <Item key={t.id} note={t.note || name.get(t.cat)!} cat={t.cat} detail={name.get(t.cat)} amount={t.amount} income={kind(t.cat) === 'income'} onClick={() => show(t)} />)}
      {soon.map((d, i) => <Item key={i} note={d.name} cat={d.rec.cat} detail={d.income ? 'Pay due' : 'Bill due'} amount={d.amount} income={d.income} onClick={() => go('bills')} />)}</ul>}
    <p className="mt-5 text-sm text-quiet">{day > today ? 'Forecast in hand' : 'In hand at the end of the day'}</p><p className="text-[1.75rem] leading-tight font-semibold tracking-tight">{r(p.balance[idx(day) - p.first])}</p>
    <button type="button" className="btn mt-4 w-full" onClick={() => open({ k: 'tx', date: day })}>Add to this day</button></>
}

/** A summary. On a laptop it all fits without scrolling: the chart takes whatever height is left. */
export function Today() {
  const { s, today, open, show } = useApp(), { m, r } = useMoney(), wide = useWide(), day = activeDay(s, today), k = safeToSpend(s, today), name = monthName(k.m), n = +day.slice(8), [pick, setPick] = useState(''), kind = kindOf(s)
  const e = everyday(s, k.m, n), spent = e.upTo[n - 1], pace = Math.round(e.budget * n / monthDays(k.m)), ahead = spent - pace, left = k.perDay - k.spentToday
  const up = upcoming(s, today), pay = up.pay.find(x => x.next), soon = dues(s, day, shift(day, 31)).filter(d => !d.paid).slice(0, wide ? 3 : 6), recent = newest(s.tx.filter(t => t.date <= today)).slice(0, wide ? 3 : 6)
  // A budget started after payday has no pay in its first month, and a refund alone shouldn't start the figure.
  const paid = up.pay.some(({ rec }) => { const late = paysNext(s, rec) ? 1 : 0; return s.tx.some(t => t.rec === rec.id && t.date >= s.start && monthOf(t.date) + (t.next ? 1 : 0) === k.m) || dues(s, iso(monthStart(k.m - late)), lastOf(k.m - late)).some(d => !d.paid && d.rec === rec) })
  const running = today >= s.start && k.income > 0 && (paid || !pay || k.m > monthOf(s.start))
  const first: Figure = k.left < 0 ? [`Short for ${name}`, m(-k.left), 'warn'] : left < 0 ? ['Over for today', m(-left), 'warn'] : ['Safe to spend today', m(left)]
  const say = k.left < 0 ? 'Spending, bills and goals come to more than this month’s income.' : left < 0 ? k.daysLeft > 1 ? 'A little over. Tomorrow’s figure adjusts for it.' : 'A little over, on the last day of the month.' : ''
  const start = pay && (today < s.start ? s.start : iso(monthStart(monthOf(pay.next!) + (paysNext(s, pay.rec) ? 1 : 0))))
  const steps: [string, string, string, () => void][] = [
    ...(!pay && !k.income ? [['Add your pay', 'Then you’ll see what’s safe to spend each day.', 'Add pay', () => open({ k: 'rec', income: true })] as [string, string, string, () => void]] : []),
    ...(!up.bills.length ? [['Add your bills', 'Rent, energy and subscriptions, so they come out first.', 'Add a bill', () => open({ k: 'rec' })] as [string, string, string, () => void]] : []),
    ...(!budgetLines(s, k.m, today).some(x => x.limit) ? [['Set your budget', 'A monthly limit for groceries, eating out and the rest.', 'Set limits', () => { location.hash = 'budget' }] as [string, string, string, () => void]] : []),
    ...(!s.goals.length ? [['Save towards something', 'Headroom works out the monthly amount.', 'Add a goal', () => open({ k: 'goal' })] as [string, string, string, () => void]] : []),
    ...(s.tx.filter(t => !t.rec).length < 3 ? [['Bring in past spending', 'Import a file from your bank.', 'Import', () => open({ k: 'import' })] as [string, string, string, () => void]] : []),
  ]
  return <Shell tab="today" title={fmtDate(today, { weekday: 'long', ...LONG })} actions={<NewEntry />} aside={<DayPanel day={pick || day} />} label={fmtDate(pick || day, { weekday: 'long', ...LONG })} sheet={!!pick} onClose={() => setPick('')}>
    {running ? <Figures list={[first, [`Left until ${fmtDate(lastOf(k.m), LONG)}`, r(k.left)], [`Spent in ${name}`, r(k.spent)], ['Bills still due', r(k.bills)]]} />
      : <section className="border-b border-line px-5 pt-2 pb-5 lg:px-6"><p className="text-2xl font-semibold tracking-tight">{start ? `Your daily figure starts on ${fmtDate(start, LONG)}` : 'Ready when you are'}</p><p className="mt-1 max-w-xl text-quiet">{start ? 'That’s the month your next pay is for. You can add entries and set your budget now.' : 'Add your pay to see what’s safe to spend each day.'}</p></section>}
    <div className="@container flex flex-1 flex-col px-5 pt-4 pb-8 lg:px-6 lg:pb-5">
      {running && say && <p className="mb-4">{say}</p>}
      {steps.length > 0 && (wide ? <div role="group" aria-label="Set up" className="mb-5 flex flex-wrap gap-2">{steps.map(([t, , , on]) => <button key={t} type="button" className="btn" onClick={on}>{t}</button>)}</div>
        : <ol className="mb-7 border-t border-line">{steps.map(([t, x, b, on]) => <li key={t} className="flex items-center gap-4 border-b border-line py-3"><div className="flex-1"><h2 className="font-semibold">{t}</h2><p className="text-quiet">{x}</p></div><button type="button" className="btn shrink-0" onClick={on}>{b}</button></li>)}</ol>)}
      <H2 side={wide ? 'Line is your balance, bars are everyday spending' : 'Balance and daily spending'}>{name} {Math.floor(k.m / 12)}</H2>
      <Timeline day={pick || day} onPick={setPick} />
      <div className="mt-6 grid gap-x-10 gap-y-7 lg:mt-5 lg:grid-cols-2 lg:gap-y-5 @min-[40rem]:grid-cols-3">
        <section><H2 side={k.daysLeft === 1 ? 'Last day' : `${k.daysLeft} days left`}>Everyday spending</H2>
          <p className="mt-1 mb-3.5 text-[1.625rem] leading-tight font-semibold tracking-tight">{r(spent)} {e.budget > 0 && <span className="text-[0.9375rem] font-normal tracking-normal text-quiet">of {r(e.budget)}</span>}</p>
          {e.budget > 0 ? <><Bar value={spent} max={e.budget} mark={pace} thick /><p className="mt-3">{Math.abs(ahead) < 100 ? `Right on pace for ${name}.` : `${r(Math.abs(ahead))} ${ahead < 0 ? 'under' : 'over'} your expected pace, marked by the line.`}</p></> : <a href="#budget" className="link">Set a budget to see your pace</a>}
          </section>
        {recent.length > 0 && <section><H2>Latest</H2><ul>{recent.map(t => <Item key={t.id} note={t.note || s.cats.find(c => c.id === t.cat)!.name} cat={t.cat} detail={fmtNear(t.date, today)} amount={t.amount} income={kind(t.cat) === 'income'} onClick={() => show(t)} />)}</ul></section>}
        <section><H2 side={k.bills ? `${r(k.bills)} left in ${name}` : undefined}>Coming up</H2>
          {soon.length ? <ul>{soon.map((d, i) => <Item key={i} note={d.name} cat={d.rec.cat} detail={fmtNear(d.date, today)} amount={d.amount} income={d.income} onClick={() => { location.hash = 'bills' }} />)}</ul> : <p className="py-2 text-quiet">Nothing due in the next month.</p>}</section>
      </div></div>
  </Shell>
}

function EntryPanel({ t }: { t: Tx }) {
  const { s, today, go } = useApp(), { r } = useMoney(), month = monthOf(t.date), line = budgetLines(s, month, today).find(x => x.c.id === t.cat), shop = brandOf(t.note)
  const same = shop ? s.tx.filter(x => yearOf(x.date) === yearOf(t.date) && brandOf(x.note) === shop) : []
  return <><p className="text-sm text-quiet">{fmtNear(t.date, today, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</p>
    <EntryForm key={JSON.stringify(t)} t={t} />
    {line && <section className="mt-7"><h3 className="font-semibold">{line.c.name} in {monthName(month)}</h3><p className="mt-1 mb-2 flex justify-between"><span>{r(line.spent)} spent</span>{!line.free && <span className={line.spent > line.avail ? 'text-warn' : ''}>{r(Math.abs(line.avail - line.spent))} {line.spent > line.avail ? 'over' : 'left'}</span>}</p>{!line.free && <Bar value={line.spent} max={line.avail} />}</section>}
    {same.length > 1 && <section className="mt-6 flex items-center gap-3"><Logo note={t.note} cat={t.cat} className="size-9 rounded-lg" /><p><b className="font-semibold">{r(total(same))}</b> at {shop!.name} in {yearOf(t.date)}<span className="block text-sm text-quiet">{same.length} entries</span></p></section>}
    {t.rec && s.recs.some(x => x.id === t.rec) && <button type="button" className="link mt-3" onClick={() => go('bills')}>Recorded from your bills</button>}</>
}
export function Entries() {
  const { s, open, month, today, look, setLook } = useApp(), { m, r } = useMoney(), [cat, setCat] = useState(''), [n, setN] = useState(200)
  const { text, all } = look, kind = kindOf(s), name = new Map(s.cats.map(c => [c.id, c.name])), needle = text.trim().toLowerCase()
  const hits = useMemo(() => newest(s.tx.filter(t => (all || monthOf(t.date) === month) && (!cat || t.cat === cat || kind(t.cat) === cat) && (!needle || `${t.note} ${brandOf(t.note)?.name ?? ''} ${name.get(t.cat)} ${m(t.amount)} ${t.amount / 100}`.toLowerCase().includes(needle)))), [s, all, month, cat, needle])
  const sel = hits.find(t => t.id === look.sel) ?? hits[0], sums = (k: string) => total(hits.filter(t => kind(t.cat) === k)), more = hits.length > n
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || (e.target as HTMLElement).closest('input,select,textarea')) return
      const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0, to = by && hits[hits.indexOf(sel) + by]
      if (to) { e.preventDefault(); setLook({ ...look, sel: to.id }); document.getElementById(`t-${to.id}`)?.scrollIntoView({ block: 'nearest' }) }
      if (sel && (e.key === 'e' || e.key === 's')) { e.preventDefault(); e.key === 's' ? open({ k: 'tx', id: sel.id, split: true }) : document.getElementById('e-note')?.focus() }
    }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  })
  useEffect(() => { if (look.sel) document.getElementById(`t-${look.sel}`)?.scrollIntoView({ block: 'nearest' }) }, [look.sel])
  return <Shell tab="entries" title="Entries" mid={all ? <p className="font-medium">All time</p> : <MonthStep />} actions={<>
    <button type="button" aria-pressed={all} className="btn aria-pressed:bg-pick" onClick={() => setLook({ ...look, all: !all })}>All time</button><button type="button" className="btn max-lg:hidden" onClick={() => open({ k: 'import' })}>Import</button><NewEntry /></>}
    aside={sel && <><EntryPanel t={sel} /><p className="mt-7 flex gap-3 text-[0.8125rem] text-quiet max-lg:hidden"><span><span className="key">↑ ↓</span> Move</span><span><span className="key">E</span> Edit</span><span><span className="key">S</span> Split</span></p></>} label="Entry" sheet={look.open} onClose={() => setLook({ ...look, open: false })}>
    <Figures list={[['Spent', m(sums('expense'))], ['Money in', m(sums('income'))], ['Entries', String(hits.length)]]}>
      <div className="flex gap-2 max-lg:col-span-2 lg:ml-auto"><label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-lg border border-edge px-2.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-action lg:h-9 lg:w-44"><Search size={16} aria-hidden className="shrink-0 text-quiet" /><input id="search" type="search" aria-label="Filter entries" placeholder="Filter" value={text} onChange={e => setLook({ ...look, text: e.target.value })} className="w-full min-w-0 outline-none placeholder:text-quiet" /></label>
        <select aria-label="Category" value={cat} onChange={e => setCat(e.target.value)} className="h-11 w-36 rounded-lg border border-edge pr-7 pl-2.5 lg:h-9"><option value="">All types</option><option value="expense">All spending</option><option value="income">All income</option>{s.cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div></Figures>
    {!hits.length ? !s.tx.length ? <Empty title="No entries yet" action={<button type="button" className="btn" onClick={() => open({ k: 'import' })}><Import size={17} aria-hidden />Import from your bank</button>}>Add your first entry, or bring in past spending from a bank file.</Empty> : <Empty title="Nothing here">{needle || cat ? 'Try another word, category or month.' : `No entries in ${monthName(month)}.`}</Empty>
      : <table className="w-full border-separate border-spacing-0 px-2 pb-6 lg:table-fixed lg:px-3"><thead className="max-lg:sr-only"><tr>{([['Date', 'w-[18%]'], ['Description', 'w-[42%]'], ['Category', 'w-[24%]'], ['Amount', 'w-[16%] num']] as const).map(([h, c]) => <th key={h} scope="col" className={`head sticky top-0 z-10 bg-white ${c}`}>{h}</th>)}</tr></thead>
        <tbody>{hits.slice(0, n).map(t => { const inc = kind(t.cat) === 'income', title = t.note || name.get(t.cat)!, on = t === sel; return <tr key={t.id} id={`t-${t.id}`} onClick={() => setLook({ ...look, sel: t.id, open: true })} className={`cursor-pointer scroll-mt-9 ${on ? 'lg:bg-pick' : 'hover:bg-panel'}`}>
          <td className="cell h-10 text-quiet max-lg:hidden">{fmtNear(t.date, today)}</td>
          <th scope="row" className="cell h-14 lg:h-10"><button type="button" aria-current={on || undefined} className="flex w-full min-w-0 items-center gap-3 text-left font-medium lg:gap-2.5"><Logo note={title} cat={t.cat} className="size-9 rounded-lg lg:size-6.5 lg:rounded-md" /><span className="min-w-0 lg:truncate">{title}<span className="block text-sm font-normal text-quiet lg:hidden">{fmtNear(t.date, today)}{title !== name.get(t.cat) && `, ${name.get(t.cat)}`}</span></span></button></th>
          <td className="cell h-10 max-lg:hidden"><span className="flex items-center gap-2"><Dot cat={t.cat} /><span className="truncate">{name.get(t.cat)}{t.group && <span className="text-quiet">, split</span>}</span></span></td>
          <td className={`cell num h-10 font-medium ${inc ? 'text-gain' : ''}`}>{inc && '+'}{m(t.amount)}</td></tr> })}</tbody></table>}
    {more && <button type="button" className="btn mx-5 mb-6 lg:mx-6" onClick={() => setN(n + 200)}>Show {Math.min(200, hits.length - n)} more</button>}
    <span className="sr-only" role="status">{needle ? `${hits.length} entries, ${r(sums('expense'))} spent` : ''}</span>
  </Shell>
}

function LimitPanel({ x, month }: { x: Line; month: number }) {
  const { s, up, open, today, setMonth } = useApp(), { m, r, str, parse, symbol } = useMoney(), { c } = x, [text, setText] = useState(str(x.limit)), n = parse(text), bad = n === null || n < 0, short = MONTHS[month % 12].slice(0, 3), t = totals(s), cur = monthOf(activeDay(s, today))
  const past = Array.from({ length: 6 }, (_, i) => month - 5 + i).map(k => ({ k, v: t(c.id, k), over: k <= cur && t(c.id, k) > limitFor(c, k) && limitFor(c, k) > 0 })), top = Math.max(...past.map(p => p.v), 1)
  const save = (on: boolean) => up(s => ({ ...s, cats: s.cats.map(v => v.id === c.id ? setLimit(v, month, n!, on) : v) }), `${c.name}: ${m(n!)} ${on ? `from ${short} on` : `in ${short}`}`, true)
  return <><h2 className="text-xl font-semibold tracking-tight max-lg:hidden">{c.name}</h2><p className={`huge ${!x.free && x.spent > x.avail ? 'text-warn' : ''}`}>{x.free ? 'No limit' : `${r(Math.abs(x.avail - x.spent))} ${x.spent > x.avail ? 'over' : 'left'}`}</p>
    <form className="mt-2" onSubmit={e => { e.preventDefault(); if (!bad) { save(true); shut(e.currentTarget) } }}><label className="label">Monthly limit<span className="mt-1 flex h-12 items-center rounded-lg border border-edge bg-white px-3 text-xl font-semibold text-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-action">{symbol}<input inputMode="decimal" autoComplete="off" placeholder="0" aria-invalid={bad} value={text} onChange={e => setText(e.target.value)} onFocus={e => e.target.select()} className="min-w-0 flex-1 pl-0.5 outline-none" /></span></label>
      {bad && <div className="mt-1.5"><Err>Enter an amount, such as 320.</Err></div>}
      <div className="mt-2.5 flex gap-2"><button type="button" disabled={bad || n === x.limit} onClick={e => { save(false); shut(e.currentTarget) }} className="btn flex-1 px-1.5">{short} only</button><button disabled={bad || n === x.limit} className={`btn flex-1 px-1.5 ${bad || n === x.limit ? '' : 'main'}`}>From {short} on</button></div></form>
    <label className="mt-3 flex min-h-11 cursor-pointer items-center justify-between gap-3"><span>Carry over what’s left<span className="block text-sm text-quiet">Overspending carries too</span></span><input type="checkbox" role="switch" checked={c.rollover} onChange={e => { const rollover = e.target.checked; up(s => ({ ...s, cats: s.cats.map(v => v.id === c.id ? { ...v, rollover } : v) }), rollover ? `${c.name} carries over` : `${c.name} starts fresh each month`, true) }} className="relative h-6.5 w-10.5 shrink-0 cursor-pointer appearance-none rounded-full bg-[#8b909c] transition-colors before:absolute before:top-0.5 before:left-0.5 before:size-5.5 before:rounded-full before:bg-white before:transition-transform checked:bg-action checked:before:translate-x-4" /></label>
    <h3 className="mt-5 font-semibold">Six months</h3><div className="mt-2 flex h-32 gap-1.5 text-center text-xs">{past.map(p => <button key={p.k} type="button" aria-label={`${monthName(p.k)}: ${r(p.v)}${p.over ? ', over its limit' : ''}`} onClick={() => setMonth(p.k)} className="flex min-w-0 flex-1 flex-col justify-end"><span>{p.v ? r(p.v) : '–'}</span><span className={`w-full rounded-t-[3px] ${p.over ? 'bg-[#d9694f]' : 'bg-soft'}`} style={{ height: `${p.v / top * 5}rem` }} /><span className="w-full border-t border-line pt-0.5">{monthName(p.k).slice(0, 3)}</span></button>)}</div>
    {past.some(p => p.over) && <p className="mt-1 text-sm text-quiet">Red months went over their limit.</p>}
    <button type="button" className="btn mt-5 w-full" onClick={() => open({ k: 'cat', id: c.id })}>Rename or delete</button></>
}
export function Budget() {
  const { s, month, today, open, p } = useApp(), { r } = useMoney(), [sel, setSel] = useState(''), [tapped, setTapped] = useState(false)
  const lines = budgetLines(s, month, today), sum = (k: 'limit' | 'avail' | 'spent' | 'roll') => lines.reduce((n, x) => n + x[k], 0), plan = sum('limit'), avail = sum('avail'), spent = sum('spent'), free = lines.every(l => l.free)
  const income = p.months[month % 12].income, goals = goalsIn(s, month, today), spare = income - plan - goals, x = lines.find(l => l.c.id === sel) ?? lines.find(l => l.c.id === 'groceries') ?? lines[0]
  const note = (l: Line) => l.roll ? `${r(Math.abs(l.roll))} ${l.roll > 0 ? 'carried over' : 'over from before'}` : l.due ? `${r(l.due)} due` : ''
  const left = (a: number, b: number) => `${r(Math.abs(a - b))} ${b > a ? 'over' : 'left'}`
  return <Shell tab="budget" title="Budget" mid={<MonthStep />} actions={<><button type="button" className="btn" onClick={() => open({ k: 'cat' })}>Add category</button><NewEntry /></>} aside={x && <LimitPanel key={`${x.c.id} ${month} ${x.limit}`} x={x} month={month} />} label={x?.c.name} sheet={tapped} onClose={() => setTapped(false)}>
    <Figures list={[free ? ['No limits yet, spent', r(spent)] : spent > avail ? ['Over budget by', r(spent - avail), 'warn'] : ['Left in the budget', r(avail - spent)], ['Income', r(income)], ['For goals', r(goals)], [spare < 0 ? 'Assigned too much' : 'Not assigned', r(Math.abs(spare))]]} />
    <table className="w-full border-separate border-spacing-0 px-2 pb-8 lg:table-fixed lg:px-3"><thead className="max-lg:sr-only"><tr>{([['Category', 'w-[21%]'], ['Used', 'w-[23%]'], ['Spent', 'w-[11%] num'], ['Limit', 'w-[11%] num'], ['Also counted', 'w-[19%]'], ['Left', 'w-[15%] num']] as const).map(([h, c]) => <th key={h} scope="col" className={`head sticky top-0 z-10 bg-white ${c}`}>{h}</th>)}</tr></thead>
      <tbody>{lines.map(l => <tr key={l.c.id} onClick={() => { setSel(l.c.id); setTapped(true) }} className={`cursor-pointer ${l === x ? 'lg:bg-pick' : 'hover:bg-panel'}`}>
        <th scope="row" className="cell h-11"><button type="button" aria-current={l === x || undefined} className="flex w-full items-center gap-2.5 text-left font-medium max-lg:pt-2.5"><Dot cat={l.c.id} /><span className="min-w-0 break-words">{l.c.name}</span></button><span className="block pt-2 pb-3 lg:hidden">{!l.free && <Bar value={l.spent} max={l.avail} />}<span className="mt-1.5 block text-sm text-quiet">{l.free ? 'No limit' : `${r(l.spent)} of ${r(l.avail)}`}{note(l) && `, ${note(l)}`}</span></span></th>
        <td className="cell max-lg:hidden">{!l.free ? <Bar value={l.spent} max={l.avail} /> : <span className="text-quiet">No limit</span>}</td><td className="cell num max-lg:hidden">{r(l.spent)}</td><td className="cell num max-lg:hidden">{l.limit ? r(l.limit) : '–'}</td>
        <td className={`cell text-[0.8125rem] max-lg:hidden ${l.roll < 0 ? 'text-warn' : 'text-quiet'}`}>{note(l)}</td><td className={`cell num font-semibold max-lg:align-top max-lg:pt-2.5 ${!l.free && l.spent > l.avail ? 'text-warn' : ''}`}>{l.free ? l.spent ? `${r(l.spent)} spent` : '–' : left(l.avail, l.spent)}</td></tr>)}</tbody>
      <tfoot className="max-lg:hidden"><tr className="font-semibold"><th scope="row" className="h-11 px-3 text-left">All categories</th><td className="px-3">{!free && <Bar value={spent} max={avail} />}</td><td className="num px-3">{r(spent)}</td><td className="num px-3">{r(plan)}</td><td className="px-3 text-[0.8125rem] font-normal text-quiet">{sum('roll') !== 0 && `${r(Math.abs(sum('roll')))} ${sum('roll') > 0 ? 'carried over' : 'over from before'}`}</td><td className={`num px-3 ${!free && spent > avail ? 'text-warn' : ''}`}>{free ? '–' : left(avail, spent)}</td></tr></tfoot></table>
  </Shell>
}

export function More() {
  const { s, today, current } = useApp(), { r } = useMoney(), { email, label } = useSync(), day = activeDay(s, today), month = monthOf(day), due = total(dues(s, day, lastOf(month)).filter(d => !d.paid && !d.income))
  const rows: [Route, string, string, typeof Target][] = [['bills', 'Bills', due ? `${r(due)} still due in ${monthName(month)}` : s.recs.length ? `All paid for ${monthName(month)}` : 'Rent, energy and subscriptions', CalendarDays], ['goals', 'Goals', s.goals.length ? `${r(goalsIn(s, month, today))} set aside this month` : 'Save towards something', Target],
    ['year', 'Year', `${r(current.yearEnd)} forecast for 31 December`, ChartLine], ['account', 'Account and settings', email ? label || 'Signed in' : 'Not signed in', UserRound]]
  return <Shell tab="more" title="More"><ul className="px-5 lg:max-w-xl lg:px-6">{rows.map(([to, name, detail, Icon]) => <Row key={to} title={name} detail={detail} chevron onClick={() => { location.hash = to }} lead={<span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-side"><Icon size={20} aria-hidden /></span>} />)}</ul></Shell>
}

export function Bills() {
  const { s, today, open, month } = useApp(), { m, r } = useMoney(), day = activeDay(s, today), [sel, setSel] = useState(''), [tapped, setTapped] = useState(false), { all, bills } = upcoming(s, today), x = all.find(a => a.rec.id === sel) ?? all[0]
  const first = monthStart(month), a = first - (first + 3) % 7, weeks = Math.ceil((first + monthDays(month) - a) / 7), list = dues(s, iso(a), iso(a + weeks * 7 - 1)), here = list.filter(d => monthOf(d.date) === month), out = here.filter(d => !d.income)
  const choose = (id: string) => { setSel(id); setTapped(true) }
  const state = (id: string) => { const h = here.filter(d => d.rec.id === id), next = h.find(d => !d.paid); return next ? <span className={next.income ? '' : 'text-warn'}>Due {fmtDate(next.date)}</span> : h.length ? `${h[0].income ? 'Received' : 'Paid'} ${fmtDate(h.at(-1)!.date)}` : <span className="text-quiet">Not due</span> }
  const chip = (d: Due, i: number) => <button key={i} type="button" onClick={() => choose(d.rec.id)} aria-label={`${d.name}, ${m(d.amount)}, ${d.paid ? d.income ? 'received' : 'paid' : 'due'}`} title={d.name} className={`mt-1 flex w-full min-w-0 items-center gap-1.5 rounded-md p-1 text-left text-[0.8125rem] leading-none max-lg:justify-center ${d.income ? 'bg-gain-pale text-gain' : d.paid ? 'bg-[#eceef2]' : 'bg-warn-pale text-[#8f2410]'}`}>
    <Logo note={d.name} cat={d.rec.cat} className="size-5 rounded xl:size-6.5 xl:rounded-md" /><span className="min-w-0 flex-1 leading-tight max-lg:hidden"><span className="block truncate">{d.name}</span>{r(d.amount)}</span></button>
  return <Shell tab="bills" title="Bills" mid={<MonthStep />} actions={<button type="button" className="btn main" onClick={() => open({ k: 'rec' })}>Add bill or pay</button>}
    aside={x && <><p className="text-sm text-quiet">{state(x.rec.id)}</p><div className="mb-2 flex items-center gap-3"><Logo note={x.rec.name} cat={x.rec.cat} className="size-10 rounded-lg" /><h2 className="min-w-0 text-xl font-semibold tracking-tight break-words">{x.rec.name}</h2></div><RecForm key={JSON.stringify(x.rec)} rec={x.rec} /><p className="mt-6 text-sm text-quiet">{x.income ? 'Received in a year' : 'Costs you in a year'}</p><p className="text-[1.75rem] leading-tight font-semibold tracking-tight">{r(yearlyCost(x.rec, day))}</p></>} label="Bill or pay" sheet={tapped} onClose={() => setTapped(false)}>
    {!all.length ? <Empty title="No bills yet">Add rent, energy or your pay once. Each one records itself when its date arrives.</Empty> : <>
      <Figures list={[[`Still due in ${monthName(month)}`, r(total(out.filter(d => !d.paid)))], ['Paid', r(total(out.filter(d => d.paid)))], ['Average a month', r(bills.reduce((n, b) => n + yearlyCost(b.rec, day), 0) / 12)]]} />
      <div className="px-3 pt-4 lg:px-6"><div aria-hidden className="grid grid-cols-7 pb-1 text-[0.8125rem] text-quiet">{WEEK.map(w => <span key={w} className="px-1.5">{w}</span>)}</div>
        <ol className="grid grid-cols-7 overflow-hidden rounded-xl border border-line">{Array.from({ length: weeks * 7 }, (_, i) => { const d = iso(a + i), inside = monthOf(d) === month; return <li key={d} aria-label={fmtDate(d, LONG)} className={`min-h-19 min-w-0 border-line p-1 lg:p-1.5 ${i % 7 < 6 ? 'border-r' : ''} ${i < weeks * 7 - 7 ? 'border-b' : ''} ${inside ? '' : 'bg-panel text-quiet'}`}>
          <span className={`text-[0.8125rem] ${d === today ? 'inline-block min-w-6 rounded-full bg-action px-1 text-center font-semibold text-white' : ''}`}>{+d.slice(8)}{(d.endsWith('-01') || !i) && ` ${fmtDate(d, { month: 'short' })}`}</span>{list.filter(x => x.date === d).map(chip)}</li> })}</ol></div>
      <table className="w-full border-separate border-spacing-0 px-2 pt-2 pb-8 lg:table-fixed lg:px-3"><thead className="max-lg:sr-only"><tr>{([['Bills and pay', 'w-[23%]'], ['Repeats', 'w-[17%]'], [monthName(month), 'w-[24%]'], ['Next', 'w-[19%]'], ['Amount', 'w-[17%] num']] as const).map(([h, c]) => <th key={h} scope="col" className={`head ${c}`}>{h}</th>)}</tr></thead><tbody>{all.map(b => <tr key={b.rec.id} onClick={() => choose(b.rec.id)} className={`cursor-pointer ${b === x ? 'lg:bg-pick' : 'hover:bg-panel'}`}>
        <th scope="row" className="cell h-14 lg:h-10"><button type="button" aria-current={b === x || undefined} className="flex w-full min-w-0 items-center gap-2.5 text-left font-medium"><Logo note={b.rec.name} cat={b.rec.cat} className="size-9 rounded-lg lg:size-6.5 lg:rounded-md" /><span className="min-w-0 lg:truncate">{b.rec.name}<span className="block text-sm font-normal text-quiet lg:hidden">{freqName(b.rec)}{b.next && `, ${fmtNear(b.next, today)}`}</span></span></button></th>
        <td className="cell truncate text-quiet max-lg:hidden" title={freqName(b.rec)}>{b.rec.last ? 'Last working day' : freqName(b.rec)}</td><td className="cell truncate max-lg:hidden">{state(b.rec.id)}</td><td className="cell truncate text-quiet max-lg:hidden">{b.next ? fmtNear(b.next, today) : 'Finished'}</td><td className={`cell num font-medium ${b.income ? 'text-gain' : ''}`}>{b.income && '+'}{m(b.rec.amount)}</td></tr>)}</tbody></table></>}
  </Shell>
}

/** How a goal's plan is doing against its target and its earlier months. */
function PlanNote({ g }: { g: Goal }) {
  const { s, today } = useApp(), { m } = useMoney(), q = goalPlan(g, activeDay(s, today)), by = fmtDate(g.due, { ...LONG, year: 'numeric' })
  if (q.gap === undefined || q.status === 'done') return null
  return <>{q.status === 'missed' ? <span className="text-warn">{m(q.left)} short on {by}.</span> : q.gap < 0 ? <span className="text-warn">The plan leaves you {m(-q.gap)} short on {by}.</span> : q.gap > 0 ? `The plan goes ${m(q.gap)} over the target by ${by}.` : `The plan reaches the target by ${by}.`}
    {q.shortBy > 0 && <span className="text-warn"> {m(q.shortBy)} planned for earlier months hasn’t been saved.</span>}</>
}
function GoalCard({ g, on, onPick }: { g: Goal; on: boolean; onPick: () => void }) {
  const { s, today } = useApp(), { m, r } = useMoney(), day = activeDay(s, today), q = goalPlan(g, day), late = q.status === 'behind' || q.status === 'missed', cur = monthOf(day), six = Array.from({ length: 6 }, (_, i) => cur - 5 + i).map(k => ({ k, v: savedIn(g, k) })), top = Math.max(...six.map(x => x.v), 1)
  return <section onClick={onPick} className={`cursor-pointer border-b border-line px-5 py-6 lg:px-6 ${on ? 'lg:bg-pick' : 'hover:bg-panel'}`}>
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1"><h2 className="text-xl font-semibold tracking-tight"><button type="button" aria-current={on || undefined} className="text-left break-words">{g.name}</button></h2><span className={`font-medium ${late ? 'text-warn' : 'text-gain'}`}>{goalNote(q, r)}</span><span className="text-quiet lg:ml-auto">By {fmtDate(g.due, { ...LONG, year: 'numeric' })}</span></div>
    <div className="mt-2 grid items-end gap-x-12 gap-y-4 lg:grid-cols-2"><div><p className="mb-3 text-[2.5rem] leading-tight font-semibold tracking-[-0.035em]">{r(q.saved)} <span className="text-base font-normal tracking-normal text-quiet">of {r(g.target)}</span></p><Bar value={Math.min(q.saved, g.target)} max={g.target} mark={q.status === 'done' || q.gap !== undefined && !q.shortBy ? undefined : q.expected} thick />
      <p className="mt-3">{q.status === 'done' ? 'You have all of it.' : q.gap !== undefined ? <>{q.monthly ? !q.now && `${m(q.thisMonth)} saved this month. ` : 'Nothing to set aside this month. '}<PlanNote g={g} /></> : q.status === 'missed' ? `${r(q.left)} short. Choose a new date to carry on.` : `${r(q.monthly)} a month gets you there. ${late ? `You’re ${r(q.shortBy)} behind the line, which marks an even pace.` : 'The line marks where you’d planned to be.'}`}</p></div>
      <div className="flex gap-2 text-center text-[0.8125rem] max-lg:hidden">{six.map(({ k, v }) => <div key={k} className="flex h-24 flex-1 flex-col justify-end"><span>{v ? r(v) : '–'}</span><span className="rounded-t-[3px] bg-soft" style={{ height: `${v / top * 3.5}rem` }} /><span>{monthName(k).slice(0, 3)}</span></div>)}</div></div>
  </section>
}
/** Every goal, month by month, for one year. */
function GoalTable() {
  const { s, today, month } = useApp(), { r } = useMoney(), day = activeDay(s, today), cur = monthOf(day), year = Math.floor(month / 12), months = Array.from({ length: 12 }, (_, i) => year * 12 + i)
  const rows = goalsOf(s).map(g => { const q = goalPlan(g, day); return { g, v: months.map(k => goalIn(g, q, k, cur)) } }), sum = (a: number[]) => a.reduce((n, x) => n + x, 0), tint = (k: number) => k === cur ? 'bg-pick' : ''
  const line = (name: string, v: number[], look: string) => <><th scope="row" className={`sticky left-0 h-9.5 truncate bg-white px-3 text-left ${look}`}>{name}</th>{v.map((n, i) => <td key={i} className={`num px-1.5 ${look} ${tint(months[i])}`}>{n ? r(n) : '–'}</td>)}<td className={`num px-2 font-semibold ${look}`}>{r(sum(v))}</td></>
  return <section className="border-b border-line pt-5 pb-6"><div className="flex flex-wrap items-center justify-between gap-x-4 px-5 lg:px-6"><h2 className="text-[1.0625rem] font-semibold tracking-tight">Month by month</h2><YearStep /></div>
    <p className="px-5 pb-1 text-sm text-quiet lg:px-6">Past months show what you saved, later ones what’s planned.</p>
    <div className="relative overflow-x-auto px-2 lg:px-3"><table className="w-full min-w-[52rem] table-fixed border-separate border-spacing-0 text-[0.8125rem]"><thead><tr><th scope="col" className="head sticky left-0 z-10 w-[18%] bg-white">Goal</th>{months.map(k => <th key={k} scope="col" className={`h-9 border-b border-edge px-1.5 text-right ${k === cur ? 'bg-action text-white' : ''}`}>{monthName(k).slice(0, 3)}</th>)}<th scope="col" className="h-9 w-[9%] border-b border-edge px-2 text-right">Total</th></tr></thead>
      <tbody>{rows.map(({ g, v }) => <tr key={g.id}>{line(g.name, v, 'border-b border-line')}</tr>)}</tbody><tfoot><tr className="font-semibold">{line('All goals', months.map((_, i) => sum(rows.map(x => x.v[i]))), 'border-t border-ink')}</tr></tfoot></table></div>
  </section>
}
export function Goals() {
  const { s, open, today } = useApp(), { r } = useMoney(), day = activeDay(s, today), [sel, setSel] = useState(''), [tapped, setTapped] = useState(false), g = s.goals.find(g => g.id === sel) ?? s.goals[0], goals = goalsOf(s), plans = goals.map(g => goalPlan(g, day))
  return <Shell tab="goals" title="Goals" actions={<button type="button" className="btn main" onClick={() => open({ k: 'goal' })}>Add goal</button>} label={g?.name} sheet={tapped} onClose={() => setTapped(false)}
    aside={g && <><h2 className="text-xl font-semibold tracking-tight max-lg:hidden">{g.name}</h2><p className="huge">{r(plans[s.goals.indexOf(g)].left)}</p><p className="mb-3 text-quiet">still to save</p><SaveForm key={`${g.id} ${g.saves.length} ${s.start}`} goal={g} /><div className="mt-7"><GoalForm key={JSON.stringify(g)} goal={g} /></div></>}>
    {!g ? <Empty title="No goals yet">Name something you’re saving for and when you need it. Headroom works out the monthly amount, or you can plan it month by month.</Empty> : <><Figures list={[['Set aside this month', r(goalsIn(s, monthOf(day), today))], ['Saved so far', r(plans.reduce((n, q) => n + q.saved, 0))], ['Still to save', r(plans.reduce((n, q) => n + q.left, 0))]]} />
      {goals.map(x => <GoalCard key={x.id} g={x} on={x.id === g.id} onPick={() => { setSel(x.id); setTapped(true) }} />)}<GoalTable /><p className="px-5 py-5 text-quiet lg:px-6">This month’s amounts are already kept out of what’s safe to spend.</p></>}
  </Shell>
}

const monthsBegun = (s: State, today: string) => (k: number) => k >= monthOf(s.start) && k <= monthOf(activeDay(s, today)) && today >= s.start
export function Year() {
  const { s, p, today, setMonth } = useApp(), { r } = useMoney(), cur = monthOf(activeDay(s, today)), base = p.year * 12, over = p.now === p.days - 1, known = p.year >= yearOf(s.start), t = totals(s), begun = monthsBegun(s, today), now = Math.max(0, p.now)
  const cols = p.months.map((x, i) => ({ ...x, k: base + i, seen: x.actual > 0 || begun(base + i), end: p.balance[x.at + x.days - 1] })), done = cols.filter(c => (known ? begun(c.k) : c.seen) && c.k < cur), within = done.filter(c => c.actual <= c.plan).length, dip = known ? p.balance.findIndex((v, i) => i >= now && v < 0) : -1
  const lines = budgetLines(s, cur, today), hi = Math.max(...cols.map(c => c.end), 1), tint = (k: number) => k === cur ? 'bg-pick' : '', go = (k: number) => { setMonth(k); location.hash = 'budget' }
  const cell = (l: Line, k: number): [ReactNode, string] => {
    const v = t(l.c.id, k), lim = limitFor(l.c, k)
    if (k > cur) return [v || lim ? r(Math.max(v, lim)) : '–', 'text-quiet']
    if (k === cur) return l.free ? [l.spent ? <b className="font-semibold">{r(v)}</b> : '–', 'bg-pick'] : l.spent > l.avail ? [`${r(l.spent - l.avail)} over`, 'bg-warn-pale font-semibold text-[#8f2410]'] : l.avail || l.spent ? [<><b className="font-semibold">{r(v)}</b> <span className="text-[0.8125rem] text-quiet">of {r(l.avail)}</span></>, 'bg-pick'] : ['–', 'bg-pick text-quiet']
    return [v ? r(v) : '–', lim && v > lim ? 'bg-warn-pale font-semibold text-[#8f2410]' : '']
  }
  const foot = (name: string, f: (c: typeof cols[0]) => string, top = '') => <tr className="font-semibold"><th scope="row" className={`sticky left-0 h-9 bg-white px-3 text-left ${top}`}>{name}</th>{cols.map(c => <td key={c.k} className={`num px-2 ${top} ${tint(c.k)} ${c.k > cur ? 'text-quiet' : ''}`}>{f(c)}</td>)}</tr>
  const balances = (c: typeof cols[0]) => known && c.k >= monthOf(s.start)
  return <Shell tab="year" title="Year" mid={<YearStep />} actions={<NewEntry />}>
    <Figures list={known ? [[over ? 'Balance on 31 December' : 'Forecast for 31 December', r(p.yearEnd), ...(p.yearEnd < 0 ? ['warn' as const] : [])] as Figure, ...(p.now >= 0 && !over ? [['In hand today', r(p.balance[p.now])] as Figure] : []), ...(p.inGoals > 0 ? [['In goals by then', r(p.inGoals)] as Figure] : []), ...(done.length ? [['Months within budget', `${within} of ${done.length}`] as Figure] : [])] : [['Spent', r(cols.reduce((n, c) => n + c.actual, 0))]]} />
    {dip >= 0 && !over && <p role="status" className="px-5 pt-3 font-medium text-warn lg:px-6">Could drop below zero on {fmtDate(iso(p.first + dip), LONG)}.</p>}
    <div className="flex flex-wrap justify-between gap-x-5 gap-y-1 px-5 pt-3 text-sm text-quiet lg:px-6"><span>Past months show what you spent, later ones your budget. Choose a month to open it.</span><span className="flex items-center gap-1.5 text-[#8f2410]"><span aria-hidden className="size-3 rounded-[3px] border border-[#d98f7d] bg-warn-pale" />Over budget</span></div>
    <div className="relative shrink-0 overflow-x-auto px-2 pt-1.5 pb-8 lg:px-3"><table className="w-full min-w-[66rem] table-fixed border-separate border-spacing-0"><thead><tr><th scope="col" className="head sticky left-0 z-10 w-[14%] bg-white">Category</th>{cols.map((c, i) => <th key={c.k} scope="col" className={`h-9 border-b border-edge p-0 text-[0.8125rem] ${c.k === cur ? 'w-[11%] bg-action text-white' : c.k > cur ? 'text-quiet' : ''}`}><button type="button" className="h-full w-full px-2 text-right font-semibold hover:underline" onClick={() => go(c.k)}><span className="sr-only">Open budget for </span>{c.k === cur ? `${MONTHS[i]} so far` : MONTHS[i].slice(0, 3)}</button></th>)}</tr></thead>
      <tbody>{lines.map(l => <tr key={l.c.id}><th scope="row" className="sticky left-0 h-9.5 truncate border-b border-line bg-white px-3 text-left font-medium">{l.c.name}</th>{cols.map(c => { const [v, look] = cell(l, c.k); return <td key={c.k} className={`num border-b border-line px-2 ${look}`}>{v}</td> })}</tr>)}</tbody>
      <tfoot>{foot('Spending', c => c.k <= cur ? c.actual ? r(c.actual) : '–' : r(c.plan), 'border-t border-ink')}{foot('Income', c => c.income ? r(c.income) : '–')}{known && foot('End balance', c => balances(c) ? r(c.end) : '–')}
        {known && <tr aria-hidden><td className="sticky left-0 bg-white px-3 align-bottom text-[0.8125rem] text-quiet">Balance, with forecast in pale blue</td>{cols.map(c => <td key={c.k} className="h-20 px-1.5 align-bottom"><div className={`rounded-t ${c.k < cur ? 'bg-ink' : c.k === cur ? 'bg-action' : 'bg-[#c3cff8]'}`} style={{ height: `${balances(c) ? Math.max(0, c.end) / hi * 4.5 : 0}rem` }} /></td>)}</tr>}</tfoot></table></div>
  </Shell>
}
