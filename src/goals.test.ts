import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyState, everyday, goalIn, goalNote, goalPlan, goalsOf, idx, monthOf, project, readPlan, safeToSpend, totals, validate, type Goal, type State } from './engine.ts'
import { goalsIn } from './figures.ts'
import { apply, changes, fromRecords, toRecords } from './sync.ts'

const eq: typeof assert.deepEqual = assert.deepEqual, show = (n: number) => `£${n / 100}`
const JAN = 2027 * 12, P = (a: number, b: number, pounds: number) => ({ from: `2027-${String(a).padStart(2, '0')}`, to: `2027-${String(b).padStart(2, '0')}`, amount: pounds * 100 })
const goal = (name: string, target: number, due: string, plan?: Goal['plan'], o: Partial<Goal> = {}): Goal => ({ id: name, name, target: target * 100, initial: 0, start: '2026-12-31', due, saves: [], ...(plan ? { plan } : {}), ...o })
const save = (date: string, pounds: number) => ({ id: date, date, amount: pounds * 100 })
const FUND = [P(1, 7, 250), P(8, 9, 300), P(10, 10, 50)]
const five = () => [
  goal('Rainy day', 3000, '2027-10-31', FUND, { saves: [save('2026-12-31', 600)] }),
  goal('Holiday', 600, '2027-03-31', [P(1, 3, 200)]), goal('Bike', 1450, '2027-07-30', [P(1, 3, 150), P(4, 7, 250)]),
  goal('Laptop', 1000, '2027-09-30', [P(4, 7, 100), P(8, 9, 300)]), goal('Course', 1750, '2027-12-31', [P(10, 10, 550), P(11, 12, 600)]),
]
const day = (m: number, d = 10) => `2027-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const at = (goals: Goal[]) => ({ ...emptyState('GBP', '2026-12-01'), goals })

test('plan: every month of 2027 comes to £600 and every goal reaches its target exactly', () => {
  for (const start of ['2026-12-31', '2027-01-01']) eq(Array.from({ length: 12 }, (_, i) => goalsIn(at(five()), JAN + i, start)), Array(12).fill(60000))
  for (const g of five()) assert.equal(goalPlan(g, '2027-01-01').gap, 0, g.name)
  // Saving to plan, month after month, keeps the same total and finishes every goal.
  let goals = five()
  for (let m = 1; m <= 12; m++) {
    assert.equal(goalsIn(at(goals), JAN + m - 1, day(m)), 60000); assert.equal(safeToSpend(at(goals), day(m)).saving, 60000)
    goals = goals.map(g => { const n = goalPlan(g, day(m)).now; return n ? { ...g, saves: [...g.saves, save(day(m), n / 100)] } : g })
    assert.equal(safeToSpend(at(goals), day(m)).saving, 60000)
  }
  for (const g of goals) eq([goalPlan(g, '2027-12-31').saved, goalNote(goalPlan(g, '2027-12-31'), show)], [g.target, 'Complete'])
  assert.equal(goalsIn(at(five()), JAN - 1, '2026-12-31'), 0)
  assert.equal(project(at(five()), '2026-12-31', 2027).yearEnd, -(600 + 600 * 12) * 100)
})
test('plan: start and end months, and the gap between periods', () => {
  const g = goal('g', 900, '2027-12-31', [P(4, 5, 300), P(9, 9, 300)]), n = (d: string) => { const q = goalPlan(g, d); return [q.monthly, goalNote(q, show)] }
  eq(n('2027-03-31'), [0, 'Starts April 2027']); eq(n('2027-04-01'), [30000, '£300 this month']); eq(n('2027-05-31'), [30000, '£300 this month'])
  eq(n('2027-06-01'), [0, 'Starts again September 2027']); eq(n('2027-09-30'), [30000, '£300 this month']); eq(n('2027-10-01'), [0, 'Plan finished'])
})
test('no plan: what is left is spread evenly, as before', () => {
  const s = at(five().map(({ plan: _, ...g }) => g))
  assert.equal(goalsIn(s, JAN - 1, '2026-12-31'), 83860)
  const q = goalPlan(goal('g', 1200, '2027-12-31', undefined, { start: '2027-01-01', saves: [save('2027-01-05', 40)] }), '2027-01-10')
  eq([q.monthly, q.now, q.gap, q.ahead(JAN + 1), q.ahead(JAN + 12)], [10000, 6000, undefined, 10000, 0])
  assert.equal(goalNote(goalPlan(goal('g', 5, '2027-01-05'), '2027-02-01'), show), 'Date passed')
})
test('plan: money saved this month is not held back twice', () => {
  const g = (...n: number[]) => goal('g', 900, '2027-03-31', [P(1, 3, 300)], { saves: n.map((x, i) => save(day(1, i + 1), x)) })
  const f = (x: Goal) => { const q = goalPlan(x, day(1)); return [q.monthly, q.now, goalNote(q, show), safeToSpend(at([x]), day(1)).saving] }
  eq(f(g(100)), [30000, 20000, '£200 of £300 left this month', 30000]); eq(f(g(100, 200)), [30000, 0, 'Done for this month', 30000])
  // Saving more than planned is taken off the end, never asking for more than is needed.
  const more = goalPlan(g(500), day(1)); eq([more.ahead(JAN + 1), more.ahead(JAN + 2), more.gap], [30000, 10000, 20000])
  const nearly = goal('g', 900, '2027-03-31', [P(1, 3, 300)], { initial: 85000 }); eq([goalPlan(nearly, day(1)).monthly, goalPlan(nearly, day(1)).ahead(JAN + 1)], [5000, 0])
})
test('plan: a goal that is complete asks for nothing', () => {
  const g = goal('g', 900, '2027-12-31', [P(1, 12, 300)], { initial: 90000 }), q = goalPlan(g, day(2))
  eq([q.monthly, q.now, q.shortBy, goalNote(q, show)], [0, 0, 0, 'Complete']); assert.equal(goalIn(g, q, JAN + 5, JAN + 1), 0)
})
test('plan: short, over, and missed months are shown without changing the plan', () => {
  const g = (o: Partial<Goal>) => goal('g', 900, '2027-03-31', [P(1, 3, 300)], o), q = (x: Goal, d: string) => { const p = goalPlan(x, d); return [p.monthly, p.shortBy, p.gap] }
  eq(q(g({ target: 100000 }), day(1)), [30000, 0, -10000]); eq(q(g({ target: 80000 }), day(1)), [30000, 0, 10000]); eq(q(g({ due: '2027-02-28' }), day(1)), [30000, 0, -30000])
  eq(q(g({}), day(2)), [30000, 30000, -30000]); eq(q(g({ saves: [save(day(1), 100)] }), day(2)), [30000, 20000, -20000])
  eq(q(g({ saves: [save(day(1), 100), save(day(2), 500)] }), day(2)), [30000, 0, 0]); eq(q(g({ saves: [save(day(1), 600)] }), day(2)), [30000, 0, 30000])
  // Money from before the plan began doesn't hide a missed month.
  assert.equal(goalPlan(five()[0], day(2)).shortBy, 25000)
  eq([goalPlan(g({}), day(4)).status, goalPlan(g({}), day(4)).gap], ['missed', -90000])
})
test('plan: bad ones are refused, and good ones survive a backup and a sync', () => {
  for (const x of [null, {}, [null], [{}], [P(3, 1, 5)], [P(1, 3, 5), P(3, 4, 5)], [P(1, 1, 0)], [{ ...P(1, 1, 5), amount: 1.5 }], [{ ...P(1, 1, 5), from: '2027-13' }], Array(25).fill(P(1, 1, 5))]) assert.throws(() => readPlan(x), JSON.stringify(x))
  eq(readPlan([P(4, 7, 300), P(1, 3, 100)]), [P(1, 3, 100), P(4, 7, 300)])
  const s = at(five()); eq(validate(JSON.parse(JSON.stringify(s))), s); eq(fromRecords(toRecords(s)), s); assert.throws(() => validate(at([goal('g', 5, '2027-01-31', [P(2, 1, 5)])])), /goal plan/)
  const l = apply({ state: null, base: {}, cursor: 0, user: 'u' }, [...toRecords(s).values()].map((r, i) => ({ ...r, deleted: false, rev: i + 1 }))); eq(changes(l), []); eq(l.state!.goals.map(g => g.plan), five().map(g => g.plan))
  assert.equal(monthOf('2027-01-31'), JAN)
})

const NYE = '2026-12-31', NEW = '2027-01-01', inHand = (s: State, d: string, today = NYE) => { const p = project(s, today, +d.slice(0, 4)); return p.balance[idx(d) - p.first] }
const fund = (s: State) => goalPlan(goalsOf(s)[0], s.start > NYE ? s.start : NYE)

test('starting amount: money saved before tracking counts towards the goal and comes out of nothing', () => {
  // The case that was reported: £600 put in on 31 December, with no income and no opening balance.
  const was: State = { ...emptyState('GBP', NYE), goals: five() }, [g] = was.goals
  assert.equal(inHand(was, NYE), -60000); assert.equal(safeToSpend(was, NYE).left, -60000)
  // Made a starting amount, as the form does.
  const now: State = { ...was, goals: [{ ...g, initial: g.initial + g.saves[0].amount, saves: [] }, ...was.goals.slice(1)] }
  assert.equal(inHand(now, NYE), 0); assert.equal(safeToSpend(now, NYE).left, 0); assert.equal(goalsIn(now, monthOf(NYE), NYE), 0)
  assert.equal(goalPlan(now.goals[0], NYE).saved, 60000); eq(now.goals[0].plan, FUND)
  for (let m = JAN; m < JAN + 12; m++) assert.equal(goalsIn(now, m, NYE), 60000)
  eq(goalPlan(now.goals[0], NYE).gap, 0)
})
test('start date: money in hand begins at the opening balance, and nothing earlier changes a figure', () => {
  const tx = (date: string, amount: number, cat: string, o = {}) => ({ id: date + cat, date, amount, cat, note: cat, ...o })
  const clean: State = { ...emptyState('GBP', NEW), opening: 250000, goals: five().map(g => ({ ...g, saves: [] })) }; clean.goals[0].initial = 60000
  const s: State = { ...clean, goals: five(), tx: [tx(NYE, 300000, 'salary', { next: true }), tx('2026-12-20', 5000, 'groceries')] }
  // The same goals and figures whether the £600 was marked or only dated before the start.
  for (const today of [NYE, NEW, '2027-01-15', '2027-06-10']) {
    eq(safeToSpend(s, today), safeToSpend(clean, today)); eq(project(s, today, 2027), project(clean, today, 2027))
    for (let m = JAN; m < JAN + 12; m++) assert.equal(goalsIn(s, m, today), goalsIn(clean, m, today))
  }
  assert.equal(safeToSpend(s, NEW).income, 0); assert.equal(inHand(s, NEW, NEW) <= 250000, true); assert.equal(project(s, NEW, 2027).before, 250000)
  const q = fund(s); eq([q.saved, q.left, q.gap, q.shortBy], [60000, 240000, 0, 0])
  // Records are kept: December still shows what was spent in it.
  assert.equal(totals(s)('groceries', JAN - 1), 5000); assert.equal(s.goals[0].saves.length, 1)
  eq(fromRecords(toRecords(s)), s)
})
test('start date: part way through a month, earlier entries and savings are left out of it', () => {
  const tx = (date: string, amount: number) => ({ id: date, date, amount, cat: 'groceries', note: '' }), mid = '2027-01-15'
  const cats = emptyState('GBP', mid).cats.map(c => c.id === 'groceries' ? { ...c, rollover: true, limits: Array(12).fill(10000) } : c)
  const s: State = { ...emptyState('GBP', mid), opening: 50000, cats, tx: [tx('2027-01-05', 7000), tx('2027-01-15', 1000)], goals: [goal('A', 1000, '2027-12-31', [P(1, 1, 300)], { saves: [save('2027-01-05', 200)] })] }
  assert.equal(totals(s)('groceries', JAN), 1000); assert.equal(everyday(s, JAN, 31).upTo[30], 1000); assert.equal(safeToSpend(s, mid).spent, 1000)
  assert.equal(inHand(s, mid, '2027-01-16'), 49000); assert.equal(fund({ ...s }).saved, 20000); assert.equal(goalsIn(s, JAN, mid), 30000)
  // A goal that was already over before tracking still gives plain numbers.
  for (const g of goalsOf({ ...s, goals: [goal('Old', 10, '2026-12-31', undefined, { start: '2026-11-01' })] })) for (const v of Object.values(goalPlan(g, mid))) if (typeof v === 'number') assert.ok(Number.isFinite(v))
})
