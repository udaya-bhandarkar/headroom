// The ledger in this browser. IndexedDB holds the truth, shared by every open tab and by sync; `shown` is what
// this tab has on screen. Every write reads, merges and saves in one transaction, so no tab overwrites another.
import { useSyncExternalStore } from 'react'
import { validate, type State } from './engine.ts'
import { rebase, signedOut, type Local, type Store } from './sync.ts'

const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('ledger-2027', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('kv')
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error)
})
let db: Promise<IDBDatabase> | undefined
type Link = Omit<Local, 'state'>
/** One transaction: hands over what is stored, then saves whatever `f` returns. */
async function tx(f?: (l: Local) => Local): Promise<Local> {
  const t = (await (db ??= open())).transaction('kv', f ? 'readwrite' : 'readonly'), o = t.objectStore('kv')
  return new Promise((ok, no) => {
    let out: Local, err: unknown
    const state = o.get('state') as IDBRequest<State | undefined>, sync = o.get('sync') as IDBRequest<Link | undefined>
    sync.onsuccess = () => {
      out = { ...signedOut(null, ''), ...sync.result, state: state.result ?? null }
      if (!f) return
      try {
        const { state: s, ...link } = out = f(out)
        if (s) o.put(s, 'state'); else o.delete('state')
        if (link.user) o.put(link, 'sync'); else o.delete('sync')
      } catch (e) { err = e; t.abort() }
    }
    t.oncomplete = () => ok(out); t.onerror = t.onabort = () => no(err ?? t.error)
  })
}

type Shown = { state: State | null | undefined; linked: string; fail: string }
let shown: Shown = { state: undefined, linked: '', fail: '' }, waiting = 0, line: Promise<unknown> = Promise.resolve()
const seers = new Set<() => void>(), tabs = new BroadcastChannel('ledger-2027')
const show = (n: Partial<Shown>) => { shown = { ...shown, ...n }; seers.forEach(f => f()) }
/** Called after anything is saved here or in another tab. */
export const hooks = { saved: () => {} }

/** Runs in turn. The screen follows storage once no edit from this tab is still on its way there. */
function turn<T extends Local>(job: () => Promise<T>): Promise<T> {
  waiting++
  const p = line.then(job).finally(() => waiting--)
  line = p.catch(() => {})
  return p.then(l => {
    if (!waiting) show({ linked: l.user, ...(JSON.stringify(l.state) === JSON.stringify(shown.state) ? {} : { state: l.state && validate(l.state) }) })
    return l
  })
}
const write = (f: (l: Local) => Local) => turn(async () => { const l = await tx(f); tabs.postMessage(0); return l })
export const disk: Store = { read: () => tx(), update: async f => { await write(f) } }

const refresh = () => turn(() => tx()).then(() => hooks.saved(), e => {
  if (shown.state === undefined) show({ fail: `Your saved budget couldn't be opened, and nothing has been changed. ${(e as Error)?.message ?? ''}` })
})
tabs.onmessage = refresh
refresh()

/** Shows an edit at once, then saves it. */
export function edit(next: State | null) {
  const prev = shown.state ?? null
  show({ state: next })
  write(l => ({ ...l, state: JSON.stringify(l.state) === JSON.stringify(prev) ? next : rebase(prev, next, l.state) })).then(
    () => { if (shown.fail) show({ fail: '' }); hooks.saved() },
    () => show({ fail: "Your last change couldn't be saved on this device. Download a backup from Account before closing." }))
}
/** Clears this browser only, and forgets any account it was linked to. */
export const clear = () => disk.update(() => signedOut(null, '')).then(() => hooks.saved())
export const useLedger = () => useSyncExternalStore(f => { seers.add(f); return () => { seers.delete(f) } }, () => shown)
/** Saves a file. On a phone this is the share sheet, because a Home Screen app on iPhone opens a download over itself
 *  with no way back. Resolves to false if the phone wants a fresh tap first, which happens when preparing the file took a while. */
export async function download(name: string, text: string, type: string): Promise<boolean> {
  const file = new File([text], name, { type })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }) } catch (e) { return (e as Error).name === 'AbortError' } // closed without saving
    return true
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  return true
}
