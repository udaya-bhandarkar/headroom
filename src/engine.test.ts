import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as e from './engine.ts'

const base = (over: Partial<e.State> = {}): e.State => ({ ...e.emptyState('GBP', '2027-01-01'), ...over })
const rec = (o: Partial<e.Rec>): e.Rec => ({ id: 'r', name: 'Rent', amount: 100000, cat: 'housing', freq: 'monthly', start: '2027-01-31', through: '2026-12-31', ...o })
const tx = (o: Partial<e.Tx>): e.Tx => ({ id: e.uid(), date: '2027-01-10', amount: 1000, cat: 'other', note: '', ...o })
const eq: typeof assert.deepEqual = assert.deepEqual

test('occurrences: month ends, quarterly, weekly from before 2027, end date', () => {
  eq(e.occurrences(rec({})).slice(0, 4), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'])
  eq(e.occurrences(rec({ freq: 'quarterly', start: '2026-11-05' })), ['2027-02-05', '2027-05-05', '2027-08-05', '2027-11-05'])
  eq(e.occurrences(rec({ freq: 'yearly', start: '2024-02-29' })), ['2027-02-28'])
  eq(e.occurrences(rec({ freq: 'weekly', start: '2026-12-30' }))[0], '2027-01-06')
  eq(e.occurrences(rec({ freq: 'weekly', start: '2027-01-01' })).length, 53)
  eq(e.occurrences(rec({ end: '2027-02-28' })).length, 2)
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
test('safe to spend: income - spent - bills - savings over the days left', () => {
  const s = base({
    recs: [rec({ id: 'i', cat: 'salary', amount: 300000, start: '2027-01-28' }), rec({ amount: 100000, start: '2027-01-25' })],
    tx: [tx({ amount: 20000 }), tx({ date: '2027-01-22', amount: 1000 })],
    goals: [{ id: 'g', name: 'g', target: 120000, initial: 0, start: '2027-01-01', due: '2027-12-31', saves: [] }],
  })
  const r = e.safeToSpend(s, '2027-01-22')
  eq([r.income, r.spent, r.bills, r.saving, r.left, r.daysLeft], [300000, 21000, 100000, 10000, 169000, 10])
  eq([r.perDay, r.today], [17000, 16000])
})
test('projection: year end reconciles by hand, before and during the year', () => {
  const cats = e.defaultCats(); cats.find(c => c.id === 'groceries')!.limits = Array(12).fill(20000); cats.find(c => c.id === 'housing')!.limits = Array(12).fill(100000)
  const s = base({ opening: 50000, cats, recs: [rec({ id: 'i', cat: 'salary', amount: 300000, start: '2027-01-28' }), rec({})],
    goals: [{ id: 'g', name: 'g', target: 120000, initial: 0, start: '2027-01-01', due: '2027-12-31', saves: [] }] })
  const want = 50000 + 12 * (300000 - 100000 - 20000) - 120000
  const p = e.project(s, '2026-12-30')
  assert.equal(p.yearEnd, want); assert.equal(p.now, -1); assert.equal(p.inGoals, 120000)
  assert.equal(p.months[5].forecast, 120000)
  assert.equal(e.project(s, '2027-01-01').yearEnd, want)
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
  eq([e.carry(s, c, 0), e.carry(s, c, 1), e.carry(s, c, 2)], [0, 700, 200])
})
test('amounts', () => {
  const t: [string, number | null][] = [['12.5', 1250], ['1,234.50', 123450], ['1.234,50', 123450], ['12,50', 1250], ['1,200', 120000], ['(9.99)', -999], ['-£5', -500], ['£1,000,000', 100000000], ['x', null]]
  for (const [a, b] of t) assert.equal(e.parseAmount(a), b, a)
  assert.equal(e.parseAmount('1,200', 0), 1200)
})
test('quick add', () => {
  const s = base(), q = (t: string, st = s) => { const r = e.parseQuick(t, st, '2027-03-17'); return [r.amount, r.date, r.cat, r.note, r.dateError] }
  eq(q('12.50 lunch yesterday'), [1250, '2027-03-16', 'eating', 'lunch', false])
  eq(q('lunch 12 on monday'), [1200, '2027-03-15', 'eating', 'lunch', false])
  eq(q('12 mar 45 shoes'), [4500, '2027-03-12', 'shopping', 'shoes', false])
  eq(q('20 market stall'), [2000, '2027-03-17', 'other', 'market stall', false])
  eq(q('4.20 mar 3 bus'), [420, '2027-03-03', 'transport', 'bus', false])
  eq(q('+500 bonus'), [50000, '2027-03-17', 'otherinc', 'bonus', false])
  eq(q('1,200 rent 1/3'), [120000, '2027-03-01', 'housing', 'rent', false])
  eq(q('1,200 rent 3/1', { ...s, currency: 'USD' }), [120000, '2027-03-01', 'housing', 'rent', false])
  eq(q('9 pen #shop'), [900, '2027-03-17', 'shopping', 'pen', false])
  eq(q('7up £2'), [200, '2027-03-17', 'other', '7up', false])
  assert.equal(q('5 tea 31 feb')[4], true); assert.equal(q('5 tea 2026-12-30')[4], true)
  assert.equal(q('lunch')[0], null)
})
test('csv: quoting, mapping, duplicates matched one to one', () => {
  const rows = e.parseCsv('\ufeffDate,Description,Amount\r\n17/03/2027,"Cafe, ""Nero""",-3.50\r\n17/03/2027,Cafe,-3.50\r\n01/03/2027,Rent,-1000.00\r\n31/12/2026,Old,-1\r\nx,y,z\r\n')
  eq(rows[1], ['17/03/2027', 'Cafe, "Nero"', '-3.50'])
  const s = base({ tx: [tx({ date: '2027-03-17', amount: 350 }), tx({ date: '2027-02-28', amount: 100000, cat: 'housing', rec: 'r' })] })
  const r = e.importRows(rows, e.guessMapping(rows, 'GBP'), s)
  eq(r.ok.map(x => x.dup), [true, false, true]); eq([r.outside, r.unreadable], [1, 1])
  const dc = e.parseCsv('Date;Details;Paid out;Paid in\n03/17/2027;Pay;;1.500,00')
  const m = e.guessMapping(dc, 'EUR'); assert.equal(m.order, 'mdy')
  eq([e.importRows(dc, m, base()).ok[0].amount, e.importRows(dc, m, base()).ok[0].kind], [150000, 'income'])
})
test('export neutralises formulas; backup round-trips and rejects junk', () => {
  const s = base({ tx: [tx({ note: '=HYPERLINK("x")' })] })
  assert.match(e.toCsv(s), /"'=HYPERLINK/); assert.match(e.toCsv(s), /-10\.00$/)
  eq(e.validate(JSON.parse(JSON.stringify(s))), s)
  assert.throws(() => e.validate({ v: 1 }), /not a Ledger/)
  assert.throws(() => e.validate({ ...s, tx: [tx({ amount: 1.5 })] }), /amount/)
  assert.throws(() => e.validate({ ...s, tx: [tx({ cat: 'zz' })] }), /category/)
})
