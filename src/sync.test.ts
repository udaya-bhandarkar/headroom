// Runs the real migration on an embedded Postgres, with two simulated devices.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { autopost, defaultCats, emptyState, limitFor, setLimit, validate, type State, type Tx } from './engine.ts'
import { adopt, changes, erase, eraseAll, forget, fromRecords, link, peek, rebase, signedOut, sync, toRecords, type Api, type Change, type Local, type Row, type Store } from './sync.ts'

const eq: typeof assert.deepEqual = assert.deepEqual
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b'
let db: PGlite
before(async () => {
  db = new PGlite()
  // The parts of Supabase the migration relies on, including its permissive default grants.
  await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth, public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated; alter default privileges in schema public grant all on functions to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
    create publication supabase_realtime;`)
  await db.exec(readFileSync(new URL('../supabase/migrations/20261230000000_ledger.sql', import.meta.url), 'utf8'))
})
const as = <T,>(uid: string | null, sql: string, args: unknown[] = []) => db.transaction(async t => {
  await t.exec(`set local role ${uid ? 'authenticated' : 'anon'}; set local request.uid = '${uid ?? ''}'`)
  return (await t.query<T>(sql, args)).rows
})
const denied = (p: Promise<unknown>, re = /permission denied|Not signed in/) => assert.rejects(p, re)
const fresh = async (u: string) => { await db.query('delete from auth.users where id = $1', [u]); await db.query('insert into auth.users values ($1)', [u]) }

type Device = { l: Local; online: boolean; during?: () => void; api: Api; store: Store; sync(): Promise<void>; edit(f: (s: State) => State): void; readonly s: State }
function device(uid: string, state: State | null = null) {
  const d: Device = {
    l: signedOut(state, uid), online: true,
    api: {
      pull: async (after: number, limit: number) => { if (!d.online) throw Error('offline'); return (await as<Row>(uid, 'select kind, id, data, deleted, rev from records where rev > $1 order by rev limit $2', [after, limit])).map(r => ({ ...r, rev: Number(r.rev) })) },
      push: async (c: Change[]) => { const r = await as<Row>(uid, 'select * from push($1::jsonb)', [JSON.stringify(c)]); d.during?.(); d.during = undefined; return r.map(x => ({ ...x, rev: Number(x.rev) })) },
    },
    store: { read: async () => d.l, update: async f => { d.l = JSON.parse(JSON.stringify(f(d.l))) } },
    sync: () => sync(d.api, d.store),
    edit: (f: (s: State) => State) => { d.l = { ...d.l, state: f(d.l.state!) } },
    get s() { return d.l.state! },
  }
  return d
}
const tx = (id: string, o: Partial<Tx> = {}): Tx => ({ id, date: '2027-03-01', amount: 500, cat: 'eating', note: 'Lunch', ...o })
const start = (o: Partial<State> = {}): State => ({ ...emptyState('GBP', '2027-01-01'), opening: 1000, ...o })
const add = (t: Tx) => (s: State): State => ({ ...s, tx: [...s.tx, t] })
async function pair(o: Partial<State> = {}) { await fresh(A); const a = device(A, start(o)), b = device(A); await a.sync(); await b.sync(); return [a, b] as const }

test('privacy: only the owner can read, and nobody writes to the table directly', async () => {
  await fresh(A); await fresh(B); const a = device(A, start({ tx: [tx('t1')] })), b = device(B); await a.sync(); await b.sync()
  assert.equal(b.l.state, null)
  assert.equal((await as(A, 'select * from records')).length, 16)
  eq(await as(B, 'select * from records'), [])
  for (const u of [B, A]) {
    await denied(as(u, `update records set deleted = true`)); await denied(as(u, `delete from records`))
    await denied(as(u, `insert into records values ('${A}', 'tx', 'x', '{}', true, 1)`))
  }
  await denied(as(null, 'select * from records')); await denied(as(null, `select * from push('[]')`)); await denied(as(null, 'select delete_account()'))
  // B reuses A's ids: B gets their own row and A's is untouched.
  await b.api.push([{ kind: 'tx', id: 't1', data: { date: '2027-01-01', amount: 1, cat: 'other', note: 'mine' }, deleted: false, base: 1 }])
  await a.sync(); assert.equal(a.s.tx[0].note, 'Lunch')
})
test('a full ledger reaches a second device unchanged', async () => {
  const s = start({ tx: [tx('t1'), tx('t2', { group: 'g' })], recs: [{ id: 'r', name: 'Rent', amount: 90000, cat: 'housing', freq: 'monthly', start: '2027-01-05', through: '2026-12-31' }],
    goals: [{ id: 'g', name: 'Trip', target: 5000, initial: 0, start: '2027-01-01', due: '2028-02-01', saves: [{ id: 's', date: '2027-02-01', amount: 100 }] }] })
  const [a, b] = await pair(s); eq(b.s, a.s); eq(fromRecords(toRecords(s)), s); eq(changes(a.l), []); eq(changes(b.l), [])
})
test('offline edits on both devices all survive', async () => {
  const [a, b] = await pair({ tx: [tx('t0')] })
  a.online = false; a.edit(add(tx('a1'))); await assert.rejects(a.sync()); assert.equal(changes(a.l).length, 1)
  b.edit(s => ({ ...add(tx('b1'))(s), tx: [...s.tx.filter(t => t.id !== 't0'), tx('b1')] })); await b.sync()
  a.online = true; await a.sync(); await b.sync()
  eq(a.s.tx.map(t => t.id).sort(), ['a1', 'b1']); eq(b.s.tx.map(t => t.id).sort(), ['a1', 'b1'])
})
test('same entry edited twice: the last to arrive wins on both', async () => {
  const [a, b] = await pair({ tx: [tx('t')] })
  a.edit(s => ({ ...s, tx: [tx('t', { amount: 1 })] })); b.edit(s => ({ ...s, tx: [tx('t', { amount: 2 })] }))
  await a.sync(); await b.sync(); await a.sync(); eq([a.s.tx[0].amount, b.s.tx[0].amount], [2, 2])
})
test('an edit made while saving is not lost', async () => {
  const [a, b] = await pair({ tx: [tx('t')] })
  a.edit(s => ({ ...s, tx: [tx('t', { amount: 1 })] })); a.during = () => a.edit(s => ({ ...s, tx: [tx('t', { amount: 9 })] }))
  await a.sync(); assert.equal(a.s.tx[0].amount, 9); await a.sync(); await b.sync(); assert.equal(b.s.tx[0].amount, 9)
})
test('two devices recording the same rent make one entry, and a deleted one stays deleted', async () => {
  const rent = { id: 'r', name: 'Rent', amount: 90000, cat: 'housing', freq: 'monthly' as const, start: '2027-01-05', through: '2026-12-31' }
  const [a, b] = await pair({ recs: [rent] })
  a.edit(s => autopost(s, '2027-01-06')); b.edit(s => autopost(s, '2027-01-07'))
  await a.sync(); await b.sync(); await a.sync(); assert.equal(a.s.tx.length, 1); eq(a.s, b.s); assert.equal(a.s.recs[0].through, '2027-01-07')
  // A deletes February's before B, offline since January, records it.
  a.edit(s => autopost(s, '2027-02-06')); await a.sync(); a.edit(s => ({ ...s, tx: s.tx.slice(0, 1) })); await a.sync()
  b.edit(s => autopost(s, '2027-02-06')); assert.equal(b.s.tx.length, 2); await b.sync(); await a.sync()
  eq([a.s.tx.length, b.s.tx.length], [1, 1]); assert.equal(autopost(b.s, '2027-02-07').tx.length, 1)
})
test('undoing a synced delete brings the entry back everywhere', async () => {
  const [a, b] = await pair({ tx: [tx('t')] }); const old = a.s
  a.edit(s => ({ ...s, tx: [] })); await a.sync(); await b.sync(); assert.equal(b.s.tx.length, 0)
  a.edit(() => old); await a.sync(); await b.sync(); assert.equal(b.s.tx.length, 1)
})
test('category deleted on one device while used on another falls back to Everything else', async () => {
  const [a, b] = await pair()
  a.edit(s => ({ ...s, cats: s.cats.filter(c => c.id !== 'eating') })); b.edit(add(tx('t')))
  await a.sync(); await b.sync(); await a.sync(); await b.sync()
  eq([a.s.tx[0].cat, b.s.tx[0].cat], ['other', 'other']); await a.sync(); eq([changes(a.l), changes(b.l)], [[], []])
})
test('income category deleted on one device while used on another stays income', async () => {
  const bonus = { id: 'bonus', name: 'Bonus', kind: 'income' as const, rollover: false, limits: Array(12).fill(0) }, drop = (s: State) => ({ ...s, cats: s.cats.filter(c => c.id !== 'bonus') })
  const [a, b] = await pair({ cats: [...defaultCats(), bonus] })
  a.edit(drop); b.edit(add(tx('t', { cat: 'bonus' })))
  await a.sync(); await b.sync(); await a.sync(); await b.sync()
  eq([a.s.tx[0].cat, b.s.tx[0].cat], ['otherinc', 'otherinc']); eq([changes(a.l), changes(b.l)], [[], []])
  // The same when two tabs edit one ledger: the entry was added in one, the category deleted in the other.
  const was: State = { ...emptyState('GBP', '2027-01-01'), cats: [...defaultCats(), bonus] }
  eq(rebase(was, add(tx('t', { cat: 'bonus' }))(was), drop(was))!.tx[0].cat, 'otherinc')
})
test('limits dated in other years pass the database checks and reach the other device', async () => {
  const [a, b] = await pair(), feb28 = 2028 * 12 + 1
  a.edit(s => ({ ...s, cats: s.cats.map(c => c.id === 'eating' ? setLimit(setLimit(c, feb28, 20000, true), feb28 + 3, 100, false) : c) })); a.edit(add(tx('n', { date: '2028-02-29' })))
  await a.sync(); await b.sync(); eq(b.s, a.s)
  const c = b.s.cats.find(c => c.id === 'eating')!; eq([-1, 0, 3, 4].map(n => limitFor(c, feb28 + n)), [0, 20000, 100, 20000])
  b.edit(s => ({ ...s, cats: s.cats.map(c => c.id === 'eating' ? setLimit(c, feb28, 0, true) : c) })); await b.sync(); await a.sync(); eq(a.s, b.s)
  eq([changes(a.l), changes(b.l)], [[], []])
})
test('categories added on both devices settle on one order', async () => {
  const [a, b] = await pair(); const c = (id: string) => (s: State): State => ({ ...s, cats: s.cats.toSpliced(3, 0, { id, name: id, kind: 'expense', rollover: false, limits: Array(12).fill(0) }) })
  a.edit(c('pets')); b.edit(c('kids')); for (let i = 0; i < 3; i++) { await a.sync(); await b.sync() }
  eq(a.s.cats, b.s.cats); assert.equal(a.s.cats.length, 16); eq([changes(a.l), changes(b.l)], [[], []])
})
test('more rows than one page; erase clears every device; a device with no ledger never deletes', async () => {
  const [a, b] = await pair({ tx: Array.from({ length: 1234 }, (_, i) => tx(`t${i}`)) })
  assert.equal(b.s.tx.length, 1234)
  b.l = { ...b.l, state: null }; eq(changes(b.l), [])
  const all = eraseAll(a.l.base); for (let i = 0; i < all.length; i += 500) await a.api.push(all.slice(i, i + 500))
  await a.sync(); assert.equal(a.l.state, null)
  eq(await as(A, `select 1 from records where not deleted or data <> '{}'`), [])
})
test('the server refuses bad data, oversized batches and changes nothing when it does', async () => {
  await fresh(A); const a = device(A), good = { kind: 'tx', id: 'ok', data: tx('x') as unknown as Record<string, unknown>, deleted: false, base: null }
  for (const data of [{ ...tx('x'), amount: 1.5 }, { ...tx('x'), amount: -5 }, { ...tx('x'), amount: '5' }, { ...tx('x'), amount: 0 }, { ...tx('x'), date: 'soon' }, { ...tx('x'), note: 'x'.repeat(5000) }, {}])
    await denied(a.api.push([good, { ...good, id: 'bad', data }]), /records_valid/)
  await denied(a.api.push([{ ...good, kind: 'other' }]), /records_valid/)
  await denied(a.api.push(Array(501).fill(good)), /500 changes/)
  eq(await as(A, 'select 1 from records'), [])
})
test('deleting an account removes its data and nobody else\'s', async () => {
  await fresh(A); await fresh(B); await device(A, start()).sync(); await device(B, start()).sync()
  await as(A, 'select delete_account()')
  eq((await db.query('select distinct user_id from records')).rows, [{ user_id: B }]); eq((await db.query('select id from auth.users')).rows, [{ id: B }])
})
test('a new device downloads a large ledger whose settings arrive on the last page', async () => {
  const [a] = await pair({ tx: Array.from({ length: 1100 }, (_, i) => tx(`t${i}`)) })
  a.edit(s => ({ ...s, opening: 7 })); await a.sync()
  const c = device(A); await c.sync()
  assert.equal(c.s.tx.length, 1100); assert.equal(c.s.opening, 7); eq(changes(c.l), [])
  await a.sync(); assert.equal(a.s.tx.length, 1100)
})
test('random edits, deletes and offline spells always end identical', async () => {
  let seed = 11; const rnd = (n: number) => (seed = seed * 16807 % 2147483647) % n
  for (let round = 0; round < 25; round++) {
    const ds = await pair({ tx: [tx('s1'), tx('s2')], recs: [{ id: 'r', name: 'Gym', amount: 100, cat: 'health', freq: 'weekly', start: '2027-01-01', through: '2026-12-31' }] })
    for (let i = 0; i < 24; i++) {
      const d = ds[rnd(2)], n = d.s.tx.length
      ;[() => d.edit(add(tx(`n${i}`, { amount: 1 + rnd(99) }))), () => n && d.edit(s => ({ ...s, tx: s.tx.toSpliced(rnd(n), 1) })),
        () => n && d.edit(s => { const k = rnd(n); return { ...s, tx: s.tx.map((t, j) => j === k ? { ...t, amount: 1 + rnd(99) } : t) } }),
        () => d.edit(s => autopost(s, `2027-01-${String(1 + i).padStart(2, '0')}`)), () => d.edit(s => ({ ...s, opening: rnd(500) }))][rnd(5)]()
      if (!rnd(3)) await d.sync()
    }
    for (let i = 0; i < 2; i++) for (const d of ds) await d.sync()
    const sorted = (s: State) => ({ ...s, tx: s.tx.toSorted((a, b) => a.id < b.id ? -1 : 1) })
    eq(sorted(ds[0].s), sorted(ds[1].s)); eq([changes(ds[0].l), changes(ds[1].l)], [[], []])
  }
})
test('signing in never uploads or replaces a ledger already in the browser', async () => {
  await fresh(A); await fresh(B); await device(A, start({ opening: 5 })).sync()
  const mine = device(A, start({ tx: [tx('local')] })); mine.l = { ...mine.l, user: '' }
  const before = JSON.stringify(mine.l)
  assert.equal(await link(mine.api, mine.store, A), false); assert.equal(JSON.stringify(mine.l), before)
  const other = device(B, start()) // linked to B, now signed in as A
  assert.equal(await link(device(A).api, other.store, A), false); assert.equal(other.l.user, B)
  assert.equal((await as(A, `select * from records where kind = 'tx'`)).length, 0)
  const empty = device(A); empty.l.user = ''
  assert.equal(await link(empty.api, empty.store, A), true); assert.equal(empty.s.opening, 5); eq(changes(empty.l), [])
})
test('a ledger set up while linking is left alone', async () => {
  await fresh(A); await device(A, start({ opening: 5 })).sync()
  const d = device(A); d.l.user = ''
  const slow: Api = { ...d.api, pull: async (a, n) => { const r = await d.api.pull(a, n); d.l = { ...d.l, state: start({ opening: 9 }) }; return r } }
  assert.equal(await link(slow, d.store, A), false); assert.equal(d.s.opening, 9); assert.equal(d.l.user, '')
})
test('an edit or undo made on an out-of-date screen keeps what arrived meanwhile', () => {
  const s0 = start({ tx: [tx('t0')] }), s1 = add(tx('mine'))(s0), disk = add(tx('theirs'))(s0)
  const ids = (s: State | null) => s!.tx.map(t => t.id).sort()
  eq(ids(rebase(s0, s1, disk)), ['mine', 't0', 'theirs'])
  eq(ids(rebase(s1, s0, rebase(s0, s1, disk))), ['t0', 'theirs'])
  eq(ids(rebase(s0, { ...s0, tx: [] }, disk)), ['theirs'])
  assert.equal(rebase(s0, s1, null), null); assert.equal(rebase(null, s1, disk), disk); assert.equal(rebase(null, s1, null), s1)
})
test('erase clears the account and every device, and a stopped erase restores itself', async () => {
  const [a, b] = await pair({ tx: Array.from({ length: 600 }, (_, i) => tx(`t${i}`)) })
  let n = 0; const flaky: Api = { ...a.api, push: async c => { if (n++) throw Error('offline'); return a.api.push(c) } }
  await assert.rejects(erase(flaky, a.store)); assert.equal(a.s.tx.length, 600)
  await a.sync(); await b.sync(); eq(changes(a.l), []); assert.equal(b.s.tx.length, 600)
  await erase(a.api, a.store); await b.sync(); eq([a.l.state, b.l.state], [null, null])
  a.edit(() => start({ opening: 3 })); await a.sync(); await b.sync(); assert.equal(b.s.opening, 3); assert.equal(b.s.tx.length, 0)
})
test('moving a ledger into an empty account uploads all of it', async () => {
  await fresh(A); const d = device(A, start({ tx: [tx('t1')], opening: 42 })); d.l.user = ''
  const here = d.s, account = await peek(d.api, A); assert.equal(account.state, null)
  assert.equal(await adopt(d.api, d.store, 'browser', { here, account }), true); await d.sync()
  const b = device(A); await b.sync(); eq(b.s, here); eq(changes(d.l), [])
})
test('choosing between two ledgers leaves exactly the chosen one everywhere', async () => {
  for (const keep of ['browser', 'account'] as const) for (const from of ['', B]) {
    await fresh(A); const other = device(A, start({ tx: [tx('acc'), tx('both', { amount: 1 })], opening: 5 })); await other.sync()
    const d = device(A, start({ tx: [tx('mine'), tx('both', { amount: 2 })], opening: 9 })); d.l.user = from
    const here = d.s, account = await peek(d.api, A)
    assert.equal(await adopt(d.api, d.store, keep, { here, account }), true); assert.equal(d.l.user, A)
    await d.sync(); await other.sync(); await d.sync()
    const want = keep === 'browser' ? here : account.state!, ids = (s: State) => s.tx.map(t => `${t.id}:${t.amount}`).sort()
    for (const x of [d, other]) { eq(ids(x.s), ids(want)); assert.equal(x.s.opening, want.opening); eq(changes(x.l), []) }
  }
})
test('nothing is replaced if either ledger changed after it was shown', async () => {
  await fresh(A); const other = device(A, start({ tx: [tx('acc')] })); await other.sync()
  const d = device(A, start({ tx: [tx('mine')] })); d.l.user = ''
  const here = d.s, account = await peek(d.api, A)
  d.edit(add(tx('later'))); assert.equal(await adopt(d.api, d.store, 'account', { here, account }), false); assert.equal(d.s.tx.length, 2)
  other.edit(add(tx('acc2'))); await other.sync()
  assert.equal(await adopt(d.api, d.store, 'browser', { here: d.s, account }), false); assert.equal(d.l.user, '')
  await other.sync(); assert.equal(other.s.tx.length, 2)
})
test('an upload that stops halfway carries on at the next sync', async () => {
  await fresh(A); const d = device(A, start({ tx: Array.from({ length: 700 }, (_, i) => tx(`t${i}`)) })); d.l.user = ''
  await adopt(d.api, d.store, 'browser', { here: d.s, account: await peek(d.api, A) })
  let n = 0; await assert.rejects(sync({ ...d.api, push: async c => { if (n++) throw Error('offline'); return d.api.push(c) } }, d.store))
  await d.sync(); const b = device(A); await b.sync(); assert.equal(b.s.tx.length, 700); assert.equal(d.s.tx.length, 700)
})
test('a ledger is only removed from the browser once the account has all of it', async () => {
  const [a] = await pair({ tx: [tx('t')] })
  a.edit(add(tx('unsent'))); assert.equal(await forget(a.store), false); assert.equal(a.s.tx.length, 2)
  await a.sync(); assert.equal(await forget(a.store), true); eq(a.l, signedOut(null, ''))
  assert.equal((await peek(a.api, A)).state!.tx.length, 2)
})
test('an account export can be restored as a backup', () => {
  const s = start({ tx: [tx('t')] }); eq(validate(JSON.parse(JSON.stringify({ ...s, account: { email: 'x' } }))), s)
})
test('after deletion, a leftover ledger can start again in a new account', async () => {
  await fresh(A); await fresh(B); const d = device(A, start({ tx: [tx('t')] })); await d.sync(); await as(A, 'select delete_account()')
  d.l = signedOut(d.s, '')
  assert.equal(await adopt(device(B).api, d.store, 'browser', { here: d.s, account: await peek(device(B).api, B) }), true)
  await sync(device(B).api, d.store); assert.equal((await peek(device(B).api, B)).state!.tx.length, 1)
})
