import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as e from './engine.ts'
import { autopost, defaultCats, emptyState, guessCat, lastWorkday, leftToSpend, setRec, totals, validate } from './engine.ts'
import { BRANDS, brandOf, complete } from './brands.ts'

const base = (over: Partial<e.State> = {}): e.State => ({ ...e.emptyState('GBP', '2027-01-01'), ...over })
const rec = (o: Partial<e.Rec>): e.Rec => ({ id: 'r', name: 'Rent', amount: 100000, cat: 'housing', freq: 'monthly', start: '2027-01-31', through: '2026-12-31', ...o })
const tx = (o: Partial<e.Tx>): e.Tx => ({ id: e.uid(), date: '2027-01-10', amount: 1000, cat: 'other', note: '', ...o })
const eq: typeof assert.deepEqual = assert.deepEqual

const JAN = 2027 * 12

test('occurrences: month ends, leap years, quarterly, weekly across New Year, end date', () => {
  const on = (o: Partial<e.Rec>, until: string) => e.occurrences(rec(o), until)
  eq(on({}, '2027-04-30'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'])
  eq(on({}, '2027-04-29').length, 3)
  eq(on({}, '2028-02-29').at(-1), '2028-02-29')
  eq(on({ freq: 'quarterly', start: '2026-11-05' }, '2027-12-31'), ['2026-11-05', '2027-02-05', '2027-05-05', '2027-08-05', '2027-11-05'])
  eq(on({ freq: 'yearly', start: '2024-02-29' }, '2028-12-31'), ['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29'])
  eq(on({ freq: 'weekly', start: '2026-12-30' }, '2027-01-13'), ['2026-12-30', '2027-01-06', '2027-01-13'])
  eq(on({ end: '2027-02-28' }, '2027-12-31').length, 2)
  eq(on({ start: '2028-01-01' }, '2027-12-31'), [])
})
test('limits: a yearly pattern, changed for one month or from a month on, never rewriting earlier months', () => {
  const c: e.Cat = { id: 'g', name: 'Gifts', kind: 'expense', rollover: false, limits: [...Array(11).fill(100), 900] }, at = (x: e.Cat, ...ms: number[]) => ms.map(m => e.limitFor(x, JAN + m))
  eq(at(c, 0, 11, 12, 23), [100, 900, 100, 900])
  const once = e.setLimit(c, JAN + 5, 300, false); eq(at(once, 4, 5, 6, 17), [100, 300, 100, 100])
  eq(e.setLimit(once, JAN + 5, 100, false), c)
  const on = e.setLimit(e.setLimit(once, JAN + 14, 50, false), JAN + 6, 200, true); eq(at(on, 5, 6, 11, 14, 30), [300, 200, 200, 200, 200])
  eq(at(e.setLimit(on, JAN + 12, 250, true), 5, 11, 12, 40), [300, 200, 250, 250])
  eq(at(e.setLimit(on, JAN + 3, 80, true), 2, 3, 6, 12), [100, 80, 80, 80])
  const flat = { ...c, limits: Array(12).fill(100) }; eq(e.setLimit(flat, JAN + 3, 100, true), flat)
})
test('years join up: bills and rollover carry over New Year', () => {
  const cats = e.defaultCats(); const gifts = cats.find(c => c.id === 'gifts')!; gifts.limits = Array(12).fill(1000); gifts.rollover = true
  const s = base({ start: '2027-11-10', cats, recs: [rec({ id: 'i', cat: 'salary', amount: 300000, start: '2027-01-28', through: '2027-11-09' }), rec({ start: '2027-01-31', through: '2027-11-09' })] })
  const n = e.autopost(s, '2028-01-02'); eq(n.tx.map(t => t.date), ['2027-11-28', '2027-12-28', '2027-11-30', '2027-12-31'])
  assert.equal(e.autopost(n, '2028-01-02'), n)
  assert.equal(e.carry(n, n.cats.find(c => c.id === 'gifts')!, JAN + 12), 2000)
  // The new year's salary is expected, and nothing is left over from December.
  eq(leftToSpend(n, JAN + 12, '2028-01-02'), { salary: 300000, savings: 0, spent: 0, left: 300000 })
})
test('autopost: posts once, respects deletes, does not double a moved monthly bill', () => {
  let s = base({ recs: [rec({ start: '2027-01-05' })] })
  assert.equal(e.autopost(s, '2026-12-30'), s)
  s = e.autopost(s, '2027-02-10'); assert.equal(s.tx.length, 2)
  assert.equal(e.autopost(s, '2027-02-10'), s)
  const deleted = e.autopost({ ...s, tx: s.tx.slice(1) }, '2027-02-11'); assert.equal(deleted.tx.length, 1)
  s = { ...s, recs: [{ ...s.recs[0], start: '2027-01-20' }] }
  assert.equal(e.autopost(s, '2027-02-25').tx.length, 2)
  assert.equal(e.autopost(s, '2027-03-20').tx.length, 3)
})
test('left to spend: salary, less planned savings, less what was spent', () => {
  const plan = [{ from: '2027-01', to: '2027-12', amount: 60000 }], goal = (saves: e.Goal['saves'] = []): e.Goal => ({ id: 'g', name: 'g', target: 720000, initial: 0, start: '2026-12-31', due: '2027-12-31', saves, plan })
  const pay = rec({ id: 'i', name: 'Salary', cat: 'salary', amount: 250000, last: true, start: '2026-12-01', through: '2026-12-31' })
  const s = base({ opening: 100000, recs: [pay], goals: [goal()] }), left = (x: e.State, d = '2027-01-01', m = JAN) => leftToSpend(autopost(x, d), m, d).left
  // The whole month's salary counts from the 1st, and the day before tracking starts.
  assert.equal(left(s), 190000); assert.equal(left(s, '2026-12-31'), 190000)
  const spent = { ...s, tx: [tx({ amount: 5000, cat: 'groceries', date: '2027-01-01' })] }
  assert.equal(left(spent), 185000); eq(leftToSpend(spent, JAN, '2027-01-01'), { salary: 250000, savings: 60000, spent: 5000, left: 185000 })
  // Marking the savings as saved, all, part or more, never takes them off again.
  for (const n of [1, 40000, 60000, 90000]) assert.equal(left({ ...spent, goals: [goal([{ id: 'v', date: '2027-01-02', amount: n }])] }, '2027-01-03'), 185000)
  // Nor does payday, when the salary records itself, or changing that entry to the real amount.
  const paid = autopost(spent, '2027-01-31'); assert.equal(paid.tx.length, 2); assert.equal(left(paid, '2027-01-31'), 185000)
  assert.equal(left({ ...paid, tx: paid.tx.map(t => t.rec ? { ...t, amount: 251000 } : t) }, '2027-01-31'), 186000)
  // Typed by hand instead, before or after payday, it replaces the expected one.
  const typed = tx({ amount: 251000, cat: 'salary', date: '2027-01-28' })
  for (const d of ['2027-01-28', '2027-01-31']) assert.equal(left({ ...spent, tx: [...spent.tx, typed] }, d), 186000)
  assert.equal(left({ ...paid, tx: [...paid.tx, typed] }, '2027-01-31'), 186000)
  // February starts fresh, whatever happened in January, and an opening balance or other income is no part of it.
  const feb = { ...paid, tx: [...paid.tx, tx({ amount: 999999, cat: 'fun' }), tx({ amount: 700, cat: 'otherinc', date: '2027-02-01' })] }
  assert.equal(left(feb, '2027-02-01', JAN + 1), 190000); assert.ok(left(feb, '2027-01-31') < 0); assert.equal(left({ ...s, opening: 0 }), 190000)
  // A finished month still shows its own plan, whether or not it was saved.
  assert.equal(left(paid, '2027-02-10'), 185000); assert.equal(left({ ...paid, goals: [goal([{ id: 'v', date: '2027-01-02', amount: 60000 }])] }, '2027-02-10'), 185000)
  assert.equal(leftToSpend(s, JAN - 1, '2027-01-01').left, 0)
})
test('left to spend: weekly pay, and savings spread evenly', () => {
  const s = base({ recs: [rec({ id: 'i', cat: 'salary', amount: 50000, freq: 'weekly', start: '2027-01-01' })], goals: [{ id: 'g', name: 'g', target: 120000, initial: 0, start: '2027-01-01', due: '2027-12-31', saves: [] }] })
  eq(leftToSpend(s, JAN, '2027-01-01'), { salary: 250000, savings: 10000, spent: 0, left: 240000 })
  const typed = { ...autopost(s, '2027-01-10'), goals: [{ ...s.goals[0], saves: [{ id: 'v', date: '2027-01-05', amount: 10000 }] }] }
  eq(leftToSpend(typed, JAN, '2027-01-10').left, 240000); assert.equal(leftToSpend({ ...typed, tx: [...typed.tx, tx({ cat: 'salary', amount: 51000 })] }, JAN, '2027-01-10').salary, 251000)
})
test('goal pace', () => {
  const g: e.Goal = { id: 'g', name: 'g', target: 120000, initial: 0, start: '2027-01-01', due: '2027-12-31', saves: [{ id: 'a', date: '2027-01-05', amount: 10000 }] }
  assert.equal(e.goalPlan(g, '2027-02-03').status, 'on track')
  assert.equal(e.goalPlan(g, '2027-02-03').monthly, 10000)
  assert.equal(e.goalPlan(g, '2027-04-03').status, 'behind')
  assert.equal(e.goalPlan({ ...g, due: '2027-03-01' }, '2027-04-03').status, 'missed')
  assert.equal(e.goalPlan({ ...g, target: 5000 }, '2027-04-03').status, 'done')
})
test('rollover carries both ways', () => {
  const s = base({ tx: [tx({ amount: 300, cat: 'gifts' }), tx({ amount: 1500, cat: 'gifts', date: '2027-02-02' })] })
  const c = { ...s.cats.find(c => c.id === 'gifts')!, rollover: true, limits: Array(12).fill(1000) }
  eq([e.carry(s, c, JAN), e.carry(s, c, JAN + 1), e.carry(s, c, JAN + 2)], [0, 700, 200])
})
test('amounts', () => {
  const t: [string, number | null][] = [['12.5', 1250], ['1,234.50', 123450], ['1.234,50', 123450], ['12,50', 1250], ['1,200', 120000], ['(9.99)', -999], ['-£5', -500], ['£1,000,000', 100000000], ['x', null]]
  for (const [a, b] of t) assert.equal(e.parseAmount(a), b, a)
  assert.equal(e.parseAmount('1,200', 0), 1200)
})
test('an entry that repeats is recorded once, then follows by itself', () => {
  const s = e.addRepeating(base({ tx: [tx({ id: 'a', note: 'old' })] }), tx({ id: 'a', date: '2027-01-20', note: 'Gym', cat: 'health' }), 'monthly', '2027-03-05')
  eq(s.tx.map(t => t.date), ['2027-01-20', '2027-02-20']); assert.equal(s.recs[0].through, '2027-03-05')
  eq(e.autopost(s, '2027-03-20').tx.length, 3)
  const later = e.addRepeating(base(), tx({ date: '2027-04-01' }), 'weekly', '2027-03-05'); assert.equal(later.tx.length, 0)
  eq(e.autopost(later, '2027-04-08').tx.map(t => t.date), ['2027-04-01', '2027-04-08'])
  const early = e.addRepeating(base(), tx({ date: '2026-12-20' }), 'monthly', '2027-01-21'); eq(early.tx.map(t => t.date), ['2026-12-20', '2027-01-20'])
})
test('everyday spending leaves out rent and utilities', () => {
  const cats = e.defaultCats(); for (const c of cats) if (c.kind === 'expense') c.limits = Array(12).fill(100)
  const s = base({ cats, tx: [tx({ cat: 'housing', date: '2027-01-02' }), tx({ amount: 5, date: '2027-01-02' }), tx({ amount: 7, date: '2027-01-04' }), tx({ amount: 9, date: '2026-12-31' })] })
  eq(e.everyday(s, JAN, 4), { upTo: [0, 5, 5, 12], budget: 1000 })
})
test('csv: quoting, mapping, duplicates matched one to one', () => {
  const rows = e.parseCsv('\ufeffDate,Description,Amount\r\n17/03/2027,"Cafe, ""Nero""",-3.50\r\n17/03/2027,Cafe,-3.50\r\n01/03/2027,Rent,-1000.00\r\n31/12/2026,Last year,-1\r\n31/12/1999,Old,-1\r\nx,y,z\r\n')
  eq(rows[1], ['17/03/2027', 'Cafe, "Nero"', '-3.50'])
  const s = base({ tx: [tx({ date: '2027-03-17', amount: 350 }), tx({ date: '2027-02-28', amount: 100000, cat: 'housing', rec: 'r' })] })
  const r = e.importRows(rows, e.guessMapping(rows, 'GBP'), s)
  eq(r.ok.map(x => x.dup), [true, false, true, false]); eq([r.outside, r.unreadable], [1, 1])
  const dc = e.parseCsv('Date;Details;Paid out;Paid in\n03/17/2027;Pay;;1.500,00')
  const m = e.guessMapping(dc, 'EUR'); assert.equal(m.order, 'mdy')
  eq([e.importRows(dc, m, base()).ok[0].amount, e.importRows(dc, m, base()).ok[0].kind], [150000, 'income'])
})
test('export neutralises formulas; backup round-trips and rejects junk', () => {
  const s = base({ tx: [tx({ note: '=HYPERLINK("x")' })] })
  assert.match(e.toCsv(s), /"'=HYPERLINK/); assert.match(e.toCsv(s), /-10\.00$/)
  eq(e.validate(JSON.parse(JSON.stringify(s))), s)
  const dated = { ...s, cats: s.cats.map(c => c.id === 'gifts' ? e.setLimit(e.setLimit(c, JAN + 14, 700, true), JAN + 2, 5, false) : c) }
  eq(e.validate(JSON.parse(JSON.stringify(dated))), dated)
  for (const from of [{ '2027-13': 1 }, { '2027-01': 1.5 }, [1], null]) assert.throws(() => e.validate({ ...s, cats: s.cats.map(c => ({ ...c, from })) }), /limit/)
  assert.throws(() => e.validate({ v: 1 }), /not a Headroom/)
  assert.throws(() => e.validate({ ...s, tx: [tx({ amount: 1.5 })] }), /amount/)
  assert.throws(() => e.validate({ ...s, tx: [tx({ cat: 'zz' })] }), /category/)
})

test('the last working day steps back past weekends and bank holidays', () => {
  const on = (y: number, m: number) => lastWorkday(y * 12 + m - 1)
  assert.deepEqual([on(2026, 12), on(2027, 1), on(2027, 2), on(2027, 5), on(2027, 10)], ['2026-12-31', '2027-01-29', '2027-02-26', '2027-05-28', '2027-10-29'])
  assert.equal(on(2026, 8), '2026-08-28') // Monday the 31st is the summer bank holiday
  assert.equal(on(2024, 3), '2024-03-28') // Good Friday was the 29th
  assert.equal(on(2018, 3), '2018-03-29') // Good Friday was the 30th
})

test('pay on the last working day counts in the month it is paid, and older entries are read the same way', () => {
  const s = emptyState('GBP', '2026-12-30')
  s.recs.push({ id: 'pay', name: 'Salary', amount: 310000, cat: 'salary', freq: 'monthly', last: true, start: '2026-12-01', through: '2026-12-29' })
  const jan = autopost(s, '2027-01-31'); assert.deepEqual(jan.tx.map(t => t.date), ['2026-12-31', '2027-01-29'])
  for (const m of [JAN - 1, JAN, JAN + 1]) assert.equal(leftToSpend(jan, m, '2027-01-31').salary, 310000)
  // Entries saved when pay counted in the month after keep that mark, which no longer does anything.
  const old = { ...jan, tx: jan.tx.map(t => ({ ...t, next: true as const })) }
  for (const m of [JAN - 1, JAN, JAN + 1]) assert.equal(leftToSpend(old, m, '2027-01-31').salary, 310000)
  assert.deepEqual(validate(JSON.parse(JSON.stringify(old))), old); assert.equal(autopost(old, '2027-01-31'), old)
})

test('shops are recognised from typed and bank wording', () => {
  const is = (note: string) => brandOf(note)?.name
  assert.deepEqual(['tfl', 'TFL TRAVEL CH', 'TESCO STORES 3214 LONDON', 'UBER *EATS HELP.UBER.COM', 'Uber trip', "Sainsbury's", 'AMZNMktplace*2K4', 'BOOTS 1234', 'M&S Simply Food'].map(is),
    ['TfL', 'TfL', 'Tesco', 'Uber Eats', 'Uber', 'Sainsbury’s', 'Amazon', 'Boots', 'M&S'])
  assert.deepEqual(['hiking boots', 'three coffees', 'next week’s shop', 'Supermarket', '', 'gifts for Sky'].map(is), Array(6).fill(undefined))
  assert.equal(guessCat(emptyState('GBP', '2027-01-01'), 'Deliveroo'), 'eating')
  assert.equal(guessCat(emptyState('GBP', '2027-01-01'), 'TFL TRAVEL CH'), 'transport')
  assert.equal(new Set(BRANDS.map(b => b.name)).size, BRANDS.length)
  assert.ok(BRANDS.every(b => defaultCats().some(c => c.id === b.cat)))
})

test('a name is finished from what was used before, then from known shops', () => {
  assert.deepEqual(['sains', 'SAI', 'te', "sainsbury'", 'tesco', 's', '', 'zzz', 'lunch with'].map(t => complete(t, [])), ['Sainsbury’s', 'Sainsbury’s', 'Tesco', 'Sainsbury’s', '', '', '', '', ''])
  const used = ['Texas grill', 'Lunch with Sam', 'TESCO STORES 3214 LONDON']
  assert.deepEqual(['te', 'tes', 'lun', 'tesco'].map(t => complete(t, used)), ['Texas grill', 'Tesco', 'Lunch with Sam', ''])
})

test('moving pay to the last working day, or deleting it, leaves recorded entries alone', () => {
  const s = emptyState('GBP', '2027-05-01'), pay = { id: 'pay', name: 'Salary', amount: 100, cat: 'salary', freq: 'monthly' as const, start: '2027-05-01', through: '2027-04-30' }
  s.recs.push(pay)
  const moved = autopost(setRec(autopost(s, '2027-06-17'), { ...pay, last: true }), '2027-07-31')
  assert.deepEqual(moved.tx.map(t => t.date), ['2027-05-01', '2027-06-01', '2027-07-30'])
  const months = (x: typeof s) => [4, 5, 6].map(m => totals(x)('salary', 2027 * 12 + m))
  assert.deepEqual(months(moved), [100, 100, 100]); assert.deepEqual(months({ ...moved, recs: [] }), [100, 100, 100])
})
