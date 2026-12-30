// Runs sync for the signed-in person and says how it is going.
import { useSyncExternalStore } from 'react'
import { sb, useEmail } from './auth.ts'
import type { State } from './engine.ts'
import { disk, hooks, useLedger } from './store.ts'
import { adopt, changes, erase, forget, link, peek, signedOut, sync, type Api, type Change, type Local, type Row } from './sync.ts'

/** linking: first contact, before we know what the account holds. separate: the ledger here isn't this account's. */
type Kind = 'off' | 'linking' | 'syncing' | 'synced' | 'offline' | 'problem' | 'separate'
export type Cloud = { kind: Kind; why?: string }
let now: Cloud = { kind: 'off' }, user = '', stop = () => {}, timer: ReturnType<typeof setTimeout> | undefined, busy = false, again = false
const seers = new Set<() => void>()
const say = (n: Cloud) => { now = n; seers.forEach(f => f()) }
export const useCloud = () => useSyncExternalStore(f => { seers.add(f); return () => { seers.delete(f) } }, () => now)

/** Talks to the server as one person, and refuses if someone else has signed in since. */
function apiFor(me: string): Api {
  const call = async <T,>(f: () => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null; status: number }>): Promise<T> => {
    const { data: { session } } = await sb.auth.getSession()
    if (session?.user.id !== me) throw Object.assign(Error('signed out'), { status: session ? 401 : 0 })
    const { data, error, status } = await f()
    if (error) throw Object.assign(Error(error.message), { status, code: error.code })
    return data as T
  }
  return {
    pull: (after, limit) => call<Row[]>(() => sb.from('records').select('kind,id,data,deleted,rev').gt('rev', after).order('rev').limit(limit)),
    push: (c: Change[]) => call<Row[]>(() => sb.rpc('push', { changes: c })),
  }
}
/** Only one tab talks to the server at a time. */
const alone = <T,>(f: () => Promise<T>) => navigator.locks.request('ledger-2027-sync', f) as Promise<T>

function trouble(e: unknown): Cloud {
  const { status, code, message } = e as { status?: number; code?: string; message?: string }
  if (!navigator.onLine || status === 0 || (status ?? 0) >= 500) return { kind: 'offline' }
  console.error('Sync failed', code, message)
  return { kind: 'problem', why: status === 401 ? 'Your sign-in has expired. Sign in again to carry on syncing.' : code === '23503' ? 'This account no longer exists. Your budget is safe on this device.' : code === '54000' ? 'This budget has reached its size limit.'
    : code === '23514' ? "An entry wasn't accepted by the server. Your budget is safe on this device; download a backup from Account." : 'Something went wrong while syncing. Your budget is safe on this device.' }
}

async function run() {
  if (!user) return
  if (busy) { again = true; return }
  busy = true
  const me = user, api = apiFor(me)
  try {
    do {
      again = false
      if (now.kind !== 'linking') say({ kind: 'syncing' })
      const mine = await alone(async () => {
        if (!await link(api, disk, me)) return false
        await sync(api, disk)
        return true
      })
      if (me === user) say({ kind: mine ? 'synced' : 'separate' })
      if (mine && changes(await disk.read()).length) again = true
    } while (again && me === user)
  } catch (e) { if (me === user) say(trouble(e)) }
  busy = false
  if (user && me !== user) run()
}
/** Sync shortly, joining up bursts of edits. */
export function soon(ms = 600) {
  if (!user) return
  clearTimeout(timer); timer = setTimeout(run, ms)
}
hooks.saved = () => { if (now.kind === 'synced') say({ kind: 'syncing' }); soon() }

function setUser(id: string) {
  if (id === user) return
  stop(); user = id
  if (!id) return say({ kind: 'off' })
  say({ kind: 'linking' })
  // Another device's save arrives as a nudge to pull. The timer and wake-ups cover a missed nudge or a failed try.
  const nudge = () => soon(150), wake = () => { if (document.visibilityState === 'visible') nudge() }
  const ch = sb.channel('ledger').on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter: `user_id=eq.${id}` }, nudge).subscribe()
  const lost = () => say({ kind: 'offline' }), every = setInterval(wake, 60000)
  addEventListener('online', nudge); addEventListener('offline', lost); document.addEventListener('visibilitychange', wake)
  stop = () => { clearInterval(every); clearTimeout(timer); sb.removeChannel(ch); removeEventListener('online', nudge); removeEventListener('offline', lost); document.removeEventListener('visibilitychange', wake) }
  run()
}

/** Erases the account's ledger everywhere. Returns what to tell the person if it couldn't. */
export async function eraseEverywhere(): Promise<string> {
  const me = user
  try { await alone(async () => { if ((await disk.read()).user !== me) throw Error('not linked'); await erase(apiFor(me), disk) }); return '' }
  catch (e) { const t = trouble(e); return t.kind === 'offline' ? "Your account can't be reached, so nothing was erased. Try again when you're online." : `The budget wasn't erased. ${t.why}` }
  finally { soon() }
}

/** What the account holds, for someone choosing what to do with the ledger already in this browser. */
export const accountLedger = () => peek(apiFor(user), user)
/** Links this browser, keeping one ledger. Returns what to tell the person if nothing was changed. */
export async function chooseLedger(keep: 'browser' | 'account', shown: { here: State; account: Local }): Promise<string> {
  try {
    if (shown.account.user !== user) return 'A different account is signed in now. Nothing was changed.'
    return await alone(() => adopt(apiFor(user), disk, keep, shown)) ? '' : 'One of these budgets has just changed, so nothing was done. Check them again.'
  } catch (e) { const t = trouble(e); return t.kind === 'offline' ? "Your account can't be reached, so nothing was changed. Try again when you're online." : `Nothing was changed. ${t.why}` }
  finally { soon(0) }
}

const OFFLINE = "Your account can't be reached, so nothing was changed. Try again when you're online."
const why = (e: unknown) => { const t = trouble(e); return t.kind === 'offline' ? OFFLINE : `That didn't work. ${t.why}` }
/** Signs out here only; other devices stay signed in. This works offline, but the server is told only if it can be reached. */
async function signOut() { await sb.auth.signOut({ scope: 'local' }); setUser('') }

/** Signs out, optionally taking the ledger off this browser too. Returns what to tell the person if it couldn't. */
export async function leave(remove: boolean): Promise<string> {
  const me = user
  try {
    return await alone(async () => {
      if (remove) {
        if ((await disk.read()).user !== me) return "The budget on this device isn't in your account, so it can't be removed safely."
        await sync(apiFor(me), disk)
        if (changes(await disk.read()).length) return 'Your latest changes are still being saved. Try again in a moment.'
      }
      await signOut()
      return !remove || await forget(disk) ? '' : "You're signed out, but a change made just now isn't in your account yet, so the budget was kept on this device."
    })
  } catch (e) { return why(e) }
}
/** Everything the account holds: the profile Google shared, and the ledger. The file also restores as a backup. */
export async function accountData(): Promise<{ data?: object; err?: string }> {
  const me = user
  try {
    return await alone(async () => {
      if ((await disk.read()).user === me) await sync(apiFor(me), disk) // so the latest changes are in it
      const { data, error } = await sb.auth.getUser()
      if (error) throw error
      return { data: { ...(await peek(apiFor(me), me)).state, account: data.user } }
    })
  } catch (e) { return { err: why(e) } }
}
/** Deletes the account and all it holds. The ledger in this browser stays, no longer linked, unless `remove`. */
export async function deleteAccount(remove: boolean): Promise<string> {
  const me = user
  try {
    await alone(async () => {
      const { data: { session } } = await sb.auth.getSession()
      if (session?.user.id !== me) throw Object.assign(Error('signed out'), { status: session ? 401 : 0 })
      const { error, status } = await sb.rpc('delete_account')
      if (error) throw Object.assign(Error(error.message), { status, code: error.code })
      await signOut()
      await disk.update(l => remove ? signedOut(null, '') : l.user === me ? signedOut(l.state, '') : l)
    })
    return ''
  } catch (e) { return why(e) }
}

// Deferred, because the auth client must not be called again from inside this callback.
sb.auth.onAuthStateChange((_, session) => { setTimeout(() => setUser(session?.user.id ?? '')) })

const SYNC: Record<Kind, [label: string, text: string]> = {
  off: ['', ''], linking: ['Syncing…', 'Checking your account.'], syncing: ['Syncing…', 'Sending and fetching the latest changes.'], synced: ['Synced', 'Saved to your account.'],
  offline: ['Offline', "Your account can't be reached. Changes are saved here and will sync later."], problem: ['Sync problem', ''],
  separate: ['Not synced', "The budget on this device isn't linked to this account. Nothing has been uploaded, and your entries are still saved here."],
}
/** What to show: a lapsed session while offline is still "offline", and an unlinked budget is "not synced" whatever the network does. */
export function useSync() {
  const { state, linked } = useLedger(), c = useCloud(), email = useEmail()
  const kind: Kind = email === null && linked && !navigator.onLine ? 'offline' : email && state && !linked && c.kind !== 'linking' ? 'separate' : c.kind
  return { email, kind, label: SYNC[kind][0], text: kind === 'problem' ? c.why! : SYNC[kind][1] }
}
