// Offline-first sync. The device keeps the last copy the server confirmed ("base"); whatever differs
// from it is an unsent change. There is no separate queue to lose or corrupt.
import { defaultCats, emptyState, fallback, validate, type Cat, type Goal, type Rec, type State, type Tx } from './engine.ts'

type Data = Record<string, unknown>
export type Row = { kind: string; id: string; data: Data; deleted: boolean; rev: number }
export type Change = { kind: string; id: string; data: Data; deleted: boolean; base: number | null }
export type Base = Record<string, Row>
export type Local = { state: State | null; base: Base; cursor: number; user: string }
export type Api = { pull(after: number, limit: number): Promise<Row[]>; push(changes: Change[]): Promise<Row[]> }
type Records = Map<string, { kind: string; id: string; data: Data }>

const key = (kind: string, id: string) => `${kind}/${id}`
/** Key order differs between Postgres and JavaScript, so compare with sorted keys. */
const canon = (v: unknown): string => Array.isArray(v) ? `[${v.map(canon)}]` : v && typeof v === 'object'
  ? `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => a < b ? -1 : 1).map(([k, x]) => `${JSON.stringify(k)}:${canon(x)}`)}}` : JSON.stringify(v)

export function toRecords(s: State | null): Records {
  const out: Records = new Map()
  if (!s) return out
  const put = (kind: string, { id, ...data }: { id: string }) => out.set(key(kind, id), { kind, id, data: JSON.parse(JSON.stringify(data)) })
  put('settings', { id: 'main', currency: s.currency, opening: s.opening, start: s.start } as { id: string })
  s.cats.forEach((c, pos) => put('cat', { ...c, pos } as Cat))
  s.tx.forEach(t => put('tx', t)); s.recs.forEach(r => put('rec', r))
  for (const { saves, ...g } of s.goals) { put('goal', g); for (const v of saves) put('save', { ...v, goal: g.id } as { id: string }) }
  return out
}

/** Rebuilds a ledger, repairing links broken by edits made on two devices at once. `was` still knows what kind a deleted category was. */
export function fromRecords(r: Records, was?: State | null): State | null {
  const all = <T,>(kind: string) => [...r.values()].filter(x => x.kind === kind).map(x => ({ ...x.data, id: x.id }) as T)
  const [set] = all<{ currency: string; opening: number; start: string }>('settings')
  if (!set) return null
  const cats = all<Cat & { pos: number }>('cat').sort((a, b) => a.pos - b.pos || (a.id < b.id ? -1 : 1)).map(({ pos: _, ...c }) => c)
  for (const c of defaultCats()) if ((c.id === 'other' || c.id === 'otherinc') && !cats.some(x => x.id === c.id)) cats.push(c)
  const ids = new Set(cats.map(c => c.id)), fix = <T extends { cat: string }>(x: T): T => ids.has(x.cat) ? x : { ...x, cat: fallback(was?.cats.find(c => c.id === x.cat)?.kind) }
  const saves = all<Goal['saves'][0] & { goal: string }>('save')
  return validate({
    ...emptyState(set.currency, set.start), opening: set.opening, start: set.start, cats, tx: all<Tx>('tx').map(fix), recs: all<Rec>('rec').map(fix),
    goals: all<Goal>('goal').map(g => ({ ...g, saves: saves.filter(v => v.goal === g.id).map(({ goal: _, ...v }) => v) })),
  })
}

export function changes(l: Local): Change[] {
  const now = toRecords(l.state), out: Change[] = []
  // No ledger here means nothing to send, never "delete everything". Erasing is explicit: see eraseAll.
  if (!l.state) return out
  for (const [k, r] of now) {
    const b = l.base[k]
    if (!b || b.deleted || canon(b.data) !== canon(r.data)) out.push({ ...r, deleted: false, base: b?.rev ?? null })
  }
  for (const [k, b] of Object.entries(l.base)) if (!b.deleted && !now.has(k)) out.push({ kind: b.kind, id: b.id, data: {}, deleted: true, base: b.rev })
  return out
}

/** Takes in server rows. `sent` is what was just pushed, so an edit made while it was in flight is kept. */
export function apply(l: Local, rows: Row[], sent: Change[] = []): Local {
  const recs = toRecords(l.state), base = { ...l.base }, out = new Map(sent.map(c => [key(c.kind, c.id), c]))
  let touched = false
  for (const row of rows) {
    const k = key(row.kind, row.id), prev = base[k], mine = recs.get(k), s = out.get(k)
    if (prev && row.rev < prev.rev || prev && row.rev === prev.rev && !s) continue
    base[k] = row
    const known = s ?? prev, same = known ? (mine ? !known.deleted && canon(mine.data) === canon(known.data) : known.deleted) : !mine
    if (same || !known) { // no unsent edit here, or both sides created it: the server's copy stands
      if (row.deleted) { if (mine) { recs.delete(k); touched = true } }
      else if (!mine || canon(mine.data) !== canon(row.data)) { recs.set(k, { kind: row.kind, id: row.id, data: row.data }); touched = true }
    } else if (mine?.kind === 'rec' && !row.deleted && String(row.data.through) > String(mine.data.through)) {
      recs.set(k, { ...mine, data: { ...mine.data, through: row.data.through } }); touched = true
    }
  }
  return { ...l, base, state: touched ? fromRecords(recs, l.state) : l.state }
}

/** Replays the edit that turned `prev` into `next` onto a ledger that has moved on, so neither side is lost. */
export function rebase(prev: State | null, next: State | null, onto: State | null): State | null {
  if (!next || !onto) return prev ? null : next // erased here or elsewhere stays erased; a brand new ledger is kept
  if (!prev) return onto // a ledger arrived while this one was being set up: the existing one stands
  const a = toRecords(prev), b = toRecords(next), out = toRecords(onto)
  for (const [k, r] of b) {
    const was = a.get(k), now = out.get(k)
    if (was && canon(was.data) === canon(r.data)) continue
    out.set(k, r.kind === 'rec' && now && String(now.data.through) > String(r.data.through) ? { ...r, data: { ...r.data, through: now.data.through } } : r)
  }
  for (const k of a.keys()) if (!b.has(k)) out.delete(k)
  return fromRecords(out, prev)
}

/** `user` is '' while the ledger isn't linked to an account. */
export const signedOut = (state: State | null, user: string): Local => ({ state, base: {}, cursor: 0, user })
/** Where the ledger is kept. `update` must read, change and write in one step, so nothing slips in between. */
export type Store = { read(): Promise<Local>; update(f: (l: Local) => Local): Promise<void> }
const PAGE = 500

export async function pull(api: Api, store: Store) {
  // Collect every page before applying any: half a ledger would look like local deletions.
  const rows: Row[] = []
  let after = (await store.read()).cursor
  for (;;) {
    const page = await api.pull(after, PAGE)
    rows.push(...page)
    if (page.length) after = page.at(-1)!.rev
    if (page.length < PAGE) break
  }
  if (rows.length) await store.update(l => ({ ...apply(l, rows), cursor: after }))
}
async function push(api: Api, store: Store, todo: Change[]) {
  for (let i = 0; i < todo.length; i += PAGE) {
    const sent = todo.slice(i, i + PAGE), rows = await api.push(sent)
    await store.update(l => apply(l, rows, sent)) // applied to the ledger as it is now, so edits made meanwhile survive
  }
}
/** Pull, then push. */
export async function sync(api: Api, store: Store) {
  await pull(api, store)
  await push(api, store, changes(await store.read()))
}
/** Everything the account holds, without touching this browser. */
export async function peek(api: Api, user: string): Promise<Local> {
  let fresh = signedOut(null, user)
  await pull(api, { read: async () => fresh, update: async f => { fresh = f(fresh) } })
  return fresh
}
/** Connects an empty browser to the account and loads what is there. Never touches a ledger already here: returns false. */
export async function link(api: Api, store: Store, user: string): Promise<boolean> {
  const l = await store.read()
  if (l.user === user) return true
  if (l.state) return false
  const fresh = await peek(api, user)
  await store.update(d => d.state || d.user === user ? d : fresh)
  return (await store.read()).user === user
}
export const sameLedger = (a: State | null, b: State | null) => canon([...toRecords(a).values()]) === canon([...toRecords(b).values()])
/** Links a browser that already has a ledger, keeping either that one or the account's. `shown` is what the person
 * was looking at when they chose: if either ledger has changed since, nothing happens and this returns false. */
export async function adopt(api: Api, store: Store, keep: 'browser' | 'account', shown: { here: State; account: Local }): Promise<boolean> {
  const { user, cursor } = shown.account, now = await peek(api, user)
  if (now.cursor !== cursor) return false
  let done = false
  await store.update(d => {
    done = d.user !== user && sameLedger(d.state, shown.here)
    // Keeping this browser's: with the account's copy as the base, the next sync sends exactly the differences.
    return done ? { ...now, state: keep === 'browser' ? d.state : now.state } : d
  })
  return done
}
/** Erases the ledger from the account and here. The local copy goes last: if this stops halfway, the next sync restores it all. */
export async function erase(api: Api, store: Store) {
  await pull(api, store)
  await push(api, store, eraseAll((await store.read()).base))
  await store.update(l => ({ ...l, state: null }))
}
/** Removes the ledger from this browser, unless something in it hasn't reached the account. */
export async function forget(store: Store): Promise<boolean> {
  let gone = false
  await store.update(l => { gone = !changes(l).length; return gone ? signedOut(null, '') : l })
  return gone
}
/** Deletes every synced record from the account, for "Erase" and for replacing the account's ledger. */
export const eraseAll = (b: Base): Change[] => Object.values(b).filter(r => !r.deleted).map(r => ({ kind: r.kind, id: r.id, data: {}, deleted: true, base: r.rev }))
