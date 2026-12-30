// Runs sync for the signed-in person and says how it is going.
import { useSyncExternalStore } from 'react'
import { sb } from './auth.ts'
import { disk, hooks } from './store.ts'
import { changes, erase, link, sync, type Api, type Change, type Row } from './sync.ts'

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
  return { kind: 'problem', why: status === 401 ? 'Your sign-in has expired. Sign in again to carry on syncing.' : code === '54000' ? 'This ledger has reached its size limit.'
    : code === '23514' ? "An entry wasn't accepted by the server. Your ledger is safe in this browser; download a backup from Settings." : 'Something went wrong while syncing. Your ledger is safe in this browser.' }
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
  catch (e) { const t = trouble(e); return t.kind === 'offline' ? "Your account can't be reached, so nothing was erased. Try again when you're online." : `The ledger wasn't erased. ${t.why}` }
  finally { soon() }
}

// Deferred, because the auth client must not be called again from inside this callback.
sb.auth.onAuthStateChange((_, session) => { setTimeout(() => setUser(session?.user.id ?? '')) })
