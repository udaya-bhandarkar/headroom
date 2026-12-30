// Pure money logic. All amounts are integers in minor units (pence, cents).
// Dates are ISO strings, days are counted from 1970, and months are counted from year 0 (2027-01 is 2027 * 12),
// so nothing here is tied to a particular year.
import { brandOf } from './brands.ts'

const DAY = 864e5
/** Dates outside this range are typing or import mistakes. */
export const MIN = '2000-01-01', MAX = '2099-12-31'
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export type Kind = 'expense' | 'income'
/** `limits` is January to December, repeated every year. `from` replaces it from a month ("2027-06") onwards,
 *  and `once` changes a single month. Read them with limitFor and write them with setLimit. */
export type Cat = { id: string; name: string; kind: Kind; rollover: boolean; limits: number[]; from?: Record<string, number>; once?: Record<string, number> }
/** `next`: pay that counts in the month after its date. */
export type Tx = { id: string; date: string; amount: number; cat: string; note: string; rec?: string; group?: string; next?: true }
export type Freq = 'weekly' | 'fortnightly' | 'fourweekly' | 'monthly' | 'quarterly' | 'yearly'
/** `through`: occurrences up to this date have already been turned into transactions.
 *  `last`: a monthly item that falls on the last working day of each month. */
export type Rec = { id: string; name: string; amount: number; cat: string; freq: Freq; last?: true; start: string; end?: string; through: string }
export type Goal = { id: string; name: string; target: number; initial: number; start: string; due: string; saves: { id: string; date: string; amount: number }[] }
export type State = { v: 1; currency: string; opening: number; start: string; cats: Cat[]; tx: Tx[]; recs: Rec[]; goals: Goal[] }

export const uid = () => crypto.randomUUID()
export const iso = (i: number) => new Date(i * DAY).toISOString().slice(0, 10)
export const idx = (d: string) => Math.round(Date.parse(d) / DAY)
export const shift = (d: string, n: number) => iso(idx(d) + n)
export const inRange = (d: string) => d >= MIN && d <= MAX
export const yearOf = (d: string) => +d.slice(0, 4)
export const monthOf = (d: string) => yearOf(d) * 12 + +d.slice(5, 7) - 1
export const monthName = (m: number) => MONTHS[m % 12]
const monthKey = (m: number) => `${Math.floor(m / 12)}-${String(m % 12 + 1).padStart(2, '0')}`
/** Day number of the first of the month. */
export const monthStart = (m: number) => Date.UTC(Math.floor(m / 12), m % 12, 1) / DAY
export const monthDays = (m: number) => monthStart(m + 1) - monthStart(m)
export const localToday = (n = new Date()) =>
  `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
/** Today, or the ledger's first day if that is still to come. */
export const activeDay = (s: State, today: string) => today < s.start ? s.start : today
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
export const validDate = (d: unknown): d is string =>
  typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d

export const digitsOf = (cur: string) => new Intl.NumberFormat('en', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits ?? 2

// ---------- defaults ----------
const C = (id: string, name: string, kind: Kind = 'expense'): Cat => ({ id, name, kind, rollover: false, limits: Array(12).fill(0) })
export const defaultCats = (): Cat[] => [
  C('housing', 'Housing'), C('utilities', 'Utilities'), C('groceries', 'Groceries'), C('eating', 'Eating out'),
  C('transport', 'Transport'), C('shopping', 'Shopping'), C('health', 'Health'), C('fun', 'Fun'),
  C('subs', 'Subscriptions'), C('travel', 'Travel'), C('gifts', 'Gifts'), C('other', 'Other'),
  C('salary', 'Salary', 'income'), C('otherinc', 'Other income', 'income'),
]
export const FIXED_CATS = ['other', 'otherinc']
export const emptyState = (currency: string, today: string): State =>
  ({ v: 1, currency, opening: 0, start: today, cats: defaultCats(), tx: [], recs: [], goals: [] })

// ---------- limits ----------
const underlying = (c: Cat, m: number) => {
  const k = monthKey(m), last = Object.keys(c.from ?? {}).filter(x => x <= k).sort().at(-1)
  return last ? c.from![last] : c.limits[m % 12]
}
export const limitFor = (c: Cat, m: number) => c.once?.[monthKey(m)] ?? underlying(c, m)
/** Changes one month, or that month and every one after it. Earlier months keep the limit they had. */
export function setLimit(c: Cat, m: number, n: number, onwards: boolean): Cat {
  const { from = {}, once = {}, ...rest } = c, k = monthKey(m)
  const before = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).filter(([x]) => x < k))
  const kept = (r: Record<string, number>, name: string) => Object.keys(r).length ? { [name]: r } : {}
  if (!onwards) {
    const { [k]: _, ...others } = once
    return { ...rest, ...kept(from, 'from'), ...kept(n === underlying(c, m) ? others : { ...others, [k]: n }, 'once') }
  }
  const early = before(from), same = Object.keys(early).length ? underlying({ ...rest, from: early }, m) === n : rest.limits.every(x => x === n)
  return { ...rest, ...kept(same ? early : { ...early, [k]: n }, 'from'), ...kept(before(once), 'once') }
}

// ---------- recurring ----------
const DAYSTEP: Partial<Record<Freq, number>> = { weekly: 7, fortnightly: 14, fourweekly: 28 }
const MONTHSTEP: Partial<Record<Freq, number>> = { monthly: 1, quarterly: 3, yearly: 12 }

/** Easter Sunday as a day number (Gregorian computus). */
function easter(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114
  return Date.UTC(y, Math.floor(n / 31) - 1, n % 31 + 1) / DAY
}
/** The last Monday to Friday of a month that isn't a bank holiday in England. Only Easter and the last Mondays of May and August can fall this late. */
export function lastWorkday(m: number): string {
  const sunday = easter(Math.floor(m / 12)), weekday = (i: number) => (i + 4) % 7
  let i = monthStart(m + 1) - 1
  while (weekday(i) % 6 === 0 || i === sunday - 2 || i === sunday + 1 || weekday(i) === 1 && (m % 12 === 4 || m % 12 === 7) && i + 7 >= monthStart(m + 1)) i--
  return iso(i)
}

/** Every date a recurring item falls on, up to and including `until`. The 31st becomes the last day of shorter months. */
export function occurrences(r: Rec, until: string): string[] {
  const out: string[] = [], step = DAYSTEP[r.freq], last = r.end && r.end < until ? r.end : until
  if (step) for (let i = idx(r.start); i <= idx(last); i += step) out.push(iso(i))
  else for (let m = monthOf(r.start); m <= monthOf(last); m += MONTHSTEP[r.freq]!) {
    const d = r.last ? lastWorkday(m) : iso(monthStart(m) + Math.min(+r.start.slice(8), monthDays(m)) - 1)
    if (d >= r.start && d <= last) out.push(d)
  }
  return out
}

/** Occurrences up to `until` that are not yet transactions. */
export function pending(s: State, r: Rec, until: string): string[] {
  const next = paysNext(s, r), done = new Set(MONTHSTEP[r.freq] ? s.tx.filter(t => t.rec === r.id && !!t.next === next).map(t => monthOf(t.date)) : [])
  return occurrences(r, until).filter(d => d > r.through && d >= s.start && !done.has(monthOf(d)))
}

/** The same on every device, so two devices recording one payment produce one entry. */
const occurrenceId = (r: Rec, date: string) => `${r.id}:${MONTHSTEP[r.freq] && !r.last ? date.slice(0, 7) : date}`

/** Turn occurrences that have arrived into real transactions. Returns the same object when nothing changed. */
export function autopost(s: State, today: string): State {
  const tx: Tx[] = []
  let changed = false
  const recs = s.recs.map(r => {
    if (r.through >= today) return r
    changed = true
    for (const date of pending(s, r, today)) if (!s.tx.some(t => t.id === occurrenceId(r, date))) tx.push({ id: occurrenceId(r, date), date, amount: r.amount, cat: r.cat, note: r.name, rec: r.id, ...(paysNext(s, r) ? { next: true as const } : {}) })
    return { ...r, through: today }
  })
  return changed ? { ...s, recs, tx: [...s.tx, ...tx] } : s
}
/** Adds an entry that repeats. If its date has come it is recorded now, and later dates record themselves as they arrive. */
export function addRepeating(s: State, t: Tx, freq: Freq, today: string, last = false): State {
  const id = uid(), come = t.date <= today, others = s.tx.filter(x => x.id !== t.id)
  const rec: Rec = { id, name: t.note.slice(0, 80), amount: t.amount, cat: t.cat, freq, ...(last ? { last: true as const } : {}), start: t.date, through: come ? t.date : today }
  return autopost({ ...s, recs: [...s.recs, rec], tx: come ? [...others, late(s, rec, { ...t, rec: id })] : others }, today)
}
/** Pay from the second half of a month is for the next one, once it is set to arrive on the last working day. */
const late = (s: State, r: Rec, t: Tx): Tx => paysNext(s, r) && +t.date.slice(8) > 15 ? { ...t, next: true } : t
/** Saves changes to a repeating item. Pay already recorded keeps the month it counts in, unless it only now moves to the last working day. */
export function setRec(s: State, r: Rec): State {
  const old = s.recs.find(x => x.id === r.id), moved = !!old && !paysNext(s, old) && paysNext(s, r)
  return { ...s, recs: old ? s.recs.map(x => x === old ? { ...r, through: x.through } : x) : [...s.recs, r], tx: moved ? s.tx.map(t => t.rec === r.id ? late(s, r, t) : t) : s.tx }
}
/** What it costs over the twelve months from today. */
export const yearlyCost = (r: Rec, today: string) => r.amount * occurrences(r, shift(today, 364)).filter(d => d >= today).length

// ---------- totals ----------
export const kindOf = (s: State) => {
  const m = new Map(s.cats.map(c => [c.id, c.kind]))
  return (id: string): Kind => m.get(id) ?? 'expense'
}
/** Pay that lands on the last working day is for the month after, so that is the month it counts in. The balance still changes on the day. */
export const paysNext = (s: State, r?: Rec) => !!r?.last && kindOf(s)(r.cat) === 'income'
/** Looks up what was recorded in a category in a month. */
export function totals(s: State) {
  const t = new Map<string, number>(), kind = kindOf(s)
  for (const x of s.tx) { const k = `${x.cat} ${monthOf(x.date) + (x.next && kind(x.cat) === 'income' ? 1 : 0)}`; t.set(k, (t.get(k) ?? 0) + x.amount) }
  return (cat: string, m: number) => t.get(`${cat} ${m}`) ?? 0
}
export function carry(s: State, c: Cat, m: number, t = totals(s)): number {
  let n = 0
  if (c.rollover) for (let i = monthOf(s.start); i < m; i++) n += limitFor(c, i) - t(c.id, i)
  return n
}

/** Rent and utilities arrive as bills, so the everyday line leaves them out. */
export const isEveryday = (c: Cat) => c.kind === 'expense' && c.id !== 'housing' && c.id !== 'utilities'
/** Everyday spending so far after each of the first `days` days of a month, and the budget it comes out of. */
export function everyday(s: State, m: number, days: number) {
  const cats = s.cats.filter(isEveryday), ids = new Set(cats.map(c => c.id)), first = monthStart(m), upTo = Array<number>(days).fill(0)
  for (const x of s.tx) { const i = idx(x.date) - first; if (i >= 0 && i < days && ids.has(x.cat)) upTo[i] += x.amount }
  for (let i = 1; i < days; i++) upTo[i] += upTo[i - 1]
  return { upTo, budget: sum(cats.map(c => limitFor(c, m) + carry(s, c, m))) }
}

// ---------- goals ----------
export const savedIn = (g: Goal, m: number) => sum(g.saves.filter(x => monthOf(x.date) === m).map(x => x.amount))
export const goalSaved = (g: Goal) => g.initial + sum(g.saves.map(x => x.amount))
export function goalPlan(g: Goal, today: string) {
  const day = today < g.start ? g.start : today, m = monthOf(day), dueM = monthOf(g.due), saved = goalSaved(g), left = Math.max(0, g.target - saved)
  const thisMonth = savedIn(g, m), before = saved - thisMonth
  const missed = left > 0 && g.due < day
  const monthly = missed || dueM < m ? 0 : Math.ceil(Math.max(0, g.target - before) / (dueM - m + 1))
  const now = Math.min(left, Math.max(0, monthly - thisMonth))
  const later = dueM > m ? Math.ceil((left - now) / (dueM - m)) : 0
  const startM = monthOf(g.start), span = dueM - startM + 1
  const expected = g.initial + (g.target - g.initial) * Math.min(1, Math.max(0, m - startM) / span)
  const status = left === 0 ? 'done' as const : missed ? 'missed' as const : saved + 1 < expected ? 'behind' as const : 'on track' as const
  return { saved, left, monthly, now, later, dueM, status, expected, shortBy: Math.max(0, Math.round(expected - saved)) }
}

// ---------- safe to spend ----------
export function safeToSpend(s: State, today: string) {
  const day = activeDay(s, today), m = monthOf(day), kind = kindOf(s), t = totals(s), end = iso(monthStart(m + 1) - 1)
  let income = 0, spent = 0, bills = 0, saving = 0
  for (const c of s.cats) c.kind === 'income' ? income += t(c.id, m) : spent += t(c.id, m)
  for (const r of s.recs) {
    const late = paysNext(s, r) ? 1 : 0, due = pending(s, r, end).filter(d => monthOf(d) + late === m).length * r.amount
    kind(r.cat) === 'income' ? income += due : bills += due
  }
  for (const g of s.goals) saving += savedIn(g, m) + goalPlan(g, day).now
  const left = income - spent - bills - saving
  const daysLeft = monthDays(m) - +day.slice(8) + 1
  const spentToday = sum(s.tx.filter(x => x.date === day && !x.rec && kind(x.cat) === 'expense').map(x => x.amount))
  const perDay = Math.floor((left + spentToday) / daysLeft)
  return { m, income, spent, bills, saving, left, daysLeft, spentToday, perDay, today: Math.max(0, perDay - spentToday) }
}

// ---------- year projection ----------
/** One calendar year, day by day. It is worked out from the ledger's first year on, so each year starts where the last ended.
 *  Arrays are indexed by day of the year, `first` is the day number of 1 January, and `now` is -1 before the year begins. */
export function project(s: State, today: string, year = yearOf(activeDay(s, today))) {
  const lo = monthStart(Math.min(yearOf(s.start), year) * 12), first = monthStart(year * 12), stop = monthStart(year * 12 + 12), size = stop - lo, last = iso(stop - 1)
  const zero = () => Array<number>(size).fill(0)
  const spend = zero(), income = zero(), planned = zero(), planIn = zero(), toCome = Array<number>(12).fill(0), flex = zero(), save = zero()
  const add = (a: number[], d: string, n: number) => { const i = idx(d) - lo; if (i >= 0 && i < size) a[i] += n }
  const kind = kindOf(s), t = totals(s), startI = idx(s.start), day = activeDay(s, today), curM = monthOf(day)
  for (const x of s.tx) add(kind(x.cat) === 'income' ? income : spend, x.date, x.amount)
  const due: { date: string; rec: Rec }[] = [], recM = new Map<string, number>()
  for (const r of s.recs) for (const d of pending(s, r, last)) {
    const at = monthOf(d) + (paysNext(s, r) ? 1 : 0) - year * 12
    if (kind(r.cat) === 'income' && at >= 0 && at < 12) toCome[at] += r.amount
    if (yearOf(d) === year) due.push({ date: d, rec: r })
    add(kind(r.cat) === 'income' ? planIn : planned, d, r.amount)
    const k = `${r.cat} ${monthOf(d)}`; recM.set(k, (recM.get(k) ?? 0) + r.amount)
  }
  due.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)
  const plans = s.goals.map(g => goalPlan(g, day))
  let toSave = 0
  for (let m = curM; m < year * 12 + 12; m++) {
    const from = Math.max(idx(today) + 1, monthStart(m), startI), end = monthStart(m + 1) - 1
    if (from <= end) for (const c of s.cats) if (c.kind === 'expense') {
      const avail = limitFor(c, m) + (m === curM ? carry(s, c, m, t) : 0)
      const rest = Math.max(0, avail - t(c.id, m) - (recM.get(`${c.id} ${m}`) ?? 0)) / (end - from + 1)
      if (rest) for (let i = from; i <= end; i++) flex[i - lo] += rest
    }
    for (const p of plans) {
      const n = m === curM ? p.now : m <= p.dueM && p.status !== 'missed' ? Math.min(p.later, Math.max(0, p.left - p.now - p.later * (m - curM - 1))) : 0
      save[end - lo] += n; toSave += n
    }
  }
  for (const g of s.goals) for (const x of g.saves) add(save, x.date, x.amount)
  const balance = zero()
  let b = s.opening
  for (let i = 0; i < size; i++) {
    if (i >= startI - lo) b += income[i] + planIn[i] - spend[i] - planned[i] - flex[i] - save[i]
    balance[i] = b
  }
  // Month plan: the limit, or the known bills if they exceed it.
  const months = MONTHS.map((_, k) => {
    const m = year * 12 + k, at = monthStart(m) - first, days = monthDays(m)
    let plan = 0, actual = 0, inc = 0
    for (const c of s.cats) {
      if (c.kind === 'expense') { plan += limitFor(c, m); actual += t(c.id, m) } else inc += t(c.id, m)
    }
    const range = (a: number[]) => sum(a.slice(monthStart(m) - lo, monthStart(m) - lo + days))
    return { at, days, plan, actual, forecast: Math.round(actual + range(planned) + range(flex)), income: inc + toCome[k] }
  })
  const cut = (a: number[]) => a.slice(first - lo), days = stop - first
  return { year, first, days, before: first > lo ? balance[first - lo - 1] : s.opening, now: Math.min(days - 1, Math.max(-1, idx(today) - first)), spend: cut(spend), planned: cut(planned), balance: cut(balance), due, months,
    yearEnd: Math.round(balance[size - 1]), inGoals: toSave + sum(s.goals.map(g => g.initial + sum(g.saves.filter(x => x.date <= last).map(x => x.amount)))) }
}
export type Projection = ReturnType<typeof project>

// ---------- parsing ----------
/** "1,234.50", "1.234,50", "£12", "(12.00)" → signed minor units, or null. */
export function parseAmount(raw: string, digits = 2): number | null {
  let v = raw.replace(/[\s'\u00a0]/g, '')
  const neg = /^\(.*\)$/.test(v) || /^[^\d]*[-−]/.test(v) || /-$/.test(v)
  v = v.replace(/[^\d.,]/g, '').replace(/^[.,](?=\d{3})/, '')
  if (!/\d/.test(v)) return null
  const cut = Math.max(v.lastIndexOf('.'), v.lastIndexOf(','))
  let whole = v, frac = ''
  if (cut >= 0 && v.length - cut - 1 !== 3 && v.length - cut - 1 <= 2) { whole = v.slice(0, cut); frac = v.slice(cut + 1) }
  const n = Math.round(+`${whole.replace(/[.,]/g, '') || 0}.${frac || 0}` * 10 ** digits)
  return n > 1e12 ? null : neg ? -n : n
}

const MON = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?'
const monNum = (x: string) => MONTHS.findIndex(m => m.toLowerCase().startsWith(x.slice(0, 3).toLowerCase())) + 1
const mk = (y: number, m: number, d: number) => {
  const v = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  return validDate(v) ? v : null
}
const fullYear = (y: string) => y.length === 2 ? 2000 + +y : +y

const WORDS: Record<string, string> = {
  housing: 'rent mortgage landlord council', utilities: 'electric electricity gas water broadband internet wifi energy phone mobile',
  groceries: 'grocery supermarket tesco sainsbury sainsburys aldi lidl asda waitrose morrisons walmart costco milk bread',
  eating: 'lunch dinner breakfast coffee restaurant takeaway cafe pizza pub drinks starbucks pret deliveroo doordash swiggy zomato mcdonalds',
  transport: 'bus train taxi uber lyft fuel petrol parking tube metro tfl car toll', shopping: 'clothes shoes amazon ikea electronics',
  health: 'gym pharmacy doctor dentist medicine optician', fun: 'cinema movie concert game games book books theatre museum',
  subs: 'netflix spotify icloud youtube subscription disney', travel: 'flight flights hotel airbnb holiday visa', gifts: 'gift present birthday charity donation',
  salary: 'salary wages paycheck payday', otherinc: 'refund interest dividend cashback bonus freelance',
}
export function guessCat(s: State, note: string, kind?: Kind): string {
  const n = note.trim().toLowerCase(), has = (id: string) => s.cats.some(c => c.id === id && (!kind || c.kind === kind))
  if (n) {
    const past = s.tx.findLast(t => t.note.toLowerCase() === n && has(t.cat))
    if (past) return past.cat
    const shop = brandOf(note), named = s.cats.find(c => has(c.id) && (shop ? n === c.name.toLowerCase() : ` ${n} `.includes(` ${c.name.toLowerCase()} `)))
    if (named) return named.id
    if (shop && has(shop.cat)) return shop.cat
    const words = new Set(n.split(/[^a-z]+/))
    for (const [id, list] of Object.entries(WORDS)) if (has(id) && list.split(' ').some(w => words.has(w))) return id
  }
  return kind === 'income' ? 'otherinc' : 'other'
}

// ---------- CSV ----------
export function parseCsv(text: string): string[][] {
  text = text.replace(/^\ufeff/, '')
  const head = text.split(/\r?\n/, 1)[0]
  const sep = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0]
  const rows: string[][] = []
  let row: string[] = [], cell = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += c; i++ } else q = false } else cell += c }
    else if (c === '"' && !cell.trim()) { q = true; cell = '' }
    else if (c === sep) { row.push(cell.trim()); cell = '' }
    else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = '' }
    else if (c !== '\r') cell += c
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row) }
  return rows.filter(r => r.some(Boolean))
}
export type Order = 'dmy' | 'mdy'
export function parseDate(v: string, order: Order): string | null {
  let m = v.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (m) return mk(+m[1], +m[2], +m[3])
  m = v.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d\d)\b/)
  if (m) { const y = fullYear(m[3]); return order === 'dmy' ? mk(y, +m[2], +m[1]) : mk(y, +m[1], +m[2]) }
  m = v.match(new RegExp(`^(\\d{1,2})[- ](${MON})[- ,]+(\\d{4}|\\d\\d)\\b`, 'i'))
  if (m) return mk(fullYear(m[3]), monNum(m[2]), +m[1])
  m = v.match(new RegExp(`^(${MON}) (\\d{1,2}),? (\\d{4})\\b`, 'i'))
  return m ? mk(+m[3], monNum(m[1]), +m[2]) : null
}
export type Mapping = { header: boolean; date: number; note: number; amount: number; debit: number; credit: number; order: Order; flip: boolean }
export function guessMapping(rows: string[][], currency: string): Mapping {
  const h = rows[0].map(x => x.toLowerCase()), header = !h.some(x => parseDate(x, 'dmy') || parseDate(x, 'mdy'))
  const find = (...ws: string[]) => { for (const w of ws) { const i = h.findIndex(x => x.includes(w)); if (i >= 0) return i } return -1 }
  const body = rows.slice(header ? 1 : 0), sample = body[0] ?? []
  let date = header ? find('date', 'posted') : -1
  if (date < 0) date = sample.findIndex(x => parseDate(x, 'dmy') || parseDate(x, 'mdy'))
  const debit = header ? find('debit', 'money out', 'paid out', 'withdrawal') : -1, credit = header ? find('credit', 'money in', 'paid in', 'deposit') : -1
  let amount = debit >= 0 ? -1 : header ? find('amount', 'value') : -1
  if (amount < 0 && debit < 0) amount = sample.findIndex((x, i) => i !== date && /^[-+(£$€₹\s]*\d[\d.,]*\)?$/.test(x))
  let note = header ? find('description', 'merchant', 'payee', 'details', 'name', 'memo', 'note', 'narrative', 'reference') : -1
  if (note < 0) note = sample.findIndex((x, i) => i !== date && i !== amount && /[a-z]{3}/i.test(x))
  let order: Order = currency === 'USD' ? 'mdy' : 'dmy'
  for (const r of body) {
    const m = (r[date] ?? '').match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ]/)
    if (m && +m[1] > 12) { order = 'dmy'; break }
    if (m && +m[2] > 12) { order = 'mdy'; break }
  }
  return { header, date, note, amount, debit, credit, order, flip: false }
}
export type ImportRow = { date: string; note: string; amount: number; kind: Kind; cat: string; dup: boolean }
export function importRows(rows: string[][], map: Mapping, s: State): { ok: ImportRow[]; outside: number; unreadable: number } {
  const digits = digitsOf(s.currency), kind = kindOf(s), ok: ImportRow[] = []
  let outside = 0, unreadable = 0
  // Splits count as one bank line, and each existing entry can only match once.
  const have = new Map<string, { date: string; amount: number; kind: Kind; rec: boolean }>()
  for (const t of s.tx) {
    const k = t.group ?? t.id, o = have.get(k)
    if (o) o.amount += t.amount; else have.set(k, { date: t.date, amount: t.amount, kind: kind(t.cat), rec: !!t.rec })
  }
  for (const r of rows.slice(map.header ? 1 : 0)) {
    const date = parseDate(r[map.date] ?? '', map.order)
    const cell = (i: number) => i < 0 ? null : parseAmount(r[i] ?? '', digits)
    let n = map.debit >= 0 || map.credit >= 0 ? Math.abs(cell(map.credit) ?? 0) - Math.abs(cell(map.debit) ?? 0) : cell(map.amount)
    if (!date || !n) { unreadable++; continue }
    if (!inRange(date)) { outside++; continue }
    if (map.flip) n = -n
    const k: Kind = n > 0 ? 'income' : 'expense', amount = Math.abs(n), note = (r[map.note] ?? '').slice(0, 200)
    const hit = [...have].find(([, h]) => h.amount === amount && h.kind === k && (h.date === date || h.rec && Math.abs(idx(h.date) - idx(date)) <= 4))
    if (hit) have.delete(hit[0])
    ok.push({ date, note, amount, kind: k, cat: guessCat(s, note, k), dup: !!hit })
  }
  return { ok, outside, unreadable }
}
export function toCsv(s: State): string {
  const name = new Map(s.cats.map(c => [c.id, c.name])), kind = kindOf(s), d = digitsOf(s.currency)
  // A leading = + - @ would run as a formula in Excel, so it is quoted with an apostrophe.
  const q = (v: string) => `"${(/^[=+\-@\t]/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`
  return ['Date,Description,Category,Amount', ...s.tx.toSorted((a, b) => a.date < b.date ? -1 : 1)
    .map(t => [t.date, q(t.note), q(name.get(t.cat) ?? ''), ((kind(t.cat) === 'income' ? 1 : -1) * t.amount / 10 ** d).toFixed(d)].join(','))].join('\r\n')
}

// ---------- backup ----------
/** Checks a restored file field by field and returns a clean copy; throws a readable error. */
export function validate(x: any): State {
  const bad = (w: string): never => { throw new Error(`This backup can't be read: ${w}.`) }
  if (!x || x.v !== 1 || ![x.cats, x.tx, x.recs, x.goals].every(Array.isArray)) bad('it is not a Headroom backup')
  const str = (v: unknown, w: string) => typeof v === 'string' ? v : bad(w)
  const int = (v: unknown, w: string, min = 0) => Number.isSafeInteger(v) && (v as number) >= min ? v as number : bad(w)
  const day = (v: unknown, w: string, y = true) => validDate(v) && (!y || inRange(v)) ? v : bad(w)
  try { digitsOf(x.currency) } catch { bad('unknown currency') }
  const dated = (v: any, name: 'from' | 'once') => {
    if (v === undefined) return {}
    if (!v || typeof v !== 'object' || !Object.keys(v).every(k => /^\d{4}-(0[1-9]|1[0-2])$/.test(k))) bad('budget limits')
    return { [name]: Object.fromEntries(Object.entries(v).map(([k, n]) => [k, int(n, 'budget limit')])) }
  }
  const cats: Cat[] = x.cats.map((c: any) => ({
    id: str(c.id, 'category id'), name: str(c.name, 'category name'), kind: c.kind === 'income' ? 'income' : 'expense', rollover: !!c.rollover,
    limits: Array.isArray(c.limits) && c.limits.length === 12 ? c.limits.map((n: unknown) => int(n, 'budget limit')) : bad('budget limits'),
    ...dated(c.from, 'from'), ...dated(c.once, 'once'),
  }))
  const ids = new Set(cats.map(c => c.id))
  if (!FIXED_CATS.every(i => ids.has(i))) bad('built-in categories are missing')
  const cat = (v: unknown) => ids.has(v as string) ? v as string : bad('a record has an unknown category')
  return {
    v: 1, currency: x.currency, opening: int(x.opening, 'opening balance', -Number.MAX_SAFE_INTEGER), start: day(x.start, 'start date'), cats,
    tx: x.tx.map((t: any) => ({ id: str(t.id, 'transaction id'), date: day(t.date, 'transaction date'), amount: int(t.amount, 'transaction amount', 1), cat: cat(t.cat), note: str(t.note, 'transaction note'), ...(t.rec ? { rec: str(t.rec, 'link') } : {}), ...(t.group ? { group: str(t.group, 'link') } : {}), ...(t.next === true ? { next: true as const } : {}) })),
    recs: x.recs.map((r: any) => ({ id: str(r.id, 'recurring id'), name: str(r.name, 'recurring name'), amount: int(r.amount, 'recurring amount', 1), cat: cat(r.cat), freq: r.freq in { ...DAYSTEP, ...MONTHSTEP } ? r.freq : bad('recurring schedule'), ...(r.last === true && r.freq === 'monthly' ? { last: true as const } : {}), start: day(r.start, 'recurring date', false), ...(r.end ? { end: day(r.end, 'recurring end', false) } : {}), through: day(r.through, 'recurring date', false) })),
    goals: x.goals.map((g: any) => ({ id: str(g.id, 'goal id'), name: str(g.name, 'goal name'), target: int(g.target, 'goal target', 1), initial: int(g.initial, 'goal amount'), start: day(g.start, 'goal date', false), due: day(g.due, 'goal date', false), saves: Array.isArray(g.saves) ? g.saves.map((v: any) => ({ id: str(v.id, 'saving id'), date: day(v.date, 'saving date'), amount: int(v.amount, 'saving amount', 1) })) : bad('goal savings') })),
  }
}
