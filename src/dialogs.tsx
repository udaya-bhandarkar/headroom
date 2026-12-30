import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Calendar, Delete, LayoutGrid, Plus, Repeat, Split, Trash2, X } from 'lucide-react'
import { activeDay, addRepeating, FIXED_CATS, guessCat, guessMapping, importRows, inRange, kindOf, MAX, MIN, parseCsv, shift, uid, validDate, yearOf, type Cat, type Freq, type Goal, type Kind, type Mapping, type Rec, type Tx } from './engine.ts'
import { CatSelect, fmtDate, fmtNear, LONG, MoneyInput, useApp, useMoney } from './ctx.tsx'
import { Dialog, Err, Field, Pick, Sheet, Tile } from './ui.tsx'
import { FREQ } from './views.tsx'

const TYPES: [Kind, string][] = [['expense', 'Expense'], ['income', 'Income']]
const FIRST = ['groceries', 'eating', 'transport', 'shopping', 'fun', 'housing', 'utilities']
const picker = (e: React.MouseEvent<HTMLInputElement>) => { try { e.currentTarget.showPicker() } catch { /* the tap still opens it */ } }

export function TxDialog({ id }: { id?: string }) {
  const { s, up, open, today } = useApp(), { m, str, symbol, digits } = useMoney(), kind = kindOf(s)
  const old = s.tx.find(t => t.id === id), group = old ? s.tx.filter(t => old.group ? t.group === old.group : t === old) : [], bill = s.recs.find(r => r.id === old?.rec)
  const [type, setType] = useState<Kind>(old ? kind(old.cat) : 'expense'), [text, setText] = useState(old ? str(group.reduce((n, t) => n + t.amount, 0)) : '')
  const [picked, setPicked] = useState(old?.cat ?? ''), [note, setNote] = useState(old && old.note !== s.cats.find(c => c.id === old.cat)?.name ? old.note : ''), [day, setDay] = useState(old?.date ?? activeDay(s, today))
  const [repeat, setRepeat] = useState<Freq | ''>(''), [all, setAll] = useState(false), [missing, setMissing] = useState('')
  /** Parts of a split after the first, which always takes whatever is left of the total. */
  const [parts, setParts] = useState(group.slice(1).map(t => ({ cat: t.cat, amount: t.amount })))
  const guess = note.trim() ? guessCat(s, note, type) : '', cat = picked || (FIXED_CATS.includes(guess) ? '' : guess), split = parts.length > 0
  const total = Math.round(parseFloat(text || '0') * 10 ** digits), rest = total - parts.reduce((n, p) => n + p.amount, 0), ready = total > 0 && !!cat
  const mine = s.cats.filter(c => c.kind === type), first = FIRST.flatMap(f => mine.find(c => c.id === f) ?? []), few = type === 'expense' && mine.length > 8 && !all && (!cat || first.some(c => c.id === cat)), shown = few ? first : mine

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
    if (total <= 0) return setMissing('Enter an amount first')
    if (!cat) return setMissing('Choose a category')
    if (!validDate(day) || !inRange(day)) return setMissing('Choose a date from 2000 onwards')
    if (split && (rest <= 0 || parts.some(p => p.amount <= 0))) return setMissing(rest <= 0 ? 'The parts come to more than the total' : 'Give every part an amount')
    const g = split ? old?.group ?? uid() : undefined
    const made: Tx[] = [{ cat, amount: rest }, ...parts].map((l, i) => ({ id: group[i]?.id ?? uid(), date: day, note: note.trim() || s.cats.find(c => c.id === l.cat)!.name, ...l, ...(old?.rec ? { rec: old.rec } : {}), ...(g ? { group: g } : {}) }))
    const ids = new Set(group.map(t => t.id))
    if (repeat) up(s => addRepeating(s, made[0], repeat, today), day > today ? `${made[0].note} starts ${fmtNear(day, today)}` : `${made[0].note} now repeats`, true)
    else up(s => ({ ...s, tx: [...s.tx.filter(t => !ids.has(t.id)), ...made] }), old ? 'Saved' : `Added ${m(total)}`, true)
    open(null)
  }
  const drop = () => { const ids = new Set(group.map(t => t.id)); up(s => ({ ...s, tx: s.tx.filter(t => !ids.has(t.id)) }), split ? 'All parts deleted' : 'Deleted', true); open(null) }
  // A laptop has real number keys, so they work too.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
    if (/^[0-9.]$/.test(e.key)) press(e.key)
    else if (e.key === 'Backspace') press('back')
    else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) save()
  }
  const [whole, dec] = text.split('.'), display = Number(whole || 0).toLocaleString() + (dec === undefined ? '' : `.${dec}`), size = display.length > 8 ? 'text-5xl' : display.length > 6 ? 'text-6xl' : 'text-[5rem]'
  const field = 'relative flex min-h-12 items-center gap-2 text-base font-medium text-action has-[:focus-visible]:outline-2', tile = 'flex h-[4.625rem] min-w-0 flex-col items-center justify-center gap-1.5 text-sm'

  return <Dialog label={old ? 'Edit entry' : 'Add entry'} onClose={() => open(null)} onKeyDown={onKeyDown} className="h-dvh max-h-none w-full max-w-none overflow-x-hidden overflow-y-auto bg-night">
    <div className="flex min-h-full w-full flex-col lg:mx-auto lg:max-w-[28rem] lg:justify-center lg:py-6">
      <header className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center px-5 pt-[max(calc(env(safe-area-inset-top)+0.5rem),1.5rem)] text-white lg:pt-0">
        <button type="button" onClick={() => open(null)} className="h-11 justify-self-start text-[1.0625rem]">Cancel</button>
        <Pick night label="Type" value={type} options={TYPES} onChange={k => { if (k === type) return; setType(k); setPicked(k === 'income' && s.cats.some(c => c.id === 'salary') ? 'salary' : ''); setParts([]); setMissing('') }} />
        {old && <button type="button" onClick={drop} aria-label={split ? 'Delete all parts' : 'Delete entry'} className="flex size-11 items-center justify-center justify-self-end"><Trash2 size={22} aria-hidden /></button>}
      </header>
      <div className="flex min-h-26 short:min-h-16 flex-1 flex-col items-center justify-center px-5 pb-1 lg:min-h-36 lg:flex-none">
        <p aria-label={`Amount ${symbol}${display}`} className={`leading-none font-semibold tracking-[-0.045em] ${size} short:text-5xl ${text ? 'text-white' : 'text-mist'}`}>{symbol}{display}</p>
        <p role="status" className="mt-1.5 min-h-6 short:mt-0 text-center text-[1.0625rem] font-medium text-lamp">{missing}</p>
      </div>
      <div className="shrink-0 rounded-t-[1.75rem] bg-sheet px-5 pt-3 pb-[max(env(safe-area-inset-bottom),1.25rem)] shadow-sheet lg:rounded-b-[1.75rem] lg:pb-5">
        {split ? <div role="group" aria-label="Split between" className="grid gap-2 pb-2">
          <div className="grid grid-cols-[minmax(0,1fr)_7rem_2.75rem] items-center gap-2"><CatSelect className="box mt-0" kind={type} label="Category 1" value={cat || mine[0].id} onChange={setPicked} /><p className={`text-right text-lg font-semibold ${rest <= 0 ? 'text-warn' : ''}`}>{m(rest)}</p></div>
          {parts.map((p, i) => <div key={i} className="grid grid-cols-[minmax(0,1fr)_7rem_2.75rem] items-center gap-2 [&_input]:mt-0"><CatSelect className="box mt-0" kind={type} label={`Category ${i + 2}`} value={p.cat} onChange={cat => setParts(parts.map((x, k) => k === i ? { ...x, cat } : x))} />
            <MoneyInput label={`Amount ${i + 2}`} value={p.amount} onChange={amount => { setMissing(''); setParts(v => v.map((x, k) => k === i ? { ...x, amount } : x)) }} />
            <button type="button" aria-label={`Remove part ${i + 2}`} onClick={() => setParts(parts.filter((_, k) => k !== i))} className="flex size-11 items-center justify-center text-quiet"><X size={20} aria-hidden /></button></div>)}
          <button type="button" className="link" onClick={() => setParts([...parts, { cat: 'other', amount: 0 }])}><Plus size={18} aria-hidden />Another part</button></div>
          : <div role="group" aria-label="Category" className="-mx-1 grid grid-cols-4">{shown.map(c => <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => { setMissing(''); setPicked(c.id) }} className={`${tile} ${cat === c.id ? 'font-semibold' : 'text-quiet'}`}><Tile cat={c.id} chosen={cat === c.id} /><span className="max-w-full truncate text-[0.8125rem] tracking-tight">{c.name}</span></button>)}
            {few && <button type="button" onClick={() => setAll(true)} className={`${tile} text-quiet`}><span className="flex size-11 items-center justify-center rounded-[0.8125rem] bg-key-down text-ink"><LayoutGrid size={22} aria-hidden /></span>All</button>}</div>}
        <div className="mt-1 border-y border-line">
          <input type="text" aria-label="Note" placeholder="Add a note" autoComplete="off" maxLength={200} value={note} onChange={e => setNote(e.target.value)} className="h-12 w-full rounded-md text-[1.0625rem] placeholder:text-quiet focus-visible:outline-action" />
          <div className="flex justify-between gap-3 border-t border-line">
            <label className={field}><Calendar size={19} aria-hidden />{day === today ? 'Today' : day === shift(today, -1) ? 'Yesterday' : fmtNear(day, today)}
              <input type="date" aria-label="Date" min={MIN} max={MAX} value={day} onChange={e => e.target.value && setDay(e.target.value)} onClick={picker} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" /></label>
            {type === 'expense' && !split && !repeat && <button type="button" className={field} onClick={() => { if (total <= 0 || !cat) return setMissing(total <= 0 ? 'Enter the total first' : 'Choose the first category'); setParts([{ cat: 'other', amount: 0 }]) }}><Split size={18} aria-hidden />Split</button>}
            {bill ? <p className="flex min-h-12 items-center gap-2 text-base text-quiet"><Repeat size={18} aria-hidden />{FREQ[bill.freq]}</p>
              : !split && <label className={field}><Repeat size={18} aria-hidden />{repeat ? FREQ[repeat] : 'Repeat'}<select aria-label="Repeat" value={repeat} onChange={e => setRepeat(e.target.value as Freq | '')} className="absolute inset-0 h-full w-full cursor-pointer opacity-0"><option value="">Never</option>{Object.entries(FREQ).map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></label>}
          </div>
        </div>
        {day < s.start && <p className="note py-2">Your balance starts on {fmtNear(s.start, today, LONG)}, so this counts towards that month’s spending but not your balance.</p>}
        <div role="group" aria-label="Amount keypad" className="grid grid-cols-3">{['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'].map(key => <button key={key} type="button" disabled={key === '.' && !digits} onClick={() => press(key)} aria-label={key === 'back' ? 'Delete last digit' : key === '.' ? 'Decimal point' : key}
          className="flex h-[clamp(2.75rem,6.4dvh,3.5rem)] touch-manipulation items-center justify-center rounded-xl text-[1.75rem] font-medium select-none active:bg-key disabled:invisible lg:hover:bg-key">{key === 'back' ? <Delete size={26} strokeWidth={1.75} aria-hidden /> : key}</button>)}</div>
        <button type="button" onClick={save} aria-disabled={!ready} className={`mt-1 h-13 w-full rounded-[0.875rem] text-[1.0625rem] font-semibold transition-[background-color,transform] duration-150 ease-out-strong active:scale-[0.98] ${ready ? 'bg-action text-white' : 'bg-key-down text-quiet'}`}>{ready ? `Save ${m(total)}` : 'Save'}</button>
      </div>
    </div></Dialog>
}

/** A form in a sheet, with its message, save button and, when there is something to remove, delete. */
function Form({ title, err, onSave, onDelete, del = 'Delete', save = 'Save', children }: { title: string; err: string; onSave: () => void; onDelete?: () => void; del?: string; save?: string; children: ReactNode }) {
  const { open } = useApp()
  return <Sheet title={title} onClose={() => open(null)}><form className="grid grid-cols-[minmax(0,1fr)] gap-4" onSubmit={(e: FormEvent) => { e.preventDefault(); onSave() }}>{children}<Err>{err}</Err>
    <div className="flex gap-2">{onDelete && <button type="button" className="btn soft flex-1 text-warn" onClick={onDelete}>{del}</button>}<button className="btn main flex-1">{save}</button></div></form></Sheet>
}
const DateBox = ({ value, onChange, min = MIN, max = MAX }: { value: string; onChange: (v: string) => void; min?: string; max?: string }) => <input type="date" className="box" min={min} max={max} value={value} onChange={e => onChange(e.target.value)} />

export function CatDialog({ id }: { id?: string }) {
  const { s, up, open } = useApp(), [c, setC] = useState<Cat>(s.cats.find(x => x.id === id) ?? { id: uid(), name: '', kind: 'expense', rollover: false, limits: Array(12).fill(0) }), [err, setErr] = useState(''), [del, setDel] = useState(false)
  const used = s.tx.filter(t => t.cat === id).length + s.recs.filter(r => r.cat === id).length, other = s.cats.find(x => x.id === 'other')!.name
  return <Form title={id ? 'Edit category' : 'Add a category'} err={err} del={del ? 'Confirm delete' : 'Delete'} onSave={() => {
    const name = c.name.trim(), n = { ...c, name }
    if (!name) return setErr('Give the category a name.')
    if (s.cats.some(x => x.id !== c.id && x.name.toLowerCase() === name.toLowerCase())) return setErr('That name is already used.')
    up(s => ({ ...s, cats: id ? s.cats.map(x => x.id === id ? { ...x, name, rollover: c.rollover } : x) : s.cats.toSpliced(s.cats.findIndex(x => x.id === 'other'), 0, n) }), 'Saved', true); open(null)
  }} onDelete={id && !FIXED_CATS.includes(id) ? () => {
    if (!del) return setDel(true)
    const mv = <T extends { cat: string }>(x: T) => x.cat === id ? { ...x, cat: 'other' } : x
    up(s => ({ ...s, cats: s.cats.filter(x => x.id !== id), tx: s.tx.map(mv), recs: s.recs.map(mv) }), 'Category deleted', true); open(null)
  } : undefined}>
    <Field label="Name"><input className="box" maxLength={40} autoComplete="off" value={c.name} onChange={e => setC({ ...c, name: e.target.value })} /></Field>
    {!id && <Field label="Monthly limit"><MoneyInput label="Monthly limit" value={c.limits[0]} onChange={n => setC(c => ({ ...c, limits: Array(12).fill(n) }))} /></Field>}
    <label className="check"><input type="checkbox" checked={c.rollover} onChange={e => setC({ ...c, rollover: e.target.checked })} />Carry what’s left, or overspent, into the next month</label>
    {del && <p className="note">{used ? `${used} ${used === 1 ? 'record moves' : 'records move'} to ${other}.` : 'Nothing uses this category.'}</p>}
  </Form>
}

export function RecDialog({ rec, income }: { rec?: Rec; income?: boolean }) {
  const { s, up, open, today } = useApp(), kind = kindOf(s), pay = s.cats.some(c => c.id === 'salary') ? 'salary' : 'otherinc'
  const [r, setR] = useState<Rec>(rec ?? { id: uid(), name: income ? 'Salary' : '', amount: 0, cat: income ? pay : 'other', freq: 'monthly', start: activeDay(s, today), through: shift(s.start, -1) }), [err, setErr] = useState('')
  const set = (v: Partial<Rec>) => setR(r => ({ ...r, ...v })), k = kind(r.cat)
  return <Form title={rec ? `Edit ${k === 'income' ? 'income' : 'bill'}` : 'Add a bill or pay'} err={err} onSave={() => {
    if (!r.name.trim()) return setErr('Give it a name.')
    if (r.amount <= 0) return setErr('Enter an amount above zero.')
    if (!validDate(r.start)) return setErr('Choose a first date.')
    if (r.end && r.end < r.start) return setErr('The last date is before the first.')
    const n = { ...r, name: r.name.trim() }; if (!n.end) delete n.end
    up(s => ({ ...s, recs: rec ? s.recs.map(x => x.id === r.id ? { ...n, through: x.through } : x) : [...s.recs, n] }), 'Saved', true); open(null)
  }} onDelete={rec && (() => { up(s => ({ ...s, recs: s.recs.filter(x => x.id !== rec.id) }), `${rec.name} deleted. Past entries kept.`, true); open(null) })}>
    <Pick label="Type" value={k} options={[['expense', 'Bill'], ['income', 'Income']]} onChange={x => x !== k && set({ cat: x === 'income' ? pay : 'other' })} />
    <Field label="Name"><input className="box" maxLength={80} autoComplete="off" placeholder={k === 'income' ? 'Salary' : 'Rent'} value={r.name} onChange={e => { const name = e.target.value, g = guessCat(s, name, k); set(rec || FIXED_CATS.includes(g) ? { name } : { name, cat: g }) }} /></Field>
    <div className="grid grid-cols-2 gap-3"><Field label="Amount"><MoneyInput label="Amount" value={r.amount} onChange={amount => set({ amount })} /></Field>
      <Field label="Repeats"><select className="box" value={r.freq} onChange={e => set({ freq: e.target.value as Freq })}>{Object.entries(FREQ).map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></Field></div>
    <Field label="Category"><CatSelect kind={k} value={r.cat} onChange={cat => set({ cat })} /></Field>
    <div className="grid grid-cols-2 gap-3"><Field label="First date"><DateBox value={r.start} onChange={start => set({ start })} /></Field><Field label="Last date (optional)"><DateBox value={r.end ?? ''} onChange={v => set({ end: v || undefined })} /></Field></div>
    <p className="note">{rec ? 'Changes affect future dates. Entries already recorded stay as they are.' : `Dates since ${fmtNear(s.start, today, LONG)} that have already passed are recorded for you.`}</p>
  </Form>
}

export function GoalDialog({ goal }: { goal?: Goal }) {
  const { s, up, open, today } = useApp(), { m } = useMoney(), day = activeDay(s, today), [g, setG] = useState<Goal>(goal ?? { id: uid(), name: '', target: 0, initial: 0, start: day, due: `${yearOf(shift(day, 90))}-12-31`, saves: [] }), [err, setErr] = useState('')
  const set = (v: Partial<Goal>) => setG(g => ({ ...g, ...v }))
  return <Form title={goal ? 'Edit goal' : 'Add a goal'} err={err} onSave={() => {
    if (!g.name.trim()) return setErr('Give the goal a name.')
    if (g.target <= 0) return setErr('Enter a target above zero.')
    if (!validDate(g.due) || g.due < g.start) return setErr('Choose a date after the goal starts.')
    const n = { ...g, name: g.name.trim() }
    up(s => ({ ...s, goals: goal ? s.goals.map(x => x.id === g.id ? n : x) : [...s.goals, n] }), 'Saved', true); open(null)
  }} onDelete={goal && (() => { up(s => ({ ...s, goals: s.goals.filter(x => x.id !== goal.id) }), `${goal.name} deleted`, true); open(null) })}>
    <Field label="Name"><input className="box" maxLength={80} autoComplete="off" placeholder="Summer trip" value={g.name} onChange={e => set({ name: e.target.value })} /></Field>
    <div className="grid grid-cols-2 gap-3"><Field label="Target"><MoneyInput label="Target" value={g.target} onChange={target => set({ target })} /></Field><Field label="By"><DateBox min={g.start} value={g.due} onChange={due => set({ due })} /></Field></div>
    <Field label="Already saved"><MoneyInput label="Already saved" value={g.initial} onChange={initial => set({ initial })} /></Field>
    <p className="note -mt-2">Leave this money out of your starting balance, so it isn’t counted twice.</p>
    {g.saves.length > 0 && <div><h3 className="font-semibold">Money added</h3><ul>{g.saves.toSorted((a, b) => a.date < b.date ? 1 : -1).map(x => <li key={x.id} className="flex min-h-12 items-center gap-3 border-b border-line last:border-0"><span className="flex-1">{fmtNear(x.date, today)}</span><span className="font-semibold">{m(x.amount)}</span><button type="button" className="-mr-3 flex size-11 items-center justify-center text-quiet" aria-label={`Remove ${m(x.amount)} from ${fmtDate(x.date)}`} onClick={() => set({ saves: g.saves.filter(v => v !== x) })}><X size={20} aria-hidden /></button></li>)}</ul></div>}
  </Form>
}

export function SaveDialog({ goal }: { goal: Goal }) {
  const { s, up, open, today } = useApp(), { m } = useMoney(), last = activeDay(s, today), [amount, setAmount] = useState(0), [date, setDate] = useState(last), [err, setErr] = useState('')
  return <Form title={`Add to ${goal.name}`} err={err} onSave={() => {
    if (amount <= 0) return setErr('Enter an amount above zero.')
    if (!validDate(date) || !inRange(date) || date > last) return setErr('Choose a date that is not in the future.')
    up(s => ({ ...s, goals: s.goals.map(g => g.id === goal.id ? { ...g, saves: [...g.saves, { id: uid(), date, amount }] } : g) }), `${m(amount)} added to ${goal.name}`, true); open(null)
  }}><div className="grid grid-cols-2 gap-3"><Field label="Amount"><MoneyInput autoFocus label="Amount" value={amount} onChange={setAmount} /></Field><Field label="Date"><DateBox max={last} value={date} onChange={setDate} /></Field></div>
    <p className="note">This records the money as set aside. Move it in your bank yourself.</p></Form>
}

export function OpeningDialog() {
  const { s, up, open, today } = useApp(), [n, setN] = useState(Math.abs(s.opening)), [neg, setNeg] = useState(s.opening < 0)
  return <Form title="Starting balance" err="" onSave={() => { up(s => ({ ...s, opening: neg && n ? -n : n }), 'Starting balance saved', true); open(null) }}>
    <Field label={`Money you had on ${fmtNear(s.start, today, LONG)}`}><MoneyInput label="Starting balance" value={n} onChange={setN} /></Field>
    <label className="check"><input type="checkbox" checked={neg} onChange={e => setNeg(e.target.checked)} />This was an overdraft</label></Form>
}

export function ImportDialog() {
  const { s, up, open, today } = useApp(), { m } = useMoney(), [rows, setRows] = useState<string[][] | null>(null), [map, setMap] = useState<Mapping | null>(null), [err, setErr] = useState(''), [flip, setFlip] = useState<Record<number, boolean>>({}), [cats, setCats] = useState<Record<number, string>>({})
  const res = useMemo(() => rows && map ? importRows(rows, map, s) : null, [rows, map, s])
  const on = (i: number) => flip[i] ?? !res!.ok[i].dup, chosen = res?.ok.filter((_, i) => on(i)) ?? [], dups = res?.ok.filter(x => x.dup).length ?? 0
  const change = (v: Partial<Mapping>) => { setMap({ ...map!, ...v }); setFlip({}); setCats({}) }
  const col = (k: 'date' | 'note' | 'amount' | 'debit' | 'credit', label: string) => <Field label={label}><select className="box" value={map![k]} onChange={e => change({ [k]: +e.target.value })}><option value={-1}>None</option>{rows![0].map((h, i) => <option key={i} value={i}>{map!.header && h || `Column ${i + 1}`}</option>)}</select></Field>
  return <Sheet title="Import from your bank" wide={!!rows} onClose={() => open(null)}>
    <label className={`btn w-full has-[:focus-visible]:outline-2 ${rows ? 'soft' : 'main'}`}>{rows ? 'Choose another file' : 'Choose a CSV file'}<input type="file" className="sr-only" accept=".csv,text/csv,.txt,.tsv" onChange={async e => {
      const f = e.target.files?.[0]; e.target.value = ''; if (!f) return
      setErr(''); setFlip({}); setCats({})
      if (f.size > 10e6) return setErr('That file is over 10 MB. Export a shorter period.')
      const r = parseCsv(await f.text())
      if (r.length < 1 || r[0].length < 2) { setRows(null); return setErr('No columns found. Check that the file is a CSV.') }
      setRows(r); setMap(guessMapping(r, s.currency))
    }} /></label>{!rows && <p className="note">Export your entries from your bank as a CSV. The file is read on this device and isn’t uploaded.</p>}<Err>{err}</Err>
    {rows && map && res && <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">{col('date', 'Date')}{col('note', 'Description')}{col('amount', 'Amount')}{col('debit', 'Money out')}{col('credit', 'Money in')}
        <Field label="Date order"><select className="box" value={map.order} onChange={e => change({ order: e.target.value as 'dmy' })}><option value="dmy">Day first</option><option value="mdy">Month first</option></select></Field></div>
      <label className="check"><input type="checkbox" checked={map.flip} onChange={e => change({ flip: e.target.checked })} />Spending shows as positive numbers in this file (common for credit cards)</label>
      <p><b className="font-semibold">{chosen.length} to import.</b> {dups > 0 && `${dups} already recorded, so left unticked. `}{res.outside > 0 && `${res.outside} dated outside 2000 to 2099 skipped. `}{res.unreadable > 0 && <span className="bad">{res.unreadable} without a readable date or amount skipped.</span>}</p>
      <ul>{res.ok.slice(0, 300).map((x, i) => <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-line py-2 lg:grid-cols-[minmax(0,1fr)_12rem_7rem]">
        <label className={`check ${on(i) ? '' : 'text-quiet'}`}><input type="checkbox" checked={on(i)} onChange={e => setFlip({ ...flip, [i]: e.target.checked })} /><span className="min-w-0 break-words">{x.note || 'No description'}<span className="note block">{fmtNear(x.date, today)}{x.dup && ' · already recorded'}</span></span></label>
        <CatSelect className="box mt-0 h-11 text-base max-lg:col-span-2 max-lg:row-start-2 max-lg:ml-8 max-lg:w-[calc(100%-2rem)]" label={`Category for ${x.note}`} kind={x.kind} value={cats[i] ?? x.cat} onChange={v => setCats({ ...cats, [i]: v })} />
        <span className={`text-right font-semibold ${x.kind === 'income' ? 'text-gain' : ''}`}>{x.kind === 'income' && '+'}{m(x.amount)}</span></li>)}</ul>
      {res.ok.length > 300 && <p className="note">Showing the first 300. All {chosen.length} ticked rows will be imported.</p>}
      <button type="button" className="btn main sticky bottom-3 w-full" disabled={!chosen.length} onClick={() => {
        const add: Tx[] = res.ok.flatMap((x, i) => on(i) ? [{ id: uid(), date: x.date, amount: x.amount, note: x.note, cat: cats[i] ?? x.cat }] : [])
        up(s => ({ ...s, tx: [...s.tx, ...add] }), `Imported ${add.length}`, true); open(null)
      }}>Import {chosen.length}</button></>}
  </Sheet>
}
