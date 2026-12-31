import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CornerDownLeft, Delete, Plus, Search, X } from 'lucide-react'
import { activeDay, addRepeating, FIXED_CATS, goalPlan, guessCat, guessMapping, importRows, inRange, kindOf, MAX, MIN, monthKey, monthName, monthOf, parseCsv, PERIODS, readPlan, safeToSpend, setRec, shift, uid, validDate, yearOf, type Cat, type Goal, type Kind, type Mapping, type Period, type Rec, type Tx, tracked } from './engine.ts'
import { CatSelect, fmtDate, fmtNear, FreqSelect, LONG, MoneyInput, useApp, useMoney, type Repeats, type Route } from './ctx.tsx'
import { Dialog, Dot, Err, Field, Logo, Pick, Sheet, shut } from './ui.tsx'
import { budgetLines, newest } from './figures.ts'
import { brandOf, complete } from './brands.ts'

const TYPES: [Kind, string][] = [['expense', 'Expense'], ['income', 'Income']]
const TIMING = 'Moves earlier when that day is a weekend or a bank holiday in England.'
const PAY = `${TIMING} It counts towards the month after, which is the month it pays for.`

/** A name box that shows the logo as soon as it knows the shop, and finishes the name in grey. Tab, the right arrow or a tap takes it. */
function NameInput({ value, onChange, cat, label, id, placeholder, max = 200 }: { value: string; onChange: (v: string) => void; cat: string; label: string; id?: string; placeholder?: string; max?: number }) {
  const { s } = useApp(), used = useMemo(() => [...new Set([...newest(s.tx).slice(0, 400).map(t => t.note), ...s.recs.map(r => r.name)])], [s.tx, s.recs])
  const [typing, setTyping] = useState(false), box = useRef<HTMLInputElement>(null), full = typing ? complete(value, used) : '', name = full.length <= max ? full : ''
  const take = () => { onChange(name); const el = box.current!; el.focus(); requestAnimationFrame(() => el.setSelectionRange(name.length, name.length)) }
  return <span className="relative block"><Logo note={value} cat={cat} className="absolute top-1/2 left-2 size-7 -translate-y-1/2 rounded-md lg:size-6" />
    <input ref={box} id={id} aria-label={label} aria-autocomplete="inline" className="box pl-11 lg:pl-10" autoComplete="off" maxLength={max} placeholder={placeholder} value={value} onChange={e => { setTyping(true); onChange(e.target.value) }} onBlur={() => setTyping(false)}
      onKeyDown={e => { if (name && !e.shiftKey && !e.nativeEvent.isComposing && (e.key === 'Tab' || e.key === 'ArrowRight' && e.currentTarget.selectionStart === value.length)) { e.preventDefault(); take() } }} />
    {name && <span className="pointer-events-none absolute inset-0 flex items-center overflow-hidden pr-3 pl-[calc(2.75rem+1px)] text-base whitespace-pre lg:pl-[calc(2.5rem+1px)] lg:text-[0.9375rem]"><span className="invisible">{value}</span>
      <button type="button" tabIndex={-1} aria-label={`Use ${name}`} className="pointer-events-auto flex h-full items-center pr-6 text-quiet" onMouseDown={e => e.preventDefault()} onClick={take}>{name.slice(value.length)}<span className="key ml-2">Tab</span></button></span>}</span>
}

export function TxDialog({ id, split: cut, date, note: called }: { id?: string; split?: boolean; date?: string; note?: string }) {
  const { s, up, open, today } = useApp(), { m, str, parse, symbol, digits } = useMoney(), kind = kindOf(s)
  const old = s.tx.find(t => t.id === id), group = old ? s.tx.filter(t => old.group ? t.group === old.group : t === old) : [], bill = s.recs.find(r => r.id === old?.rec)
  const [type, setType] = useState<Kind>(old ? kind(old.cat) : 'expense'), [text, setText] = useState(old ? str(group.reduce((n, t) => n + t.amount, 0)) : '')
  const [picked, setPicked] = useState(old?.cat ?? ''), [note, setNote] = useState(old && old.note !== s.cats.find(c => c.id === old.cat)?.name ? old.note : called ?? ''), [day, setDay] = useState(old?.date ?? date ?? activeDay(s, today))
  const [repeat, setRepeat] = useState<Repeats | null>(null), [missing, setMissing] = useState('')
  /** Parts of a split after the first, which always takes whatever is left of the total. */
  const [parts, setParts] = useState(group.length > 1 ? group.slice(1).map(t => ({ cat: t.cat, amount: t.amount })) : cut ? [{ cat: 'other', amount: 0 }] : [])
  const guess = note.trim() ? guessCat(s, note, type) : '', cat = picked || (FIXED_CATS.includes(guess) ? '' : guess), split = parts.length > 0
  const total = Math.max(0, parse(text) ?? 0), rest = total - parts.reduce((n, p) => n + p.amount, 0), mine = s.cats.filter(c => c.kind === type)
  // The keypad below stands in for the phone's own keyboard.
  const touch = useRef(matchMedia('(pointer: coarse)').matches).current, chips = useRef<HTMLDivElement>(null)
  useEffect(() => { const row = chips.current, on = row?.querySelector<HTMLElement>('[aria-pressed=true]'); if (row && on) row.scrollLeft = on.offsetLeft - row.offsetLeft - 20 }, [cat, split])

  const press = (key: string) => {
    setMissing('')
    setText(now => {
      if (key === 'back') return now.slice(0, -1)
      const [whole, dec] = now.split('.')
      if (key === '.') return dec === undefined && digits ? `${whole || '0'}.` : now
      if (dec !== undefined) return dec.length < digits ? now + key : now
      return whole === '' || whole === '0' ? key : whole.length < 8 ? now + key : now
    })
  }
  const save = () => {
    if (total <= 0) return setMissing('Enter an amount first.')
    if (!cat) return setMissing('Choose a category.')
    if (!validDate(day) || !inRange(day)) return setMissing('Choose a date from 2000 onwards.')
    if (split && (rest <= 0 || parts.some(p => p.amount <= 0))) return setMissing(rest <= 0 ? 'The parts come to more than the total.' : 'Give every part an amount.')
    const g = split ? old?.group ?? uid() : undefined
    const made: Tx[] = [{ cat, amount: rest }, ...parts].map((l, i) => ({ id: group[i]?.id ?? uid(), date: day, note: note.trim() || s.cats.find(c => c.id === l.cat)!.name, ...l, ...(old?.rec ? { rec: old.rec } : {}), ...(old?.next ? { next: true as const } : {}), ...(g ? { group: g } : {}) }))
    const ids = new Set(group.map(t => t.id))
    if (repeat) up(s => addRepeating(s, made[0], repeat.freq, today, repeat.last), day > today ? `${made[0].note} starts ${fmtNear(day, today)}` : `${made[0].note} now repeats`, true)
    else up(s => ({ ...s, tx: [...s.tx.filter(t => !ids.has(t.id)), ...made] }), old ? 'Saved' : `Added ${m(total)}`, true)
    open(null)
  }
  const drop = () => { const ids = new Set(group.map(t => t.id)); up(s => ({ ...s, tx: s.tx.filter(t => !ids.has(t.id)) }), split ? 'All parts deleted' : 'Deleted', true); open(null) }

  return <Dialog label={old ? 'Edit entry' : 'New entry'} onClose={() => open(null)} className="mt-auto max-h-[96dvh] w-full max-w-none overflow-x-hidden overflow-y-auto rounded-t-2xl lg:m-auto lg:max-w-[37.5rem] lg:rounded-2xl">
    <form onSubmit={e => { e.preventDefault(); save() }}>
      <header className="flex items-center justify-between gap-3 px-5 py-3"><h2 className="text-lg font-semibold tracking-tight">{old ? 'Edit entry' : 'New entry'}</h2>
        <Pick label="Type" value={type} options={TYPES} onChange={k => { if (k === type) return; setType(k); setPicked(k === 'income' && s.cats.some(c => c.id === 'salary') ? 'salary' : ''); setParts([]); setMissing('') }} /></header>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 px-5 pb-4 lg:gap-3.5">
        <label className="label">Amount<span className="mt-1 flex h-16 items-center rounded-xl border-2 border-action px-4 text-[2.5rem] font-[650] tracking-[-0.035em] text-ink lg:h-18">{symbol}<input data-first inputMode={touch ? 'none' : 'decimal'} autoComplete="off" placeholder="0" value={text} onChange={e => { setMissing(''); setText(e.target.value) }} className="min-w-0 flex-1 pl-0.5 outline-none placeholder:text-edge" /></span></label>
        <Field label="Where or what for"><NameInput label="Description" value={note} onChange={setNote} cat={cat || 'other'} placeholder="TfL, Tesco, lunch…" /></Field>
        {!split && <div><p className="label mb-1.5" aria-live="polite">Category{!picked && cat && `. ${s.cats.find(c => c.id === cat)!.name} is suggested from what you typed.`}</p><div ref={chips} role="group" aria-label="Category" className="flex gap-1.5 max-lg:-mx-5 max-lg:overflow-x-auto max-lg:px-5 max-lg:pb-1 lg:flex-wrap">{mine.map(c => <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => { setMissing(''); setPicked(c.id) }} className={`flex h-11 shrink-0 items-center gap-2 rounded-lg border px-2.5 lg:h-9 ${cat === c.id ? 'border-action bg-pick font-medium' : 'border-edge hover:bg-panel'}`}><Dot cat={c.id} />{c.name}</button>)}</div></div>}
        {split && <div role="group" aria-label="Split between" className="grid gap-2 rounded-xl bg-side p-3"><div className="grid grid-cols-[minmax(0,1fr)_7rem_2.25rem] items-center gap-2"><CatSelect className="box mt-0" kind={type} label="Category 1" value={cat || mine[0].id} onChange={setPicked} /><p className={`text-right text-lg font-semibold ${rest <= 0 ? 'text-warn' : ''}`}>{m(rest)}</p></div>
          {parts.map((p, i) => <div key={i} className="grid grid-cols-[minmax(0,1fr)_7rem_2.25rem] items-center gap-2 [&_input]:mt-0"><CatSelect className="box mt-0" kind={type} label={`Category ${i + 2}`} value={p.cat} onChange={cat => setParts(parts.map((x, k) => k === i ? { ...x, cat } : x))} />
            <MoneyInput label={`Amount ${i + 2}`} value={p.amount} onChange={amount => { setMissing(''); setParts(v => v.map((x, k) => k === i ? { ...x, amount } : x)) }} />
            <button type="button" aria-label={`Remove part ${i + 2}`} onClick={() => setParts(parts.filter((_, k) => k !== i))} className="flex size-9 items-center justify-center text-quiet"><X size={18} aria-hidden /></button></div>)}
          <button type="button" className="link justify-self-start" onClick={() => setParts([...parts, { cat: 'other', amount: 0 }])}><Plus size={16} aria-hidden />Another part</button></div>}
        <div className="grid grid-cols-2 gap-3"><Field label="Date"><DateBox value={day} onChange={v => v && setDay(v)} /></Field>
          {bill ? <p className="label self-end pb-3">Recorded from your bills</p> : !split && <Field label="Repeats"><FreqSelect never value={repeat} onChange={setRepeat} /></Field>}</div>
        {repeat?.last && <p className="note">{type === 'income' ? PAY : TIMING}</p>}
        {day < s.start && <p className="note">Tracking starts on {fmtNear(s.start, today, LONG)}, so this is kept as a record and doesn’t change your figures.</p>}
        <Err>{missing}</Err></div>
      {touch && !split && <div role="group" aria-label="Amount keypad" className="grid grid-cols-3 border-t border-line bg-panel px-3 lg:hidden">{['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'].map(key => <button key={key} type="button" disabled={key === '.' && !digits} onClick={() => press(key)} aria-label={key === 'back' ? 'Delete last digit' : key === '.' ? 'Decimal point' : key}
        className="flex h-[clamp(2.5rem,5.6dvh,3.25rem)] touch-manipulation items-center justify-center rounded-xl text-2xl font-medium select-none active:bg-track disabled:invisible">{key === 'back' ? <Delete size={24} strokeWidth={1.75} aria-hidden /> : key}</button>)}</div>}
      <footer className="sticky bottom-0 z-1 flex items-center gap-2 border-t border-line bg-white px-5 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
        {type === 'expense' && !split && !repeat && <button type="button" className="btn" onClick={() => setParts([{ cat: 'other', amount: 0 }])}>Split</button>}
        {old && <button type="button" className="btn text-warn" onClick={drop}>{split ? 'Delete all' : 'Delete'}</button>}
        <span className="flex-1" /><button type="button" className="btn" onClick={() => open(null)}>Cancel <span className="key">Esc</span></button><button className="btn main whitespace-nowrap max-lg:flex-1 max-lg:px-2">{total > 0 ? `Save ${m(total)}` : 'Save'} <span className="key"><CornerDownLeft size={12} className="my-1" aria-hidden /></span></button></footer>
    </form></Dialog>
}

/** `onSave` returns what is wrong, or nothing when it saved. Used in the details panel and, inside a sheet, on its own. */
function Form({ onSave, onDelete, del = 'Delete', save = 'Save', changed = true, children }: { onSave: () => string | void; onDelete?: () => boolean | void; del?: string; save?: string; changed?: boolean; children: ReactNode }) {
  const [err, setErr] = useState('')
  return <form className="@container grid grid-cols-[minmax(0,1fr)] gap-3" onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const form = e.currentTarget, bad = onSave() ?? ''; setErr(bad); if (!bad) shut(form) }}>{children}<Err>{err}</Err>
    <div className="foot mt-1 flex gap-2"><button className={`btn flex-1 ${changed ? 'main' : ''}`} disabled={!changed}>{save}</button>{onDelete && <button type="button" className="btn flex-1 text-warn" onClick={e => { const el = e.currentTarget; if (onDelete() !== false) shut(el) }}>{del}</button>}</div></form>
}
const DateBox = ({ value, onChange, min = MIN, max = MAX }: { value: string; onChange: (v: string) => void; min?: string; max?: string }) => <input type="date" className="box" min={min} max={max} value={value} onChange={e => onChange(e.target.value)} />

/** Edits one entry where it stands. */
export function EntryForm({ t }: { t: Tx }) {
  const { s, up, open } = useApp(), { r } = useMoney(), [x, setX] = useState(t), set = (v: Partial<Tx>) => setX(x => ({ ...x, ...v })), kind = kindOf(s)(t.cat), parts = t.group ? s.tx.filter(v => v.group === t.group) : []
  return <><Form changed={JSON.stringify(x) !== JSON.stringify(t)} onSave={() => {
    if (x.amount <= 0) return 'Enter an amount above zero.'
    if (!validDate(x.date) || !inRange(x.date)) return 'Choose a date from 2000 onwards.'
    up(s => ({ ...s, tx: s.tx.map(v => v.id === t.id ? { ...v, amount: x.amount, cat: x.cat, date: x.date, note: x.note.trim() || s.cats.find(c => c.id === x.cat)!.name } : v) }), 'Saved', true)
  }} onDelete={() => up(s => ({ ...s, tx: s.tx.filter(v => v.id !== t.id) }), 'Deleted', true)}>
    <div className="label mt-2 [&_.box]:h-14 [&_.box]:text-3xl [&_.box]:font-[650] [&_.box]:tracking-tight">Amount<MoneyInput label="Amount" value={x.amount} onChange={amount => set({ amount })} /></div>
    <Field label="Description"><NameInput id="e-note" label="Description" value={x.note} cat={x.cat} onChange={note => set({ note })} /></Field>
    <Field label="Category"><CatSelect kind={kind} value={x.cat} onChange={cat => set({ cat })} /></Field>
    <Field label="Date"><DateBox value={x.date} onChange={date => set({ date })} /></Field></Form>
    {parts.length > 1 ? <button type="button" className="btn mt-2 w-full" onClick={() => open({ k: 'tx', id: t.id })}>Edit all {parts.length} parts of {r(parts.reduce((n, p) => n + p.amount, 0))}</button>
      : <div className="mt-2 flex gap-2">{kind === 'expense' && <button type="button" className="btn flex-1" onClick={() => open({ k: 'tx', id: t.id, split: true })}>Split</button>}{!t.rec && <button type="button" className="btn flex-1" onClick={() => open({ k: 'tx', id: t.id })}>Repeat</button>}</div>}</>
}

function CatForm({ id }: { id?: string }) {
  const { s, up } = useApp(), [c, setC] = useState<Cat>(s.cats.find(x => x.id === id) ?? { id: uid(), name: '', kind: 'expense', rollover: false, limits: Array(12).fill(0) }), [del, setDel] = useState(false)
  const used = s.tx.filter(t => t.cat === id).length + s.recs.filter(r => r.cat === id).length, other = s.cats.find(x => x.id === 'other')!.name
  return <Form del={del ? 'Confirm delete' : 'Delete'} onSave={() => {
    const name = c.name.trim(), n = { ...c, name }
    if (!name) return 'Give the category a name.'
    if (s.cats.some(x => x.id !== c.id && x.name.toLowerCase() === name.toLowerCase())) return 'That name is already used.'
    up(s => ({ ...s, cats: id ? s.cats.map(x => x.id === id ? { ...x, name, rollover: c.rollover } : x) : s.cats.toSpliced(s.cats.findIndex(x => x.id === 'other'), 0, n) }), 'Saved', true)
  }} onDelete={id && !FIXED_CATS.includes(id) ? () => {
    if (!del) { setDel(true); return false }
    const mv = <T extends { cat: string }>(x: T) => x.cat === id ? { ...x, cat: 'other' } : x
    up(s => ({ ...s, cats: s.cats.filter(x => x.id !== id), tx: s.tx.map(mv), recs: s.recs.map(mv) }), 'Category deleted', true)
  } : undefined}>
    <Field label="Name"><input className="box" maxLength={40} autoComplete="off" value={c.name} onChange={e => setC({ ...c, name: e.target.value })} /></Field>
    {!id && <Field label="Monthly limit"><MoneyInput label="Monthly limit" value={c.limits[0]} onChange={n => setC(c => ({ ...c, limits: Array(12).fill(n) }))} /></Field>}
    <label className="check"><input type="checkbox" checked={c.rollover} onChange={e => setC({ ...c, rollover: e.target.checked })} />Carry what’s left, or overspent, into the next month</label>
    {del && <p className="note">{used ? `${used} ${used === 1 ? 'record moves' : 'records move'} to ${other}.` : 'Nothing uses this category.'}</p>}
  </Form>
}

export function RecForm({ rec, income }: { rec?: Rec; income?: boolean }) {
  const { s, up, today } = useApp(), kind = kindOf(s), pay = s.cats.some(c => c.id === 'salary') ? 'salary' : 'otherinc'
  const [r, setR] = useState<Rec>(rec ?? { id: uid(), name: income ? 'Salary' : '', amount: 0, cat: income ? pay : 'other', freq: 'monthly', start: activeDay(s, today), through: shift(s.start, -1) })
  const set = (v: Partial<Rec>) => setR(r => ({ ...r, ...v })), k = kind(r.cat)
  return <Form changed={!rec || JSON.stringify(r) !== JSON.stringify(rec)} onSave={() => {
    if (!r.name.trim()) return 'Give it a name.'
    if (r.amount <= 0) return 'Enter an amount above zero.'
    if (!validDate(r.start)) return 'Choose a first date.'
    if (r.end && r.end < r.start) return 'The last date is before the first.'
    const n = { ...r, name: r.name.trim() }; if (!n.end) delete n.end; if (!n.last) delete n.last
    up(s => setRec(s, n), 'Saved', true)
  }} onDelete={rec && (() => up(s => ({ ...s, recs: s.recs.filter(x => x.id !== rec.id) }), `${rec.name} deleted. Past entries kept.`, true))}>
    {!rec && <Pick label="Type" value={k} options={[['expense', 'Bill'], ['income', 'Income']]} onChange={x => x !== k && set({ cat: x === 'income' ? pay : 'other' })} />}
    <Field label="Name"><NameInput label="Name" max={80} cat={r.cat} placeholder={k === 'income' ? 'Salary' : 'Rent, Netflix…'} value={r.name} onChange={name => { const g = guessCat(s, name, k); set(rec || FIXED_CATS.includes(g) ? { name } : { name, cat: g }) }} /></Field>
    <div className="grid gap-3 @min-[20rem]:grid-cols-2"><Field label="Amount"><MoneyInput label="Amount" value={r.amount} onChange={amount => set({ amount })} /></Field>
      <Field label="Category"><CatSelect kind={k} value={r.cat} onChange={cat => set({ cat })} /></Field></div>
    <Field label="Repeats"><FreqSelect value={r} onChange={v => set({ freq: v!.freq, last: v!.last })} /></Field>
    {r.last && <p className="note -mt-1">{k === 'income' ? PAY : TIMING}</p>}
    <div className="grid gap-3 @min-[20rem]:grid-cols-2"><Field label={r.last ? 'Starting from' : 'First date'}><DateBox value={r.start} onChange={start => set({ start })} /></Field><Field label="Last (optional)"><DateBox value={r.end ?? ''} onChange={v => set({ end: v || undefined })} /></Field></div>
    <p className="note">{rec ? 'Changes affect future dates. Entries already recorded stay as they are.' : `Dates since ${fmtNear(s.start, today, LONG)} that have already passed are recorded for you.`}</p>
  </Form>
}

export function GoalForm({ goal }: { goal?: Goal }) {
  const { s, up, today } = useApp(), { m } = useMoney(), day = activeDay(s, today), [g, setG] = useState<Goal>(goal ?? { id: uid(), name: '', target: 0, initial: 0, start: day, due: `${yearOf(shift(day, 90))}-12-31`, saves: [] })
  const set = (v: Partial<Goal>) => setG(g => ({ ...g, ...v }))
  const plan = g.plan ?? [], setPlan = (p: Period[]) => set({ plan: p.length ? p : undefined }), edit = (i: number, v: Partial<Period>) => setPlan(plan.map((p, k) => k === i ? { ...p, ...v } : p))
  const ready = useMemo(() => { try { return g.plan && validDate(g.due) ? goalPlan(tracked({ ...g, plan: readPlan(g.plan) }, s.start), day) : undefined } catch { return } }, [g, day, s.start])
  const more = () => { const last = plan.reduce((a, p) => p.to > a ? p.to : a, ''), from = monthKey(last ? monthOf(`${last}-01`) + 1 : monthOf(day)), end = g.due.slice(0, 7); setPlan([...plan, { from, to: end > from ? end : from, amount: 0 }]) }
  return <Form changed={!goal || JSON.stringify(g) !== JSON.stringify(goal)} onSave={() => {
    if (!g.name.trim()) return 'Give the goal a name.'
    if (g.target <= 0) return 'Enter a target above zero.'
    if (!validDate(g.due) || g.due < g.start) return 'Choose a date after the goal starts.'
    let n = { ...g, name: g.name.trim() }
    if (g.plan) try { n = { ...n, plan: readPlan(g.plan) } } catch (e) { return (e as Error).message }
    up(s => ({ ...s, goals: goal ? s.goals.map(x => x.id === g.id ? n : x) : [...s.goals, n] }), 'Saved', true)
  }} onDelete={goal && (() => up(s => ({ ...s, goals: s.goals.filter(x => x.id !== goal.id) }), `${goal.name} deleted`, true))}>
    <Field label="Name"><input className="box" maxLength={80} autoComplete="off" placeholder="Summer trip" value={g.name} onChange={e => set({ name: e.target.value })} /></Field>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-1"><Field label="Target"><MoneyInput label="Target" value={g.target} onChange={target => set({ target })} /></Field><Field label="Needed by"><DateBox min={g.start} value={g.due} onChange={due => set({ due })} /></Field></div>
    <Field label="Starting amount"><MoneyInput label="Starting amount" value={g.initial} onChange={initial => set({ initial })} /></Field>
    <p className="note -mt-1">Saved before you started tracking, so it isn’t taken off your money.</p>
    <fieldset className="grid gap-3"><legend className="mb-1 font-semibold">Saving plan</legend>
      {!plan.length && <p className="note">Without a plan, what’s left is spread evenly until the date. Add periods to choose the months and amounts yourself.</p>}
      {plan.map((p, i) => <div key={i} className="grid gap-x-3 gap-y-2 border-b border-line pb-3 @min-[20rem]:grid-cols-2"><Field label="From"><input type="month" className="box" placeholder="2027-01" value={p.from} onChange={e => edit(i, { from: e.target.value })} /></Field><Field label="To"><input type="month" className="box" placeholder="2027-03" value={p.to} onChange={e => edit(i, { to: e.target.value })} /></Field>
        <div className="flex items-end gap-2 @min-[20rem]:col-span-2"><div className="min-w-0 flex-1"><Field label="A month"><MoneyInput label={`Amount a month, period ${i + 1}`} value={p.amount} onChange={amount => edit(i, { amount })} /></Field></div><button type="button" className="flex h-11 w-9 items-center justify-center text-quiet lg:h-10" aria-label={`Remove period ${i + 1}`} onClick={() => setPlan(plan.filter((_, k) => k !== i))}><X size={16} aria-hidden /></button></div></div>)}
      {ready?.gap !== undefined && ready.status !== 'done' && <p role="status" className={`text-sm ${ready.gap < 0 ? 'text-warn' : 'text-quiet'}`}>{ready.gap ? `${m(Math.abs(ready.gap))} ${ready.gap < 0 ? 'short of' : 'over'} the target by the date.` : 'Reaches the target by the date.'}</p>}
      {plan.length < PERIODS && <button type="button" className="link justify-self-start" onClick={more}><Plus size={16} aria-hidden />Add a period</button>}</fieldset>
    {g.saves.length > 0 && <div><h3 className="font-semibold">Money added</h3><ul>{g.saves.toSorted((a, b) => a.date < b.date ? 1 : -1).map(x => <li key={x.id} className="flex min-h-11 items-center gap-2 border-b border-line lg:min-h-9"><span className="flex-1">{fmtNear(x.date, today)}<button type="button" className="link flex min-h-9 text-sm" aria-label={`Make ${m(x.amount)} from ${fmtDate(x.date)} a starting amount`} onClick={() => set({ initial: g.initial + x.amount, saves: g.saves.filter(v => v !== x) })}>Make starting</button></span><span>{m(x.amount)}</span><button type="button" className="-mr-2 flex size-9 items-center justify-center text-quiet" aria-label={`Remove ${m(x.amount)} from ${fmtDate(x.date)}`} onClick={() => set({ saves: g.saves.filter(v => v !== x) })}><X size={16} aria-hidden /></button></li>)}</ul></div>}
  </Form>
}
export function SaveForm({ goal }: { goal: Goal }) {
  const { s, up, today } = useApp(), { m } = useMoney(), last = activeDay(s, today), [amount, setAmount] = useState(goalPlan(tracked(goal, s.start), last).now), [date, setDate] = useState(last)
  return <Form save="Add to goal" onSave={() => {
    if (amount <= 0) return 'Enter an amount above zero.'
    if (!validDate(date) || !inRange(date) || date > last) return 'Choose a date that is not in the future.'
    up(s => ({ ...s, goals: s.goals.map(g => g.id === goal.id ? { ...g, saves: [...g.saves, { id: uid(), date, amount }] } : g) }), `${m(amount)} added to ${goal.name}`, true)
  }}><div className="grid grid-cols-2 gap-3 lg:grid-cols-1"><Field label="Add money"><MoneyInput label="Add money" value={amount} onChange={setAmount} /></Field><Field label="On"><DateBox max={last} value={date} onChange={setDate} /></Field></div>
    <p className="note">This records the money as set aside. Move it in your bank yourself.</p></Form>
}
function OpeningForm() {
  const { s, up, today } = useApp(), [n, setN] = useState(Math.abs(s.opening)), [neg, setNeg] = useState(s.opening < 0), [start, setStart] = useState(s.start)
  return <Form onSave={() => {
    if (!validDate(start) || !inRange(start)) return 'Choose a start date.'
    up(s => ({ ...s, start, opening: neg && n ? -n : n }), 'Saved', true)
  }}>
    <Field label="Start tracking on"><DateBox value={start} onChange={setStart} /></Field>
    <Field label="Opening balance"><MoneyInput label="Opening balance" value={n} onChange={setN} /></Field>
    <p className="note -mt-1">The money you have at the start of {validDate(start) ? fmtNear(start, today, LONG) : 'that day'}. Leave out what’s already in goals.</p>
    <label className="check"><input type="checkbox" checked={neg} onChange={e => setNeg(e.target.checked)} />This was an overdraft</label></Form>
}
const Alone = ({ title, children }: { title: string; children: ReactNode }) => { const { open } = useApp(); return <Sheet title={title} onClose={() => open(null)}>{children}</Sheet> }
export const CatDialog = ({ id }: { id?: string }) => <Alone title={id ? 'Edit category' : 'Add category'}><CatForm id={id} /></Alone>
export const RecDialog = ({ rec, income }: { rec?: Rec; income?: boolean }) => <Alone title={rec ? 'Edit' : 'Add bill or pay'}><RecForm rec={rec} income={income} /></Alone>
export const GoalDialog = () => <Alone title="Add goal"><GoalForm /></Alone>
export const OpeningDialog = () => <Alone title="Start date and balance"><OpeningForm /></Alone>

type Hit = { group: string; lead?: ReactNode; title: string; detail?: string; value?: string; on: () => void }
/** ⌘K: finds pages, entries, categories, bills and goals, and starts new things. */
export function SearchDialog() {
  const { s, today, open, go, show, setLook, setMonth } = useApp(), { m, r } = useMoney(), [text, setText] = useState(''), [at, setAt] = useState(0), q = text.trim().toLowerCase(), name = useMemo(() => new Map(s.cats.map(c => [c.id, c.name])), [s.cats])
  const has = (...v: string[]) => v.some(x => ` ${x.toLowerCase()}`.includes(` ${q}`)), to = (route: Route) => () => { open(null); go(route) }
  const hits = useMemo((): Hit[] => {
    const month = monthOf(activeDay(s, today)), found = q ? newest(s.tx.filter(t => has(t.note, brandOf(t.note)?.name ?? '', name.get(t.cat)!, m(t.amount), String(t.amount / 100)))) : []
    const pages: [Route, string][] = [['today', 'Today'], ['entries', 'Entries'], ['budget', 'Budget'], ['bills', 'Bills'], ['goals', 'Goals'], ['year', 'Year'], ['account', 'Account and settings']]
    return [
      ...found.slice(0, 5).map(t => ({ group: 'Entries', lead: <Logo note={t.note} cat={t.cat} />, title: t.note, detail: `${fmtNear(t.date, today)}, ${name.get(t.cat)}`, value: m(t.amount), on: () => { open(null); show(t) } })),
      ...(found.length > 5 ? [{ group: 'Entries', title: `Show all ${found.length}`, on: () => { setLook({ text: text.trim(), all: true }); to('entries')() } }] : []),
      ...(q ? budgetLines(s, month, today).filter(l => has(l.c.name)).map(l => ({ group: 'Budget', lead: <span className="flex size-7 items-center justify-center"><Dot cat={l.c.id} /></span>, title: l.c.name, detail: monthName(month), value: !l.free ? `${r(Math.abs(l.avail - l.spent))} ${l.spent > l.avail ? 'over' : 'left'}` : r(l.spent), on: () => { setMonth(month); to('budget')() } })) : []),
      ...(q ? s.recs.filter(x => has(x.name)).map(x => ({ group: 'Bills and pay', lead: <Logo note={x.name} cat={x.cat} />, title: x.name, value: m(x.amount), on: to('bills') })) : []),
      ...(q ? s.goals.filter(g => has(g.name)).map(g => ({ group: 'Goals', title: g.name, value: `${r(goalPlan(g, today).saved)} of ${r(g.target)}`, on: to('goals') })) : []),
      ...pages.filter(([, n]) => has(n)).map(([route, title]) => ({ group: 'Go to', title, value: route === 'today' ? `${m(safeToSpend(s, today).today)} safe today` : undefined, on: to(route) })),
      { group: 'Actions', title: q ? `New entry called “${text.trim()}”` : 'New entry', on: () => open({ k: 'tx', note: text.trim() }) },
      ...([['Add a bill or pay', () => open({ k: 'rec' })], ['Add a goal', () => open({ k: 'goal' })], ['Import from your bank', () => open({ k: 'import' })]] as [string, () => void][]).filter(([t]) => has(t)).map(([title, on]) => ({ group: 'Actions', title, on })),
    ]
  }, [text, s])
  const move = (n: number) => { const i = (at + n + hits.length) % hits.length; setAt(i); document.getElementById(`hit-${i}`)?.scrollIntoView({ block: 'nearest' }) }
  useEffect(() => setAt(0), [text])
  return <Dialog label="Search" onClose={() => open(null)} onKeyDown={e => { const n = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (n) { e.preventDefault(); move(n) } }} className="mx-auto mt-[12dvh] mb-auto max-h-[76dvh] w-[calc(100%-2rem)] max-w-[38.75rem] overflow-hidden rounded-2xl">
    <form className="flex max-h-[76dvh] flex-col" onSubmit={e => { e.preventDefault(); hits[at]?.on() }}><label className="flex h-15 shrink-0 items-center gap-3 border-b border-line px-5"><Search size={20} aria-hidden /><input data-first role="combobox" aria-expanded aria-controls="hits" aria-activedescendant={`hit-${at}`} aria-label="Search or jump to" autoComplete="off" value={text} onChange={e => setText(e.target.value)} placeholder="Search or jump to" className="min-w-0 flex-1 text-lg outline-none placeholder:text-quiet" /><button type="button" onClick={() => open(null)} aria-label="Close" className="text-quiet"><span className="key">Esc</span><X size={20} aria-hidden className="lg:hidden" /></button></label>
      <div id="hits" role="listbox" aria-label="Results" className="overflow-y-auto px-2 pb-2">{hits.map((h, i) => <div key={i} role="presentation">{h.group !== hits[i - 1]?.group && <p className="px-3 pt-3 pb-1 text-[0.8125rem] font-semibold text-quiet">{h.group}</p>}
        <button type="button" role="option" tabIndex={-1} id={`hit-${i}`} aria-selected={i === at} onMouseMove={() => setAt(i)} onClick={h.on} className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left lg:min-h-10 ${i === at ? 'bg-pick' : ''}`}>{h.lead}<span className="min-w-0 flex-1 truncate">{h.title} {h.detail && <span className="text-quiet">{h.detail}</span>}</span><span className="shrink-0 text-quiet">{h.value}</span></button></div>)}</div>
      <p className="flex shrink-0 gap-4 border-t border-line px-5 py-2.5 text-[0.8125rem] text-quiet max-lg:hidden"><span><span className="key">↑ ↓</span> Move</span><span><span className="key">↵</span> Open</span></p></form></Dialog>
}

export function ImportDialog() {
  const { s, up, open, today } = useApp(), { m } = useMoney(), [rows, setRows] = useState<string[][] | null>(null), [map, setMap] = useState<Mapping | null>(null), [err, setErr] = useState(''), [flip, setFlip] = useState<Record<number, boolean>>({}), [cats, setCats] = useState<Record<number, string>>({})
  const res = useMemo(() => rows && map ? importRows(rows, map, s) : null, [rows, map, s])
  const on = (i: number) => flip[i] ?? !res!.ok[i].dup, chosen = res?.ok.filter((_, i) => on(i)) ?? [], dups = res?.ok.filter(x => x.dup).length ?? 0
  const change = (v: Partial<Mapping>) => { setMap({ ...map!, ...v }); setFlip({}); setCats({}) }
  const col = (k: 'date' | 'note' | 'amount' | 'debit' | 'credit', label: string) => <Field label={label}><select className="box" value={map![k]} onChange={e => change({ [k]: +e.target.value })}><option value={-1}>None</option>{rows![0].map((h, i) => <option key={i} value={i}>{map!.header && h || `Column ${i + 1}`}</option>)}</select></Field>
  return <Sheet title="Import from your bank" wide={!!rows} onClose={() => open(null)}>
    <label className={`btn w-full has-[:focus-visible]:outline-2 lg:w-auto lg:justify-self-start ${rows ? '' : 'main'}`}>{rows ? 'Choose another file' : 'Choose a CSV file'}<input type="file" className="sr-only" accept=".csv,text/csv,.txt,.tsv" onChange={async e => {
      const f = e.target.files?.[0]; e.target.value = ''; if (!f) return
      setErr(''); setFlip({}); setCats({})
      if (f.size > 10e6) return setErr('That file is over 10 MB. Export a shorter period.')
      const r = parseCsv(await f.text())
      if (r.length < 1 || r[0].length < 2) { setRows(null); return setErr('No columns found. Check that the file is a CSV.') }
      setRows(r); setMap(guessMapping(r, s.currency))
    }} /></label>{!rows && <p className="note">Export your entries from your bank as a CSV. The file is read on this device and isn’t uploaded.</p>}<Err>{err}</Err>
    {rows && map && res && <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">{col('date', 'Date')}{col('note', 'Description')}{col('amount', 'Amount')}{col('debit', 'Money out')}{col('credit', 'Money in')}
        <Field label="Date order"><select className="box" value={map.order} onChange={e => change({ order: e.target.value as 'dmy' })}><option value="dmy">Day first</option><option value="mdy">Month first</option></select></Field></div>
      <label className="check"><input type="checkbox" checked={map.flip} onChange={e => change({ flip: e.target.checked })} />Spending shows as positive numbers in this file (common for credit cards)</label>
      <p><b className="font-semibold">{chosen.length} to import.</b> {dups > 0 && `${dups} already recorded, so left unticked. `}{res.outside > 0 && `${res.outside} dated outside 2000 to 2099 skipped. `}{res.unreadable > 0 && <span className="bad">{res.unreadable} without a readable date or amount skipped.</span>}</p>
      <ul>{res.ok.slice(0, 300).map((x, i) => <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-line py-1.5 lg:grid-cols-[minmax(0,1fr)_12rem_7rem]">
        <label className={`check ${on(i) ? '' : 'text-quiet'}`}><input type="checkbox" checked={on(i)} onChange={e => setFlip({ ...flip, [i]: e.target.checked })} /><Logo note={x.note} cat={cats[i] ?? x.cat} /><span className="min-w-0 break-words">{x.note || 'No description'}<span className="note block">{fmtNear(x.date, today)}{x.dup && ', already recorded'}</span></span></label>
        <CatSelect className="box mt-0 max-lg:col-span-2 max-lg:row-start-2 max-lg:ml-8 max-lg:w-[calc(100%-2rem)]" label={`Category for ${x.note}`} kind={x.kind} value={cats[i] ?? x.cat} onChange={v => setCats({ ...cats, [i]: v })} />
        <span className={`text-right font-medium ${x.kind === 'income' ? 'text-gain' : ''}`}>{x.kind === 'income' && '+'}{m(x.amount)}</span></li>)}</ul>
      {res.ok.length > 300 && <p className="note">Showing the first 300. All {chosen.length} ticked rows will be imported.</p>}
      <button type="button" className="btn main sticky bottom-3 w-full lg:w-auto lg:justify-self-end" disabled={!chosen.length} onClick={() => {
        const add: Tx[] = res.ok.flatMap((x, i) => on(i) ? [{ id: uid(), date: x.date, amount: x.amount, note: x.note, cat: cats[i] ?? x.cat }] : [])
        up(s => ({ ...s, tx: [...s.tx, ...add] }), `Imported ${add.length}`, true); open(null)
      }}>Import {chosen.length}</button></>}
  </Sheet>
}
