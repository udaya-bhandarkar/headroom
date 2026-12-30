// One IndexedDB record holds the whole ledger, so every save is all-or-nothing.
import type { State } from './engine.ts'

const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('ledger-2027', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('kv')
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error)
})
let db: Promise<IDBDatabase> | undefined
async function run<T>(mode: IDBTransactionMode, f: (o: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const t = (await (db ??= open())).transaction('kv', mode), r = f(t.objectStore('kv'))
  return new Promise((ok, no) => { t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error) })
}
const tabs = new BroadcastChannel('ledger-2027')
export const load = () => run<State | undefined>('readonly', o => o.get('state'))
export async function save(s: State | null) {
  await run('readwrite', o => (s ? o.put(s, 'state') : o.delete('state')) as IDBRequest)
  tabs.postMessage(0)
}
export const onOtherTab = (f: () => void) => { tabs.onmessage = f; return () => { tabs.onmessage = null } }
export function download(name: string, text: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
