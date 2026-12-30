import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { activeDay, autopost, localToday, monthOf, project, type State } from './engine.ts'
import { AppCtx, type Ctx, type Look, type News, type Open, type Route } from './ctx.tsx'
import { back, returned, useEmail } from './auth.ts'
import { clear, edit, useLedger } from './store.ts'
import { eraseEverywhere, useCloud } from './cloud.ts'
import { rebase } from './sync.ts'
import { SAMPLE_TODAY, sampleState } from './sample.ts'
import { Bills, Budget, Entries, Goals, More, Today, Year } from './views.tsx'
import { Account, Setup } from './account.tsx'
import { CatDialog, GoalDialog, ImportDialog, OpeningDialog, RecDialog, SearchDialog, TxDialog } from './dialogs.tsx'

const VIEWS = { today: Today, budget: Budget, entries: Entries, more: More, bills: Bills, goals: Goals, year: Year, account: Account }
const routeNow = (): Route => { const h = location.hash.slice(1); return h in VIEWS ? h as Route : 'today' }
const Note = ({ children, alert }: { children: string; alert?: boolean }) => <main className="flex h-dvh items-center justify-center p-8 text-center text-lg"><p role={alert ? 'alert' : 'status'}>{children}</p></main>

export function App() {
  const { state: mine, linked, fail } = useLedger(), cloud = useCloud(), email = useEmail(), [demo, setDemo] = useState<State | null>(null)
  const [real, setReal] = useState(localToday), [route, setRoute] = useState(routeNow), [dlg, setDlg] = useState<{ d: Open; n: number } | null>(null), [news, tell] = useState<News>({})
  const [toast, setToast] = useState<{ msg: string; undo?: [State, State]; n: number } | null>(null), [picked, setMonth] = useState<number | null>(null), [look, setLook] = useState<Look>({ text: '', all: false })
  const sample = !!demo, today = sample ? SAMPLE_TODAY : real, s = demo ?? mine, live = useRef<State | null>(null)
  live.current = s ?? null
  const month = picked ?? monthOf(s ? activeDay(s, today) : today), year = Math.floor(month / 12)

  const put = useCallback((n: State) => { live.current = n; if (sample) setDemo(n); else edit(n) }, [sample])
  useEffect(() => { const f = () => { const r = routeNow(); setRoute(r); setDlg(null); if (r === 'today' || r === 'more') setMonth(null); if (r !== 'entries') setLook({ text: '', all: false }); if (r !== 'account') tell({}) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  useEffect(() => { const f = () => setReal(localToday()), t = setInterval(f, 30000); document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f) } }, [])
  useEffect(() => { if (s) { const n = autopost(s, today); if (n !== s) put(n) } }, [s, today, put])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 7000); return () => clearTimeout(t) }, [toast])

  const open = useCallback((d: Open | null) => setDlg(d && { d, n: Date.now() }), []), go = useCallback((r: Route) => { location.hash = r }, [])
  // Just signed in with a budget already here: offer to move it, once. After that the notice at the top leads to it.
  const [offer, setOffer] = useState(false)
  useEffect(() => { returned.then(r => {
    if (r === 'in') { setToast({ msg: 'You’re signed in', n: Date.now() }); setOffer(true) }
    if (r === 'failed') { tell({ failed: true }); go('account') }
  }) }, [go])
  useEffect(() => { if (offer && cloud.kind === 'separate') { setOffer(false); go('account') } }, [offer, cloud.kind, go])
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (live.current && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!document.querySelector('dialog[open]')) open({ k: 'search' }); return }
      if (!live.current || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || (e.target as HTMLElement).closest('input,select,textarea')) return
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); open({ k: 'tx' }) }
      if (e.key === '/') { e.preventDefault(); go('entries'); setTimeout(() => document.getElementById('search')?.focus(), 50) }
    }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [open, go])

  const current = useMemo(() => s ? project(s, today) : null, [s, today])
  const p = useMemo(() => !s || !current || year === current.year ? current : project(s, today, year), [s, today, year, current])
  if (fail && mine === undefined) return <Note alert>{fail}</Note>
  if (mine === undefined) return null
  // Find out what the account holds before offering to start a new budget.
  if (!s && (cloud.kind === 'linking' || back && email === undefined)) return <Note>Checking your account…</Note>
  // No budget yet, so only the parts of the context the account screen needs.
  if (!s || !p || !current) return <AppCtx.Provider value={{ open, today, news, tell, sample: false, synced: false } as unknown as Ctx}>{route === 'account' ? <Account bare />
    : <Setup today={real} linked={!!email && !!linked} done={n => { edit(n); navigator.storage?.persist?.(); setMonth(null) }} sample={c => { setDemo(sampleState(c)); setMonth(null); go('today') }} />}</AppCtx.Provider>

  const ctx: Ctx = {
    s, today, sample, p, current, open, go, month, setMonth, look, setLook, news, tell,
    show: t => { setMonth(monthOf(t.date)); setLook({ text: '', all: false, sel: t.id, open: true }); go('entries') },
    synced: !!email && !!linked && cloud.kind !== 'separate',
    up: (f, msg, undo) => { const was = live.current!, now = f(was); put(now); if (msg) setToast({ msg, undo: undo ? [now, was] : undefined, n: Date.now() }) },
    replace: n => { edit(n); setToast({ msg: 'Backup restored', n: Date.now() }) },
    erase: async () => { if (ctx.synced) return eraseEverywhere(); await clear(); return '' },
    leaveSample: () => { setDemo(null); setMonth(null); setToast(null); go('today') },
  }
  const View = VIEWS[route], d = dlg?.d
  return <AppCtx.Provider value={ctx}>
    <View key={route} />
    <div role="status" className="toast fixed bottom-[calc(max(env(safe-area-inset-bottom),0.5rem)+5.5rem)] left-1/2 z-20 grid w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 gap-2 lg:bottom-6">
      {fail && <div className="rounded-lg bg-warn px-4 py-3 text-white shadow-raised">{fail}</div>}
      {toast && <div key={toast.n} className="flex min-h-12 items-center gap-3 rounded-lg bg-ink pl-4 text-white shadow-raised"><span className={toast.undo ? '' : 'pr-4'}>{toast.msg}</span>{toast.undo && <button type="button" className="min-h-12 px-4 font-semibold text-[#a9bdf7]" onClick={() => { const n = rebase(...toast.undo!, live.current); if (n) put(n); setToast(null) }}>Undo</button>}</div>}</div>
    {d && <div key={dlg!.n}>{d.k === 'tx' ? <TxDialog id={d.id} split={d.split} date={d.date} note={d.note} /> : d.k === 'search' ? <SearchDialog /> : d.k === 'cat' ? <CatDialog id={d.id} /> : d.k === 'rec' ? <RecDialog rec={d.rec} income={d.income} /> : d.k === 'goal' ? <GoalDialog />
      : d.k === 'opening' ? <OpeningDialog /> : <ImportDialog />}</div>}
  </AppCtx.Provider>
}
