import { useCallback, useEffect, useMemo, useState } from 'react'
import { activeDay, autopost, defaultCats, digitsOf, emptyState, FIXED_CATS, guessCat, guessMapping, idx, importRows, inRange, kindOf, limitFor, MAX, MIN, MONTHS, parseCsv, project, setLimit, shift, toCsv, uid, validate, validDate, yearOf, type Cat, type Freq, type Goal, type Kind, type Mapping, type Rec, type State, type Tx } from './engine.ts'
import { CatSelect, fmtDate, fmtNear, Modal, MoneyInput, useApp, useMoney, type Route } from './ctx.tsx'
import { DateField, Icon, Info, type IconName } from './ui.tsx'
import { FREQ, TxRow } from './views.tsx'
import { download, useLedger } from './store.ts'
import { accountData, accountLedger, chooseLedger, deleteAccount, leave, soon, useCloud, type Cloud } from './cloud.ts'
import type { Local } from './sync.ts'
import { signIn, useEmail } from './auth.ts'

const Err = ({ children }: { children: string }) => children ? <p className="bad" role="alert">{children}</p> : null
const phone = () => matchMedia('(max-width: 700px)').matches

export function TxDialog({ id, date }: { id?: string; date?: string }) {
  const { s, up, open, today } = useApp(), { m, str, parse } = useMoney(), kind = kindOf(s), dot = digitsOf(s.currency) > 0
  const old = s.tx.find(t => t.id === id), group = old ? s.tx.filter(t => old.group ? t.group === old.group : t === old) : []
  const [type, setType] = useState<Kind>(old ? kind(old.cat) : 'expense'), [amt, setAmt] = useState(str(group.reduce((a, t) => a + t.amount, 0)))
  const [note, setNote] = useState(old?.note ?? ''), [day, setDay] = useState(old?.date ?? date ?? activeDay(s, today)), [picked, setPicked] = useState(!!old), [err, setErr] = useState('')
  const [lines, setLines] = useState(group.length ? group.map(t => ({ cat: t.cat, amt: str(t.amount) })) : [{ cat: 'other', amt: '' }])
  const total = parse(amt) ?? 0, split = lines.length > 1, sum = lines.reduce((a, l) => a + (parse(l.amt) ?? 0), 0), rest = total - sum
  const cat = !picked && !split ? guessCat(s, note, type) : lines[0].cat
  const setLine = (i: number, v: Partial<{ cat: string; amt: string }>) => setLines(lines.map((l, k) => k === i ? { ...l, ...v } : l))
  const flip = (k: Kind) => { setType(k); setPicked(false); setLines([{ cat: k === 'income' ? 'otherinc' : 'other', amt: '' }]) }
  const [touch] = useState(phone)
  const press = (k: string) => setAmt(v => k === '⌫' ? v.slice(0, -1) : k === '.' ? (v.includes('.') ? v : (v || '0') + '.') : /\.\d\d$/.test(v) || v.length > 9 ? v : (v === '0' ? '' : v) + k)
  const drop = () => { up(s => ({ ...s, tx: s.tx.filter(t => !group.includes(t)) }), 'Deleted', true); open(null) }
  return <Modal title={old ? 'Edit entry' : 'Add entry'}><form onSubmit={e => {
    e.preventDefault()
    if (total <= 0) return setErr('Enter an amount above zero.')
    if (!validDate(day) || !inRange(day)) return setErr('Choose a date from 2000 onwards.')
    if (split && (rest || lines.some(l => (parse(l.amt) ?? 0) <= 0))) return setErr('Split amounts must each be above zero and add up to the total.')
    const g = split ? old?.group ?? uid() : undefined
    const made: Tx[] = (split ? lines.map(l => ({ cat: l.cat, amount: parse(l.amt)! })) : [{ cat, amount: total }]).map((l, i) =>
      ({ id: group[i]?.id ?? uid(), date: day, note: note.trim() || s.cats.find(c => c.id === l.cat)!.name, ...l, ...(old?.rec ? { rec: old.rec } : {}), ...(g ? { group: g } : {}) }))
    up(s => ({ ...s, tx: [...s.tx.filter(t => !group.some(o => o.id === t.id)), ...made] }), old ? 'Saved' : `Added ${m(total)} on ${fmtNear(day, today)}`, true); open(null)
  }}>
    <fieldset className="seg"><legend className="sr">Type</legend>{(['expense', 'income'] as const).map(k => <label key={k}><input type="radio" name="type" checked={type === k} onChange={() => flip(k)} /><span>{k === 'expense' ? 'Money out' : 'Money in'}</span></label>)}</fieldset>
    <label className="amount">Amount<input id="tx-amt" inputMode={touch ? 'none' : 'decimal'} autoFocus={!touch} autoComplete="off" placeholder="0" value={amt} onChange={e => setAmt(e.target.value)} /></label>
    {touch && <div className="pad">{['1', '2', '3', '4', '5', '6', '7', '8', '9', dot ? '.' : '', '0', '⌫'].map((k, i) => k ? <button type="button" key={i} aria-label={k === '⌫' ? 'Delete digit' : k} onClick={() => press(k)}>{k}</button> : <span key={i} />)}</div>}
    <div className="cols"><label>Description<input id="tx-note" maxLength={200} value={note} onChange={e => setNote(e.target.value)} placeholder={type === 'income' ? 'Refund' : 'Lunch'} /></label>
      <DateField label="Date" id="tx-date" min={MIN} max={MAX} value={day} onChange={setDay} /></div>
    {day < s.start && <p className="muted">Your balance starts on {fmtNear(s.start, today, { day: 'numeric', month: 'long' })}, so this entry counts towards that month's spending but doesn't change the balance.</p>}
    {!split ? <label>Category<CatSelect id="tx-cat" kind={type} value={cat} onChange={v => { setPicked(true); setLine(0, { cat: v }) }} /></label>
      : <fieldset className="lines"><legend>Split between</legend>{lines.map((l, i) => <div key={i}><CatSelect id={`sp-c${i}`} label={`Category ${i + 1}`} kind={type} value={l.cat} onChange={v => setLine(i, { cat: v })} /><input id={`sp-a${i}`} aria-label={`Amount ${i + 1}`} inputMode="decimal" value={l.amt} onChange={e => setLine(i, { amt: e.target.value })} /><button type="button" className="icon" aria-label={`Remove part ${i + 1}`} onClick={() => { const n = lines.filter((_, k) => k !== i); setLines(n); setPicked(true) }}>×</button></div>)}
        <p className={rest ? 'bad' : 'muted'}>{rest > 0 ? `${m(rest)} still to assign` : rest < 0 ? `${m(-rest)} too much` : 'Adds up'}</p></fieldset>}
    {type === 'expense' && <button type="button" className="link" onClick={() => setLines(split ? [...lines, { cat: 'other', amt: rest > 0 ? str(rest) : '' }] : [{ cat, amt }, { cat: 'other', amt: '' }])}>{split ? 'Add another part' : 'Split across categories'}</button>}
    <Err>{err}</Err>
    <footer>{old && <button type="button" className="danger" onClick={drop}>Delete{split && ' all parts'}</button>}<button className="primary">Save</button></footer>
  </form></Modal>
}

export function DayDialog({ date }: { date: string }) {
  const { s, p: shown, today, open } = useApp(), { m, r } = useMoney(), y = yearOf(date), p = useMemo(() => y === shown.year ? shown : project(s, today, y), [s, shown, today, y]), i = idx(date) - p.first, tx = s.tx.filter(t => t.date === date), due = p.due.filter(d => d.date === date), fut = i > p.now
  return <Modal title={fmtNear(date, today, { weekday: 'long', day: 'numeric', month: 'long' })}>
    <div className="daynav"><button disabled={date <= MIN} onClick={() => open({ k: 'day', date: shift(date, -1) })}>Previous day</button><button disabled={date >= MAX} onClick={() => open({ k: 'day', date: shift(date, 1) })}>Next day</button></div>
    <p>{fut ? 'Expected balance' : 'Balance'} <b>{fut && '≈ '}{r(p.balance[i])}</b></p>
    {tx.length + due.length ? <ul className="rows">{tx.map(t => <TxRow key={t.id} t={t} />)}{due.map(d => <li key={d.rec.id}><button className="row" onClick={() => open({ k: 'rec', rec: d.rec })}><span className="grow"><b>{d.rec.name}</b><small>Expected</small></span><span className="num">{m(d.rec.amount)}</span></button></li>)}</ul> : <p className="empty">Nothing on this day.</p>}
    <footer><button className="primary" onClick={() => open({ k: 'tx', date })}>Add entry</button></footer></Modal>
}

export function CatDialog({ id }: { id?: string }) {
  const { s, up, open, month } = useApp(), year = Math.floor(month / 12), [c, setC] = useState<Cat>(s.cats.find(x => x.id === id) ?? { id: uid(), name: '', kind: 'expense', rollover: false, limits: Array(12).fill(0) }), [err, setErr] = useState(''), [del, setDel] = useState(false)
  const used = s.tx.filter(t => t.cat === id).length + s.recs.filter(r => r.cat === id).length
  return <Modal title={id ? 'Edit category' : 'Add category'}><form onSubmit={e => {
    e.preventDefault(); const name = c.name.trim()
    if (!name) return setErr('Give the category a name.')
    if (s.cats.some(x => x.id !== c.id && x.name.toLowerCase() === name.toLowerCase())) return setErr('That name is already used.')
    const n = { ...c, name }
    up(s => ({ ...s, cats: id ? s.cats.map(x => x.id === id ? n : x) : s.cats.toSpliced(s.cats.findIndex(x => x.id === 'other'), 0, n) }), 'Saved', true); open(null)
  }}>
    <label>Name<input id="cat-name" maxLength={40} value={c.name} onChange={e => setC({ ...c, name: e.target.value })} /></label>
    <label className="check"><input type="checkbox" checked={c.rollover} onChange={e => setC({ ...c, rollover: e.target.checked })} />Carry what's left, or overspent, into the next month</label>
    <fieldset className="year12"><legend>{id ? `Limits for ${year} only` : 'Monthly limits, repeated every year'}</legend>{MONTHS.map((n, k) => <label key={n}>{n.slice(0, 3)}<MoneyInput live id={`y-${k}`} label={`${n} limit`} value={id ? limitFor(c, year * 12 + k) : c.limits[k]} onCommit={v => setC(c => id ? setLimit(c, year * 12 + k, v, false) : { ...c, limits: c.limits.map((l, j) => j === k ? v : l) })} /></label>)}</fieldset>
    <Err>{err}</Err>
    {del && <p>{used ? `${used} ${used === 1 ? 'record moves' : 'records move'} to Everything else.` : 'Nothing uses this category.'}</p>}
    <footer>{id && !FIXED_CATS.includes(id) && <button type="button" className="danger" onClick={() => {
      if (!del) return setDel(true)
      const mv = <T extends { cat: string }>(x: T) => x.cat === id ? { ...x, cat: 'other' } : x
      up(s => ({ ...s, cats: s.cats.filter(x => x.id !== id), tx: s.tx.map(mv), recs: s.recs.map(mv) }), 'Category deleted', true); open(null)
    }}>{del ? 'Confirm delete' : 'Delete'}</button>}<button className="primary">Save</button></footer></form></Modal>
}

export function RecDialog({ rec }: { rec?: Rec }) {
  const { s, up, open, today } = useApp(), kind = kindOf(s), noIncome = !rec && !s.recs.some(r => kind(r.cat) === 'income')
  const [r, setR] = useState<Rec>(rec ?? { id: uid(), name: noIncome ? 'Salary' : '', amount: 0, cat: noIncome ? 'salary' : 'other', freq: 'monthly', start: activeDay(s, today), through: shift(s.start, -1) }), [err, setErr] = useState('')
  const set = (v: Partial<Rec>) => setR(r => ({ ...r, ...v })), k = kind(r.cat)
  return <Modal title={rec ? 'Edit recurring item' : 'Add recurring item'}><form onSubmit={e => {
    e.preventDefault()
    if (!r.name.trim()) return setErr('Give it a name.')
    if (r.amount <= 0) return setErr('Enter an amount above zero.')
    if (!validDate(r.start)) return setErr('Choose a first date.')
    if (r.end && r.end < r.start) return setErr('The last date is before the first.')
    const n = { ...r, name: r.name.trim() }; if (!n.end) delete n.end
    up(s => ({ ...s, recs: rec ? s.recs.map(x => x.id === r.id ? { ...n, through: x.through } : x) : [...s.recs, n] }), 'Saved', true); open(null)
  }}>
    <fieldset className="seg"><legend className="sr">Type</legend>{(['expense', 'income'] as const).map(x => <label key={x}><input type="radio" name="rtype" checked={k === x} onChange={() => set({ cat: x === 'income' ? 'salary' : 'other', ...(!s.cats.some(c => c.id === 'salary') && x === 'income' ? { cat: 'otherinc' } : {}) })} /><span>{x === 'expense' ? 'Bill' : 'Income'}</span></label>)}</fieldset>
    <div className="cols"><label>Name<input id="r-name" maxLength={80} value={r.name} onChange={e => { const name = e.target.value; set(rec ? { name } : { name, cat: guessCat(s, name, k) === 'other' ? r.cat : guessCat(s, name, k) }) }} placeholder="Rent" /></label>
      <label>Amount<MoneyInput live id="r-amt" label="Amount" value={r.amount} onCommit={amount => set({ amount })} /></label></div>
    <div className="cols"><label>Category<CatSelect id="r-cat" kind={k} value={r.cat} onChange={cat => set({ cat })} /></label>
      <label>Repeats<select id="r-freq" value={r.freq} onChange={e => set({ freq: e.target.value as Freq })}>{Object.entries(FREQ).map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></label></div>
    <div className="cols"><DateField label="First date" id="r-start" value={r.start} onChange={start => set({ start })} /><DateField label="Last date" optional id="r-end" value={r.end ?? ''} onChange={v => set({ end: v || undefined })} /></div>
    <p className="muted">{rec ? 'Changes affect future dates. Entries already recorded stay as they are.' : `Dates since ${fmtNear(s.start, today, { day: 'numeric', month: 'long' })} that have already passed are recorded for you.`}</p>
    <Err>{err}</Err>
    <footer>{rec && <button type="button" className="danger" onClick={() => { up(s => ({ ...s, recs: s.recs.filter(x => x.id !== rec.id) }), `${rec.name} deleted. Past entries kept.`, true); open(null) }}>Delete</button>}<button className="primary">Save</button></footer></form></Modal>
}

export function GoalDialog({ goal }: { goal?: Goal }) {
  const { s, up, open, today } = useApp(), { m } = useMoney(), day = activeDay(s, today), [g, setG] = useState<Goal>(goal ?? { id: uid(), name: '', target: 0, initial: 0, start: day, due: `${yearOf(shift(day, 90))}-12-31`, saves: [] }), [err, setErr] = useState('')
  const set = (v: Partial<Goal>) => setG(g => ({ ...g, ...v }))
  return <Modal title={goal ? 'Edit goal' : 'Add goal'}><form onSubmit={e => {
    e.preventDefault()
    if (!g.name.trim()) return setErr('Give the goal a name.')
    if (g.target <= 0) return setErr('Enter a target above zero.')
    if (!validDate(g.due) || g.due < g.start) return setErr('Choose a date after the goal starts.')
    const n = { ...g, name: g.name.trim() }
    up(s => ({ ...s, goals: goal ? s.goals.map(x => x.id === g.id ? n : x) : [...s.goals, n] }), 'Saved', true); open(null)
  }}>
    <label>Name<input id="g-name" maxLength={80} value={g.name} onChange={e => set({ name: e.target.value })} placeholder="Summer trip" /></label>
    <div className="cols"><label>Target<MoneyInput live id="g-target" label="Target" value={g.target} onCommit={target => set({ target })} /></label><DateField label="By" id="g-due" min={g.start} value={g.due} onChange={due => set({ due })} /></div>
    <div className="field"><span>Already saved<Info>Keep this money out of your opening balance, so it isn't counted twice.</Info></span><MoneyInput live id="g-init" label="Already saved" value={g.initial} onCommit={initial => set({ initial })} /></div>
    {g.saves.length > 0 && <><h3>Money added</h3><ul className="rows">{g.saves.toSorted((a, b) => a.date < b.date ? 1 : -1).map(x => <li key={x.id} className="flat"><span className="grow">{fmtNear(x.date, today)}</span><span className="num">{m(x.amount)}</span><button type="button" className="icon" aria-label={`Remove ${m(x.amount)} from ${fmtDate(x.date)}`} onClick={() => set({ saves: g.saves.filter(v => v !== x) })}>×</button></li>)}</ul></>}
    <Err>{err}</Err>
    <footer>{goal && <button type="button" className="danger" onClick={() => { up(s => ({ ...s, goals: s.goals.filter(x => x.id !== goal.id) }), `${goal.name} deleted`, true); open(null) }}>Delete</button>}<button className="primary">Save</button></footer></form></Modal>
}

export function SaveDialog({ goal }: { goal: Goal }) {
  const { s, up, open, today } = useApp(), { m } = useMoney(), last = activeDay(s, today), [amount, setAmount] = useState(0), [date, setDate] = useState(last), [err, setErr] = useState('')
  return <Modal title={`Add to ${goal.name}`}><form onSubmit={e => {
    e.preventDefault()
    if (amount <= 0) return setErr('Enter an amount above zero.')
    if (!validDate(date) || !inRange(date) || date > last) return setErr('Choose a date that is not in the future.')
    up(s => ({ ...s, goals: s.goals.map(g => g.id === goal.id ? { ...g, saves: [...g.saves, { id: uid(), date, amount }] } : g) }), `${m(amount)} added to ${goal.name}`, true); open(null)
  }}><div className="cols"><label>Amount<MoneyInput live id="s-amt" label="Amount" value={amount} onCommit={setAmount} /></label><DateField label="Date" id="s-date" min={MIN} max={last} value={date} onChange={setDate} /></div>
    <p className="muted">This records the money as set aside. Move it in your bank yourself.</p><Err>{err}</Err><footer><button className="primary">Save</button></footer></form></Modal>
}

export function ImportDialog() {
  const { s, up, open, today } = useApp(), { m } = useMoney(), [rows, setRows] = useState<string[][] | null>(null), [map, setMap] = useState<Mapping | null>(null), [err, setErr] = useState(''), [flip, setFlip] = useState<Record<number, boolean>>({}), [cats, setCats] = useState<Record<number, string>>({})
  const res = useMemo(() => rows && map ? importRows(rows, map, s) : null, [rows, map, s])
  const on = (i: number) => flip[i] ?? !res!.ok[i].dup, chosen = res?.ok.filter((_, i) => on(i)) ?? [], dups = res?.ok.filter(x => x.dup).length ?? 0
  const change = (v: Partial<Mapping>) => { setMap({ ...map!, ...v }); setFlip({}); setCats({}) }
  const col = (k: 'date' | 'note' | 'amount' | 'debit' | 'credit', label: string) => <label>{label}<select id={`c-${k}`} value={map![k]} onChange={e => change({ [k]: +e.target.value })}><option value={-1}>None</option>{rows![0].map((h, i) => <option key={i} value={i}>{map!.header && h || `Column ${i + 1}`}</option>)}</select></label>
  return <Modal title="Import a bank CSV" wide>
    <label className="file">Choose a CSV file exported from your bank<input id="csv" type="file" accept=".csv,text/csv,.txt,.tsv" onChange={async e => {
      const f = e.target.files?.[0]; if (!f) return
      setErr(''); setFlip({}); setCats({})
      if (f.size > 10e6) return setErr('That file is over 10 MB. Export a shorter period.')
      const r = parseCsv(await f.text())
      if (r.length < 1 || r[0].length < 2) { setRows(null); return setErr('No columns found. Check that the file is a CSV.') }
      setRows(r); setMap(guessMapping(r, s.currency))
    }} /></label><p className="muted">The file is read on this device and isn't uploaded.</p><Err>{err}</Err>
    {rows && map && res && <>
      <div className="mapping">{col('date', 'Date')}{col('note', 'Description')}{col('amount', 'Amount')}{col('debit', 'Money out')}{col('credit', 'Money in')}
        <label>Date order<select id="c-order" value={map.order} onChange={e => change({ order: e.target.value as 'dmy' })}><option value="dmy">Day first</option><option value="mdy">Month first</option></select></label></div>
      <label className="check"><input type="checkbox" checked={map.flip} onChange={e => change({ flip: e.target.checked })} />Spending shows as positive numbers in this file (common for credit cards)</label>
      <p><b>{chosen.length} to import.</b> {dups > 0 && `${dups} already recorded, so left unticked. `}{res.outside > 0 && `${res.outside} dated outside 2000 to 2099 skipped. `}{res.unreadable > 0 && <span className="bad">{res.unreadable} without a readable date or amount skipped.</span>}</p>
      <ul className="rows imp">{res.ok.slice(0, 300).map((x, i) => <li key={i} className={on(i) ? '' : 'off'}><input type="checkbox" aria-label={`Import ${x.note}`} checked={on(i)} onChange={e => setFlip({ ...flip, [i]: e.target.checked })} /><span className="grow"><b>{x.note || 'No description'}</b><small>{fmtNear(x.date, today)}{x.dup && ' · already recorded'}</small></span><CatSelect id={`i-${i}`} label={`Category for ${x.note}`} kind={x.kind} value={cats[i] ?? x.cat} onChange={v => setCats({ ...cats, [i]: v })} /><span className={x.kind === 'income' ? 'num in' : 'num'}>{x.kind === 'income' && '+'}{m(x.amount)}</span></li>)}</ul>
      {res.ok.length > 300 && <p className="muted">Showing the first 300. All {chosen.length} ticked rows will be imported.</p>}
      <footer><button className="primary" disabled={!chosen.length} onClick={() => {
        const add: Tx[] = res.ok.flatMap((x, i) => on(i) ? [{ id: uid(), date: x.date, amount: x.amount, note: x.note, cat: cats[i] ?? x.cat }] : [])
        up(s => ({ ...s, tx: [...s.tx, ...add] }), `Imported ${add.length}`, true); open(null)
      }}>Import {chosen.length}</button></footer></>}
  </Modal>
}

export async function readBackup(f: File): Promise<State> {
  let x: unknown
  try { x = JSON.parse(await f.text()) } catch { throw new Error("This backup can't be read: it is not a JSON file.") }
  return validate(x)
}
const FAILED = "Sign-in didn't finish, so nothing has changed. You can try again."
/** Google's own button design: their logo, colours and wording. */
function GoogleButton({ failed }: { failed?: boolean }) {
  const [err, setErr] = useState(failed ? FAILED : '')
  return <><button type="button" className="google" onClick={async () => { setErr(''); setErr(await signIn()) }}>
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></svg>
    Continue with Google</button><Err>{err}</Err></>
}
const SYNC: Record<Cloud['kind'], [label: string, text: string]> = {
  off: ['', ''], linking: ['Syncing…', 'Checking your account.'], syncing: ['Syncing…', 'Sending and fetching the latest changes.'], synced: ['Synced', 'Your ledger is saved to your account.'],
  offline: ['Offline', "Your account can't be reached right now. Changes are saved in this browser and will sync when you're back online."], problem: ['Sync problem', ''],
  separate: ['Not synced', "The ledger in this browser isn't linked to this account, so it isn't syncing. Nothing has been uploaded, and your entries are still saved here."],
}
/** What to show: a lapsed session while offline is still "offline", and an unlinked ledger is "not synced" whatever the network does. */
function useSync() {
  const { state, linked } = useLedger(), c = useCloud(), email = useEmail()
  const kind = email === null && linked && !navigator.onLine ? 'offline' : email && state && !linked && c.kind !== 'linking' ? 'separate' : c.kind
  return { email, kind, label: SYNC[kind][0], text: kind === 'problem' ? c.why! : SYNC[kind][1] }
}
export function SyncButton() {
  const { open } = useApp(), { email, kind, label } = useSync(), go = () => open({ k: 'account' })
  return kind !== 'off' ? <button className={`sync ${kind}`} onClick={go}><i aria-hidden="true" />{label}</button> : email === null ? <button onClick={go}>Sign in</button> : null
}
const backup = (s: State, name: string) => download(name, JSON.stringify(s), 'application/json')
function Facts({ s, today }: { s: State; today: string }) {
  const now = autopost(s, today), kind = kindOf(now), last = now.tx.reduce((a, t) => t.date > a ? t.date : a, '')
  const bal = now.tx.reduce((a, t) => t.date > today ? a : a + (kind(t.cat) === 'income' ? t.amount : -t.amount), now.opening)
  const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: s.currency }).format(bal / 10 ** digitsOf(s.currency))
  return <dl><div><dt>Balance</dt><dd>{money}</dd></div><div><dt>Entries</dt><dd>{now.tx.length}</dd></div><div><dt>Bills and goals</dt><dd>{now.recs.length + now.goals.length}</dd></div><div><dt>Latest entry</dt><dd>{last ? fmtNear(last, today, { day: 'numeric', month: 'short' }) : 'None'}</dd></div></dl>
}
/** For a browser whose ledger isn't linked to the account: upload it, or choose which of two ledgers to keep. */
function MoveLedger({ here }: { here: State }) {
  const { open, today } = useApp(), [acct, setAcct] = useState<Local | null>(null), [keep, setKeep] = useState<'browser' | 'account' | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const look = useCallback(() => { setAcct(null); setKeep(null); accountLedger().then(setAcct, () => setErr("Your account can't be reached, so nothing has been changed.")) }, [])
  useEffect(look, [look])
  const theirs = acct?.state, file = `ledger-${keep === 'browser' ? 'account' : 'browser'}-${today}.json`, spare = keep === 'browser' ? theirs : here
  const choose = async (k: 'browser' | 'account') => { setBusy(true); setErr(''); const e = await chooseLedger(k, { here, account: acct! }); setBusy(false); setErr(e); if (e) look() }
  const pick = (k: 'browser' | 'account') => { setErr(''); setKeep(k); backup(k === 'browser' ? theirs! : here, `ledger-${k === 'browser' ? 'account' : 'browser'}-${today}.json`) }
  return <><Err>{err}</Err>
    {!acct ? err ? <div className="acts"><button onClick={() => { setErr(''); look() }}>Try again</button></div> : <p role="status">Checking what's in your account…</p>
      : !theirs ? <><p>Your account is empty. Upload this ledger to use it on all your devices. It stays in this browser too.</p><div className="pickone"><section><h3>In this browser</h3><Facts s={here} today={today} /></section></div></>
      : keep ? <div className="confirm"><p>{keep === 'browser' ? "Your account's ledger will be replaced by this browser's, on every device you use." : "This browser's ledger will be replaced by the one in your account."}</p>
          <p>A backup of the one being replaced is downloading as <b>{file}</b>. Check it's in your downloads first. <button className="link" onClick={() => backup(spare!, file)}>Download again</button></p>
          <div className="acts"><button className="danger" disabled={busy} onClick={() => choose(keep)}>{busy ? 'Replacing…' : keep === 'browser' ? "Replace my account's ledger" : "Replace this browser's ledger"}</button><button disabled={busy} onClick={() => setKeep(null)}>Back</button></div></div>
      : <><p>You have two different ledgers. Choose which one to keep. They can't be combined, because rent or pay in both would count twice.</p>
          <div className="pickone"><section><h3>In this browser</h3><Facts s={here} today={today} /><button onClick={() => pick('browser')}>Keep this one</button></section><section><h3>In your account</h3><Facts s={theirs} today={today} /><button onClick={() => pick('account')}>Keep this one</button></section></div></>}
    {!keep && <footer><button disabled={busy} onClick={() => open(null)}>Not now</button>{acct && !theirs && <button className="primary" disabled={busy} onClick={() => choose('browser')}>{busy ? 'Uploading…' : 'Upload this ledger'}</button>}</footer>}</>
}
function AccountControls({ synced }: { synced: boolean }) {
  const { open, today } = useApp(), { state } = useLedger()
  const [ask, setAsk] = useState<'out' | 'delete' | null>(null), [remove, setRemove] = useState(false), [word, setWord] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const act = async (f: () => Promise<string>, done: string) => { setBusy(true); setErr(''); const e = await f(); setBusy(false); if (e) setErr(e); else if (done) open({ k: 'account', done }) }
  const save = () => act(async () => { const { data, err } = await accountData(); if (data) download(`ledger-account-data-${today}.json`, JSON.stringify(data, null, 2), 'application/json'); return err ?? '' }, '')
  const show = (a: 'out' | 'delete') => { setAsk(a); setRemove(false); setWord(''); setErr('') }
  const also = <label className="check"><input type="checkbox" checked={remove} onChange={e => setRemove(e.target.checked)} />Also remove the ledger from this browser</label>
  return <section className="controls"><h3>Your data</h3>
    {ask === 'out' ? <div className="confirm calm"><p>Your other devices stay signed in.{state && (synced ? ' The ledger stays in this browser unless you remove it. On a shared computer, remove it.' : ' The ledger in this browser stays here.')}</p>
        {state && synced && also}<div className="acts"><button className="primary" disabled={busy} onClick={() => act(() => leave(remove), remove ? 'You are signed out, and the ledger has been removed from this browser. It is still in your account.' : 'You are signed out.')}>{busy ? 'Signing out…' : 'Sign out'}</button><button disabled={busy} onClick={() => setAsk(null)}>Cancel</button></div></div>
      : ask === 'delete' ? <div className="confirm"><p>This permanently deletes your account and the ledger in it. It can't be undone, and we can't recover it for you. Download your data first if you may want it.</p>
          <p>Devices you have used keep their own copy until you erase it there.</p>{state && also}
          <label>Type <b>delete</b> to confirm<input id="del-word" value={word} autoComplete="off" autoCapitalize="none" onChange={e => setWord(e.target.value)} /></label>
          <div className="acts"><button className="danger" disabled={busy || word.trim().toLowerCase() !== 'delete'} onClick={() => act(() => deleteAccount(remove), 'Your account and everything in it has been deleted.')}>{busy ? 'Deleting…' : 'Delete my account'}</button><button disabled={busy} onClick={() => setAsk(null)}>Cancel</button></div></div>
      : <div className="acts wraps"><button disabled={busy} onClick={save}>{busy ? 'Preparing…' : 'Download my data'}</button><button disabled={busy} onClick={() => show('out')}>Sign out</button><button className="danger" disabled={busy} onClick={() => show('delete')}>Delete account</button></div>}
    <Err>{err}</Err></section>
}
export function AccountDialog({ failed, done }: { failed?: boolean; done?: string }) {
  const { open } = useApp(), { linked, state } = useLedger(), { email, kind, label, text } = useSync(), move = email && kind === 'separate' && state
  if (done) return <Modal title="Your account"><p role="status">{done}</p><footer><button className="primary" onClick={() => open(null)}>Done</button></footer></Modal>
  return <Modal title={email ? 'Your account' : 'Sign in to Ledger'}>
    {email ? <><p>Signed in as <b>{email}</b></p><div role="status"><h3>{label}</h3><p>{!state && kind === 'synced' ? 'Your account has no ledger yet.' : text}</p></div></>
      : <><p>{linked ? 'Sign in again to carry on syncing. Your entries are still saved in this browser.' : 'An account is optional. Everything works without one.'}</p><GoogleButton failed={failed} />
        <small>Google shares your name, email address and profile picture to create your account.{!linked && ' Your ledger is only uploaded if you choose to.'}</small></>}
    {move && <MoveLedger here={move} />}
    {email && <AccountControls synced={!!linked && !move} />}
    {!move && <footer>{email && (kind === 'offline' || kind === 'problem') && <button onClick={() => soon(0)}>Try again</button>}<button onClick={() => open(null)}>{email || linked ? 'Close' : 'Continue without an account'}</button></footer>}
  </Modal>
}
function SetupAccount({ linked }: { linked: boolean }) {
  const { open } = useApp(), email = useEmail(), manage = <button type="button" onClick={() => open({ k: 'account' })}>Manage account</button>
  return email === undefined ? null : <div className="account">{!email ? <><GoogleButton /><small>Optional. Everything works without an account.</small></>
    : linked ? <><p>Signed in as {email}. The ledger you start here will sync to your account.</p>{manage}</>
    : <><p>Signed in as {email}, but your account can't be reached. A ledger started now stays in this browser only.</p><div className="acts"><button type="button" onClick={() => soon(0)}>Try again</button>{manage}</div></>}</div>
}
export function SettingsDialog() {
  const { s, up, open, today, sample, replace, erase: eraseAll, synced } = useApp(), { m } = useMoney(), email = useEmail(), [next, setNext] = useState<State | null>(null), [err, setErr] = useState(''), [erase, setErase] = useState(false), [busy, setBusy] = useState(false), [stuck, setStuck] = useState('')
  const [open0, setOpen0] = useState(s.opening), [neg, setNeg] = useState(s.opening < 0)
  return <Modal title="Settings and data">
    {!sample && email !== undefined && <><h3>Account</h3>{email ? <div className="acts"><p className="grow">Signed in as <b>{email}</b></p><button onClick={() => open({ k: 'account' })}>Manage account</button></div> : <div className="acts"><button onClick={() => open({ k: 'account' })}>Sign in</button><small>Optional</small></div>}</>}
    <h3>Opening balance</h3><div className="cols"><label>Money on {fmtNear(s.start, today, { day: 'numeric', month: 'long' })}<MoneyInput id="o-bal" label="Opening balance" value={Math.abs(open0)} onCommit={n => { setOpen0(neg ? -n : n); up(s => ({ ...s, opening: neg ? -n : n }), 'Opening balance saved', true) }} /></label>
      <label className="check"><input type="checkbox" checked={neg} onChange={e => { setNeg(e.target.checked); const v = Math.abs(open0) * (e.target.checked ? -1 : 1); setOpen0(v); up(s => ({ ...s, opening: v }), 'Opening balance saved', true) }} />Overdrawn</label></div>
    <h3>Backup</h3><p>{sample ? 'You are looking at sample data. Your own ledger is not affected.' : synced ? 'Your ledger syncs to your account. Anything deleted by mistake is deleted there too, so keep a backup.' : 'Your ledger exists only in this browser. Clearing site data erases it, so keep a backup.'}</p>
    <div className="acts"><button onClick={() => download(`ledger-${sample ? 'sample' : today}.json`, JSON.stringify(s), 'application/json')}>Download backup</button><button onClick={() => download('ledger.csv', toCsv(s), 'text/csv')}>Export CSV</button></div>
    {!sample && <><label className="file">Restore a backup<input id="restore" type="file" accept=".json,application/json" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; setErr(''); setNext(null); try { setNext(await readBackup(f)) } catch (x) { setErr((x as Error).message) } }} /></label><Err>{err}</Err>
      {next && <div className="confirm"><p>Replace your current {s.tx.length} entries (opening balance {m(s.opening)}) with {next.tx.length} from this file{synced && ', on every device you use'}? Download a backup first if you may want them back.</p><button className="danger" onClick={() => { replace(next); open(null) }}>Replace my ledger</button></div>}
      <h3>Erase</h3>{erase ? <div className="confirm"><p>This deletes every entry, budget and goal from {synced ? 'your account and every device you use' : 'this browser'}. It can't be undone.</p><button className="danger" disabled={busy} onClick={async () => { setBusy(true); const e = await eraseAll(); setBusy(false); setStuck(e); if (!e) open(null) }}>{busy ? 'Erasing…' : 'Erase everything'}</button><Err>{stuck}</Err></div> : <button className="danger" onClick={() => setErase(true)}>Erase ledger</button>}</>}
  </Modal>
}

export function MoreDialog() {
  const { go, open } = useApp(), L: [IconName, string, () => void][] = [
    ...(['today', 'year', 'budget', 'transactions', 'recurring', 'goals', 'review'] as Route[]).map((r): [IconName, string, () => void] => [r, r === 'transactions' ? 'Entries' : r[0].toUpperCase() + r.slice(1), () => { go(r); open(null) }]),
    ['import', 'Import', () => open({ k: 'import' })], ['settings', 'Settings', () => open({ k: 'settings' })]]
  return <Modal title="Menu"><div className="menu">{L.map(([n, t, f]) => <button key={n} onClick={f}><Icon n={n} size={20} />{t}</button>)}</div></Modal>
}

const CUR = ['GBP', 'EUR', 'USD', 'INR', 'AUD', 'CAD', 'NZD', 'SGD', 'AED', 'CHF', 'SEK', 'ZAR', 'JPY']
const BY: Record<string, string> = { GB: 'GBP', US: 'USD', IN: 'INR', AU: 'AUD', CA: 'CAD', NZ: 'NZD', SG: 'SGD', AE: 'AED', CH: 'CHF', SE: 'SEK', ZA: 'ZAR', JP: 'JPY', IE: 'EUR', DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR' }
export function Setup({ today, done, sample, linked }: { linked: boolean; today: string; done: (s: State) => void; sample: (cur: string) => void }) {
  const [cur, setCur] = useState(BY[navigator.language.split('-')[1]] ?? 'GBP'), [err, setErr] = useState('')
  return <main className="setup"><div className="intro"><h1>Your ledger</h1><p>See what's safe to spend today, and where you'll be at the end of the year.</p><button onClick={() => sample(cur)}>Explore sample data</button><SetupAccount linked={linked} />
    <label className="file">Or restore a backup<input id="setup-restore" type="file" accept=".json,application/json" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; try { done(await readBackup(f)) } catch (x) { setErr((x as Error).message) } }} /></label></div>
    <form onSubmit={e => {
      e.preventDefault()
      const f = new FormData(e.currentTarget), d = digitsOf(cur), bad: string[] = []
      const get = (k: string) => { const v = String(f.get(k) ?? '').trim(), n = v ? Math.round(+v.replace(/[,\s]/g, '') * 10 ** d) : 0; if (!Number.isSafeInteger(n) || n < 0 && k !== 'opening') { bad.push(k); return 0 } return n }
      const s = emptyState(cur, today); s.opening = get('opening')
      const pay = get('income'), day = Math.min(31, Math.max(1, +(f.get('payday') || 1)))
      // January has 31 days, so any payday is a valid first date. Only paydays from today on are recorded.
      if (pay) s.recs.push({ id: uid(), name: 'Salary', amount: pay, cat: 'salary', freq: 'monthly', start: `${yearOf(today)}-01-${String(day).padStart(2, '0')}`, through: shift(s.start, -1) })
      for (const c of s.cats) if (c.kind === 'expense') c.limits = Array(12).fill(get(c.id))
      if (bad.length) return setErr('Use plain numbers above zero, like 1250.50.')
      done(s)
    }}>
      <label>Currency<select id="su-cur" value={cur} onChange={e => setCur(e.target.value)}>{CUR.map(c => <option key={c} value={c}>{new Intl.DisplayNames(undefined, { type: 'currency' }).of(c)} ({c})</option>)}</select></label>
      <label>Money you have now<input id="su-open" name="opening" inputMode="text" placeholder="0" /></label>
      <div className="cols"><label>Take-home pay each month<input id="su-inc" name="income" inputMode="decimal" placeholder="0" /></label><label>Payday (day of month)<input id="su-day" name="payday" type="number" min="1" max="31" defaultValue="28" /></label></div>
      <fieldset className="limits"><legend>Rough monthly budget (all optional)</legend>{defaultCats().filter(c => c.kind === 'expense').map(c => <label key={c.id}>{c.name}<input id={`su-${c.id}`} name={c.id} inputMode="decimal" placeholder="0" /></label>)}</fieldset>
      <Err>{err}</Err><button className="primary">Start</button><p className="muted">Without an account, everything stays in this browser. Currency can't be changed later without starting again.</p>
    </form></main>
}
