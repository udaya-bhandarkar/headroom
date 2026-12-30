import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { activeDay, autopost, localToday, monthOf, project, type State } from './engine.ts'
import { AppCtx, type Ctx, type Dialog, type Route } from './ctx.tsx'
import { back, returned, useEmail } from './auth.ts'
import { clear, edit, useLedger } from './store.ts'
import { eraseEverywhere, useCloud } from './cloud.ts'
import { rebase } from './sync.ts'
import { SAMPLE_TODAY, sampleState } from './sample.ts'
import { Icon, Tooltip } from './ui.tsx'
import { Strip } from './Strip.tsx'
import { Budget, Goals, Recurring, Review, Today, Transactions, Year } from './views.tsx'
import { AccountDialog, SyncButton, CatDialog, DayDialog, GoalDialog, ImportDialog, MoreDialog, RecDialog, SaveDialog, SettingsDialog, Setup, TxDialog } from './dialogs.tsx'

const VIEWS = { today: Today, year: Year, budget: Budget, transactions: Transactions, recurring: Recurring, goals: Goals, review: Review }
const NAV: [Route, string][] = [['today', 'Today'], ['year', 'Year'], ['budget', 'Budget'], ['transactions', 'Transactions'], ['recurring', 'Recurring'], ['goals', 'Goals'], ['review', 'Review']]
const routeNow = (): Route => { const h = location.hash.slice(1); return h in VIEWS ? h as Route : 'today' }

export function App() {
  const { state: mine, linked, fail } = useLedger(), cloud = useCloud(), email = useEmail(), [demo, setDemo] = useState<State | null>(null)
  const [real, setReal] = useState(localToday), [route, setRoute] = useState(routeNow), [dlg, setDlg] = useState<{ d: Dialog; n: number } | null>(null)
  const [toast, setToast] = useState<{ msg: string; undo?: [State, State]; n: number } | null>(null), [picked, setMonth] = useState<number | null>(null)
  const sample = !!demo, today = sample ? SAMPLE_TODAY : real, s = demo ?? mine, live = useRef<State | null>(null)
  live.current = s ?? null
  const month = picked ?? monthOf(s ? activeDay(s, today) : today), year = Math.floor(month / 12)

  const put = useCallback((n: State) => { live.current = n; if (sample) setDemo(n); else edit(n) }, [sample])
  useEffect(() => { const f = () => { const r = routeNow(); setRoute(r); if (r === 'today') setMonth(null); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  useEffect(() => { const f = () => setReal(localToday()), t = setInterval(f, 30000); document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f) } }, [])
  useEffect(() => { if (s) { const n = autopost(s, today); if (n !== s) put(n) } }, [s, today, put])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 7000); return () => clearTimeout(t) }, [toast])

  const open = useCallback((d: Dialog | null) => setDlg(d && { d, n: Date.now() }), [])
  useEffect(() => { returned.then(r => {
    if (r === 'in') { setToast({ msg: "You're signed in", n: Date.now() }); setOffer(true) }
    if (r === 'failed') open({ k: 'account', failed: true })
  }) }, [open])
  // Just signed in with a ledger already here: offer to move it, once. After that it waits behind the status button.
  const [offer, setOffer] = useState(false)
  useEffect(() => { if (offer && cloud.kind === 'separate') { setOffer(false); open({ k: 'account' }) } }, [offer, cloud.kind, open])
  const go = useCallback((r: Route) => { location.hash = r }, [])
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (!live.current || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || (e.target as HTMLElement).closest('input,select,textarea')) return
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); open({ k: 'tx' }) }
      if (e.key === '/') { e.preventDefault(); go('transactions'); setTimeout(() => document.getElementById('search')?.focus(), 50) }
    }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [open, go])

  const current = useMemo(() => s ? project(s, today) : null, [s, today])
  const p = useMemo(() => !s || !current || year === current.year ? current : project(s, today, year), [s, today, year, current])
  if (fail && mine === undefined) return <main className="setup"><p className="bad" role="alert">{fail}</p></main>
  if (mine === undefined) return null
  // Find out what the account holds before offering to start a new ledger.
  if (!s && (cloud.kind === 'linking' || back && email === undefined)) return <main className="setup"><p className="checking" role="status">Checking your account…</p></main>
  const account = dlg?.d.k === 'account' && <AccountDialog key={dlg.n} failed={dlg.d.failed} done={dlg.d.done} />
  // No ledger yet, so only the parts of the context the account screen needs.
  if (!s || !p || !current) return <AppCtx.Provider value={{ open, today } as Ctx}><Setup today={real} linked={!!email && !!linked} done={n => { setDlg(null); edit(n); navigator.storage?.persist?.(); setMonth(null) }} sample={c => { setDlg(null); setDemo(sampleState(c)); setMonth(null); location.hash = 'today' }} />{account}</AppCtx.Provider>

  const ctx: Ctx = {
    s, today, sample, p, current, open, go, month, setMonth,
    synced: !!email && !!linked && cloud.kind !== 'separate',
    up: (f, msg, undo) => { const was = live.current!, now = f(was); put(now); if (msg) setToast({ msg, undo: undo ? [now, was] : undefined, n: Date.now() }) },
    replace: n => { edit(n); setToast({ msg: 'Backup restored', n: Date.now() }) },
    erase: async () => { if (ctx.synced) return eraseEverywhere(); await clear(); return '' },
  }
  const View = VIEWS[route], d = dlg?.d
  return <AppCtx.Provider value={ctx}>
    <header className="top"><div className="wrap bar"><a className="brand" href="#today">Ledger</a>
      <nav aria-label="Main">{NAV.map(([r, n]) => <a key={r} href={`#${r}`} aria-current={r === route ? 'page' : undefined}><Icon n={r} />{n}</a>)}</nav>
      {sample && <span className="sample" data-tip="Made-up figures, set on 17 June. Your own ledger is not affected.">Sample</span>}
      {sample ? <button onClick={() => { setDemo(null); setMonth(null); setToast(null) }}>{mine ? 'My ledger' : 'Set up mine'}</button>
        : <><SyncButton /><button className="icon" aria-label="Settings" data-tip="Settings and data" onClick={() => open({ k: 'settings' })}><Icon n="settings" /></button></>}</div>
      <div className="wrap"><Strip /></div></header>
    {fail && <p className="wrap notice bad" role="alert">{fail}</p>}
    <main className="wrap"><View key={route === 'year' ? year : route} /></main>
    <nav className="tabs" aria-label="Main, phone"><a href="#today" aria-current={route === 'today' ? 'page' : undefined}><Icon n="today" size={20} />Today</a><a href="#budget" aria-current={route === 'budget' ? 'page' : undefined}><Icon n="budget" size={20} />Budget</a>
      <button className="add" aria-label="Add entry" onClick={() => open({ k: 'tx' })}><Icon n="add" size={24} /></button>
      <a href="#transactions" aria-current={route === 'transactions' ? 'page' : undefined}><Icon n="transactions" size={20} />Entries</a><button aria-current={/year|recurring|goals|review/.test(route) ? 'page' : undefined} onClick={() => open({ k: 'more' })}><Icon n="more" size={20} />Menu</button></nav>
    <div className="toast" role="status">{toast && <div key={toast.n}><span>{toast.msg}</span>{toast.undo && <button onClick={() => { const n = rebase(...toast.undo!, live.current); if (n) put(n); setToast(null) }}>Undo</button>}</div>}</div>
    {d && <div key={dlg!.n}>{d.k === 'tx' ? <TxDialog id={d.id} date={d.date} /> : d.k === 'day' ? <DayDialog date={d.date} /> : d.k === 'cat' ? <CatDialog id={d.id} /> : d.k === 'rec' ? <RecDialog rec={d.rec} /> : d.k === 'goal' ? <GoalDialog goal={d.goal} />
      : d.k === 'save' ? <SaveDialog goal={d.goal} /> : d.k === 'import' ? <ImportDialog /> : d.k === 'settings' ? <SettingsDialog /> : d.k === 'account' ? account : <MoreDialog />}</div>}
    <Tooltip />
  </AppCtx.Provider>
}
