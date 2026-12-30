// Pure money logic. All amounts are integers in minor units (pence, cents).
export const YEAR = 2027
const DAY = 864e5, D0 = Date.UTC(YEAR, 0, 1)
export const FIRST = '2027-01-01', LAST = '2027-12-31'
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const DIM = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
export const MSTART = DIM.map((_, m) => DIM.slice(0, m).reduce((a, b) => a + b, 0))

export type Kind = 'expense' | 'income'
export type Cat = { id: string; name: string; kind: Kind; rollover: boolean; limits: number[] }
export type Tx = { id: string; date: string; amount: number; cat: string; note: string; rec?: string; group?: string }
export type Freq = 'weekly' | 'fortnightly' | 'fourweekly' | 'monthly' | 'quarterly' | 'yearly'
/** `through`: occurrences up to this date have already been turned into transactions. */
export type Rec = { id: string; name: string; amount: number; cat: string; freq: Freq; start: string; end?: string; through: string }
export type Goal = { id: string; name: string; target: number; initial: number; start: string; due: string; saves: { id: string; date: string; amount: number }[] }
export type State = { v: 1; currency: string; opening: number; start: string; cats: Cat[]; tx: Tx[]; recs: Rec[]; goals: Goal[] }

export const uid = () => crypto.randomUUID()
export const iso = (i: number) => new Date(D0 + i * DAY).toISOString().slice(0, 10)
export const idx = (d: string) => Math.round((Date.parse(d) - D0) / DAY)
export const inYear = (d: string) => d >= FIRST && d <= LAST
export const monthOf = (d: string) => +d.slice(5, 7) - 1
export const clampDate = (d: string) => d < FIRST ? FIRST : d > LAST ? LAST : d
export const localToday = (n = new Date()) =>
  `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
const absMonth = (d: string) => (+d.slice(0, 4) - YEAR) * 12 + monthOf(d)
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
export const validDate = (d: unknown): d is string =>
  typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d

export const digitsOf = (cur: string) => new Intl.NumberFormat('en', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits ?? 2

// ---------- defaults ----------
const C = (id: string, name: string, kind: Kind = 'expense'): Cat => ({ id, name, kind, rollover: false, limits: Array(12).fill(0) })
export const defaultCats = (): Cat[] => [
  C('housing', 'Housing'), C('utilities', 'Utilities'), C('groceries', 'Groceries'), C('eating', 'Eating out'),
  C('transport', 'Transport'), C('shopping', 'Shopping'), C('health', 'Health'), C('fun', 'Entertainment'),
  C('subs', 'Subscriptions'), C('travel', 'Travel'), C('gifts', 'Gifts'), C('other', 'Everything else'),
  C('salary', 'Salary', 'income'), C('otherinc', 'Other income', 'income'),
]
export const FIXED_CATS = ['other', 'otherinc']
export const emptyState = (currency: string, today: string): State =>
  ({ v: 1, currency, opening: 0, start: clampDate(today), cats: defaultCats(), tx: [], recs: [], goals: [] })

// ---------- recurring ----------
const DAYSTEP: Partial<Record<Freq, number>> = { weekly: 7, fortnightly: 14, fourweekly: 28 }
const MONTHSTEP: Partial<Record<Freq, number>> = { monthly: 1, quarterly: 3, yearly: 12 }

/** Every 2027 date a recurring item falls on. The 31st becomes the last day of shorter months. */
export function occurrences(r: Rec): string[] {
  const out: string[] = [], step = DAYSTEP[r.freq]
  if (step) {
    let i = idx(r.start)
    if (i < 0) i += Math.ceil(-i / step) * step
    for (; i < 365; i += step) out.push(iso(i))
  } else {
    const every = MONTHSTEP[r.freq]!, first = absMonth(r.start), day = +r.start.slice(8)
    for (let m = 0; m < 12; m++)
      if (m >= first && (m - first) % every === 0) out.push(iso(MSTART[m] + Math.min(day, DIM[m]) - 1))
  }
  return out.filter(d => !r.end || d <= r.end)
}

/** Occurrences not yet turned into transactions. */
export function pending(s: State, r: Rec): string[] {
  const done = new Set(MONTHSTEP[r.freq] ? s.tx.filter(t => t.rec === r.id).map(t => monthOf(t.date)) : [])
  return occurrences(r).filter(d => d > r.through && d >= s.start && !done.has(monthOf(d)))
}

/** The same on every device, so two devices recording one payment produce one entry. */
const occurrenceId = (r: Rec, date: string) => `${r.id}:${MONTHSTEP[r.freq] ? date.slice(0, 7) : date}`

/** Turn occurrences that have arrived into real transactions. Returns the same object when nothing changed. */
export function autopost(s: State, today: string): State {
  if (today < FIRST) return s
  const upto = clampDate(today), tx: Tx[] = []
  let changed = false
  const recs = s.recs.map(r => {
    if (r.through >= upto) return r
    changed = true
    for (const date of pending(s, r)) if (date <= upto && !s.tx.some(t => t.id === occurrenceId(r, date))) tx.push({ id: occurrenceId(r, date), date, amount: r.amount, cat: r.cat, note: r.name, rec: r.id })
    return { ...r, through: upto }
  })
  return changed ? { ...s, recs, tx: [...s.tx, ...tx] } : s
}
export const yearlyCost = (r: Rec) => r.amount * occurrences({ ...r, start: r.start, end: r.end }).length

// ---------- totals ----------
export const kindOf = (s: State) => {
  const m = new Map(s.cats.map(c => [c.id, c.kind]))
  return (id: string): Kind => m.get(id) ?? 'expense'
}
export function totals(s: State): Record<string, number[]> {
  const t: Record<string, number[]> = Object.fromEntries(s.cats.map(c => [c.id, Array(12).fill(0)]))
  for (const x of s.tx) if (t[x.cat]) t[x.cat][monthOf(x.date)] += x.amount
  return t
}
export function carry(s: State, c: Cat, m: number, t = totals(s)): number {
  let n = 0
  if (c.rollover) for (let i = monthOf(s.start); i < m; i++) n += c.limits[i] - t[c.id][i]
  return n
}

// ---------- goals ----------
export const savedIn = (g: Goal, m: number) => sum(g.saves.filter(x => monthOf(x.date) === m).map(x => x.amount))
export const goalSaved = (g: Goal) => g.initial + sum(g.saves.map(x => x.amount))
export function goalPlan(g: Goal, today: string) {
  const day = clampDate(today), m = monthOf(day), dueM = absMonth(g.due), saved = goalSaved(g), left = Math.max(0, g.target - saved)
  const thisMonth = savedIn(g, m), before = saved - thisMonth
  const missed = left > 0 && g.due < day
  const monthly = missed || dueM < m ? 0 : Math.ceil(Math.max(0, g.target - before) / (dueM - m + 1))
  const now = Math.min(left, Math.max(0, monthly - thisMonth))
  const later = dueM > m ? Math.ceil((left - now) / (dueM - m)) : 0
  const startM = absMonth(g.start), span = dueM - startM + 1
  const expected = g.initial + (g.target - g.initial) * Math.min(1, Math.max(0, m - startM) / span)
  const status = left === 0 ? 'done' as const : missed ? 'missed' as const : saved + 1 < expected ? 'behind' as const : 'on track' as const
  return { saved, left, monthly, now, later, dueM, status, expected, shortBy: Math.max(0, Math.round(expected - saved)) }
}

// ---------- safe to spend ----------
export function safeToSpend(s: State, today: string) {
  const day = clampDate(today), m = monthOf(day), kind = kindOf(s), t = totals(s)
  let income = 0, spent = 0, bills = 0, saving = 0
  for (const c of s.cats) c.kind === 'income' ? income += t[c.id][m] : spent += t[c.id][m]
  for (const r of s.recs) {
    const due = pending(s, r).filter(d => monthOf(d) === m).length * r.amount
    kind(r.cat) === 'income' ? income += due : bills += due
  }
  for (const g of s.goals) saving += savedIn(g, m) + goalPlan(g, today).now
  const left = income - spent - bills - saving
  const daysLeft = DIM[m] - +day.slice(8) + 1
  const spentToday = sum(s.tx.filter(x => x.date === day && !x.rec && kind(x.cat) === 'expense').map(x => x.amount))
  const perDay = Math.floor((left + spentToday) / daysLeft)
  return { m, income, spent, bills, saving, left, daysLeft, spentToday, perDay, today: Math.max(0, perDay - spentToday) }
}

// ---------- year projection ----------
export function project(s: State, today: string) {
  const zero = () => Array<number>(365).fill(0)
  const spend = zero(), income = zero(), planned = zero(), planIn = zero(), flex = zero(), save = zero()
  const kind = kindOf(s), t = totals(s), startI = idx(s.start)
  const now = today < FIRST ? -1 : idx(clampDate(today)), curM = monthOf(clampDate(today))
  for (const x of s.tx) (kind(x.cat) === 'income' ? income : spend)[idx(x.date)] += x.amount
  const due: { date: string; rec: Rec }[] = []
  const recM: Record<string, number[]> = {}
  for (const r of s.recs) for (const d of pending(s, r)) {
    due.push({ date: d, rec: r });
    (kind(r.cat) === 'income' ? planIn : planned)[idx(d)] += r.amount;
    (recM[r.cat] ??= Array(12).fill(0))[monthOf(d)] += r.amount
  }
  due.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)
  if (today <= LAST) for (let m = curM; m < 12; m++) {
    const from = Math.max(now + 1, MSTART[m], startI), end = MSTART[m] + DIM[m] - 1
    if (from <= end) for (const c of s.cats) if (c.kind === 'expense') {
      const avail = c.limits[m] + (m === curM ? carry(s, c, m, t) : 0)
      const rest = Math.max(0, avail - t[c.id][m] - (recM[c.id]?.[m] ?? 0)) / (end - from + 1)
      if (rest) for (let i = from; i <= end; i++) flex[i] += rest
    }
    for (const g of s.goals) {
      const p = goalPlan(g, today)
      save[end] += m === curM ? p.now : m <= p.dueM && p.status !== 'missed' ? Math.min(p.later, Math.max(0, p.left - p.now - p.later * (m - curM - 1))) : 0
    }
  }
  for (const g of s.goals) for (const x of g.saves) save[idx(x.date)] += x.amount
  const balance = zero()
  let b = s.opening
  for (let i = 0; i < 365; i++) {
    if (i >= startI) b += income[i] + planIn[i] - spend[i] - planned[i] - flex[i] - save[i]
    balance[i] = b
  }
  // Month plan: the limit, or the known bills if they exceed it.
  const months = DIM.map((_, m) => {
    let plan = 0, actual = 0, inc = 0
    for (const c of s.cats) {
      if (c.kind === 'expense') { plan += c.limits[m]; actual += t[c.id][m] } else inc += t[c.id][m]
    }
    const range = (a: number[]) => sum(a.slice(MSTART[m], MSTART[m] + DIM[m]))
    return { plan, actual, forecast: Math.round(actual + range(planned) + range(flex)), income: inc + range(planIn) }
  })
  return { now, spend, income, planned, planIn, flex, balance, due, months, yearEnd: Math.round(balance[364]), inGoals: sum(s.goals.map(goalSaved)) + sum(save) - sum(s.goals.flatMap(g => g.saves.map(x => x.amount))) }
}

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
export const shift = (d: string, n: number) => iso(idx(d) + n)
const WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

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
    const named = s.cats.find(c => has(c.id) && ` ${n} `.includes(` ${c.name.toLowerCase()} `))
    if (named) return named.id
    const words = new Set(n.split(/[^a-z]+/))
    for (const [id, list] of Object.entries(WORDS)) if (has(id) && list.split(' ').some(w => words.has(w))) return id
  }
  return kind === 'income' ? 'otherinc' : 'other'
}

export type Quick = { amount: number | null; date: string; cat: string; note: string; dateError: boolean }
export function parseQuick(text: string, s: State, today: string): Quick {
  let rest = ` ${text} `, date: string | null = null, bad = false
  const base = clampDate(today), usd = s.currency === 'USD'
  const take = (re: RegExp, f: (m: RegExpMatchArray) => string | null) => {
    if (date || bad) return
    const m = rest.match(re)
    if (!m) return
    const d = f(m)
    if (d) date = d; else bad = true
    rest = rest.replace(m[0], ' ')
  }
  const dm = () => take(new RegExp(`(?<![\\d.,£$€₹])\\b([0-3]?\\d)(?:st|nd|rd|th)?\\s+(${MON})\\b`, 'i'), m => mk(YEAR, monNum(m[2]), +m[1]))
  const md = () => take(new RegExp(`\\b(${MON})\\s+([0-3]?\\d)(?:st|nd|rd|th)?\\b(?![.,]\\d)`, 'i'), m => mk(YEAR, monNum(m[1]), +m[2]))
  take(/\b(\d{4})-(\d\d)-(\d\d)\b/, m => mk(+m[1], +m[2], +m[3]))
  take(/(?<!\d)(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d\d))?(?!\d)/, m => {
    const y = m[3] ? +m[3] % 100 + 2000 : YEAR
    return usd ? mk(y, +m[1], +m[2]) : mk(y, +m[2], +m[1])
  })
  if (usd) { md(); dm() } else { dm(); md() }
  take(/\b(\d{1,3}) days? ago\b/i, m => shift(base, -m[1]))
  take(/\byesterday\b/i, () => shift(base, -1))
  take(/\btomorrow\b/i, () => shift(base, 1))
  take(/\btoday\b/i, () => base)
  take(/\b(?:last |on )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i, m =>
    shift(base, -((new Date(base).getUTCDay() - WEEK.indexOf(m[1].toLowerCase()) + 7) % 7)))

  let amount: number | null = null, plus = false
  const num = rest.match(/(\+?)\s*[£$€₹]\s*(\d[\d.,]*)/) ?? rest.match(/(\+?)(?<![\w.])(\d[\d,]*[.,]\d{1,2})(?!\w)/) ?? rest.match(/(\+?)(?<![\w.])(\d[\d,]*)(?![\w%])/)
  if (num) {
    amount = parseAmount(num[2].replace(/[.,]$/, ''), digitsOf(s.currency)); plus = !!num[1]
    rest = rest.replace(num[0], ' ')
  }
  let cat = ''
  const tag = rest.match(/#([\w-]+)/)
  if (tag) {
    const hit = s.cats.find(c => c.name.toLowerCase().replace(/\s/g, '').startsWith(tag[1].toLowerCase()) || c.id === tag[1].toLowerCase())
    if (hit) { cat = hit.id; rest = rest.replace(tag[0], ' ') }
  }
  const note = rest.replace(/\s+/g, ' ').trim()
  return { amount: amount || null, date: date ?? base, cat: cat || guessCat(s, note, plus ? 'income' : undefined), note, dateError: bad || !inYear(date ?? base) }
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
  if (m) { const y = +m[3] % 100 + 2000; return order === 'dmy' ? mk(y, +m[2], +m[1]) : mk(y, +m[1], +m[2]) }
  m = v.match(new RegExp(`^(\\d{1,2})[- ](${MON})[- ,]+(\\d{4}|\\d\\d)\\b`, 'i'))
  if (m) return mk(+m[3] % 100 + 2000, monNum(m[2]), +m[1])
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
    if (!inYear(date)) { outside++; continue }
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
  if (!x || x.v !== 1 || ![x.cats, x.tx, x.recs, x.goals].every(Array.isArray)) bad('it is not a Ledger 2027 backup')
  const str = (v: unknown, w: string) => typeof v === 'string' ? v : bad(w)
  const int = (v: unknown, w: string, min = 0) => Number.isSafeInteger(v) && (v as number) >= min ? v as number : bad(w)
  const day = (v: unknown, w: string, y = true) => validDate(v) && (!y || inYear(v)) ? v : bad(w)
  try { digitsOf(x.currency) } catch { bad('unknown currency') }
  const cats: Cat[] = x.cats.map((c: any) => ({
    id: str(c.id, 'category id'), name: str(c.name, 'category name'), kind: c.kind === 'income' ? 'income' : 'expense', rollover: !!c.rollover,
    limits: Array.isArray(c.limits) && c.limits.length === 12 ? c.limits.map((n: unknown) => int(n, 'budget limit')) : bad('budget limits'),
  }))
  const ids = new Set(cats.map(c => c.id))
  if (!FIXED_CATS.every(i => ids.has(i))) bad('built-in categories are missing')
  const cat = (v: unknown) => ids.has(v as string) ? v as string : bad('a record has an unknown category')
  return {
    v: 1, currency: x.currency, opening: int(x.opening, 'opening balance', -Number.MAX_SAFE_INTEGER), start: day(x.start, 'start date'), cats,
    tx: x.tx.map((t: any) => ({ id: str(t.id, 'transaction id'), date: day(t.date, 'transaction date'), amount: int(t.amount, 'transaction amount', 1), cat: cat(t.cat), note: str(t.note, 'transaction note'), ...(t.rec ? { rec: str(t.rec, 'link') } : {}), ...(t.group ? { group: str(t.group, 'link') } : {}) })),
    recs: x.recs.map((r: any) => ({ id: str(r.id, 'recurring id'), name: str(r.name, 'recurring name'), amount: int(r.amount, 'recurring amount', 1), cat: cat(r.cat), freq: r.freq in { ...DAYSTEP, ...MONTHSTEP } ? r.freq : bad('recurring schedule'), start: day(r.start, 'recurring date', false), ...(r.end ? { end: day(r.end, 'recurring end', false) } : {}), through: day(r.through, 'recurring date', false) })),
    goals: x.goals.map((g: any) => ({ id: str(g.id, 'goal id'), name: str(g.name, 'goal name'), target: int(g.target, 'goal target', 1), initial: int(g.initial, 'goal amount'), start: day(g.start, 'goal date', false), due: day(g.due, 'goal date', false), saves: Array.isArray(g.saves) ? g.saves.map((v: any) => ({ id: str(v.id, 'saving id'), date: day(v.date, 'saving date'), amount: int(v.amount, 'saving amount', 1) })) : bad('goal savings') })),
  }
}
