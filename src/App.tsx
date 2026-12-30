import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { autopost, clampDate, localToday, monthOf, project, validate, type State } from './engine.ts'
import { AppCtx, type Ctx, type Dialog, type Route } from './ctx.tsx'
import { returned, useEmail } from './auth.ts'
import { load, onOtherTab, save } from './store.ts'
import { SAMPLE_TODAY, sampleState } from './sample.ts'
import { Icon, Tooltip } from './ui.tsx'
import { Strip } from './Strip.tsx'
import { Budget, Goals, Recurring, Review, Today, Transactions, Year } from './views.tsx'
import { AccountDialog, CatDialog, DayDialog, GoalDialog, ImportDialog, MoreDialog, RecDialog, SaveDialog, SettingsDialog, Setup, TxDialog } from './dialogs.tsx'

const VIEWS = { today: Today, year: Year, budget: Budget, transactions: Transactions, recurring: Recurring, goals: Goals, review: Review }
const NAV: [Route, string][] = [['today', 'Today'], ['year', 'Year'], ['budget', 'Budget'], ['transactions', 'Transactions'], ['recurring', 'Recurring'], ['goals', 'Goals'], ['review', 'Review']]
const routeNow = (): Route => { const h = location.hash.slice(1); return h in VIEWS ? h as Route : 'today' }

export function App() {
  const [mine, setMine] = useState<State | null | undefined>(undefined), [demo, setDemo] = useState<State | null>(null)
  const [real, setReal] = useState(localToday), [route, setRoute] = useState(routeNow), [dlg, setDlg] = useState<{ d: Dialog; n: number } | null>(null)
  const [fail, setFail] = useState(''), [toast, setToast] = useState<{ msg: string; back?: State; n: number } | null>(null), [month, setMonth] = useState(monthOf(clampDate(real)))
  const sample = !!demo, today = sample ? SAMPLE_TODAY : real, s = demo ?? mine, live = useRef<State | null>(null)
  live.current = s ?? null

  const persist = useCallback((n: State | null) => { save(n).then(() => setFail(''), () => setFail("Your last change couldn't be saved in this browser. Download a backup from Settings before closing.")) }, [])
  const put = useCallback((n: State) => { live.current = n; if (sample) setDemo(n); else { setMine(n); persist(n) } }, [sample, persist])
  const read = useCallback(async () => {
    try { const x = await load(); setMine(x ? validate(x) : null) }
    catch (e) { setFail(`Your saved ledger couldn't be opened, and nothing has been changed. ${(e as Error)?.message ?? ''}`) }
  }, [])
  useEffect(() => { read(); return onOtherTab(read) }, [read])
  useEffect(() => { const f = () => { setRoute(routeNow()); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  useEffect(() => { const f = () => setReal(localToday()), t = setInterval(f, 30000); document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f) } }, [])
  useEffect(() => { if (s) { const n = autopost(s, today); if (n !== s) put(n) } }, [s, today, put])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 7000); return () => clearTimeout(t) }, [toast])

  const email = useEmail()
  const open = useCallback((d: Dialog | null) => setDlg(d && { d, n: Date.now() }), [])
  useEffect(() => { returned.then(r => {
    if (r === 'in') setToast({ msg: "You're signed in", n: Date.now() })
    if (r === 'failed') open({ k: 'account', failed: true })
  }) }, [open])
  const go = useCallback((r: Route) => { location.hash = r }, [])
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (!live.current || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || (e.target as HTMLElement).closest('input,select,textarea')) return
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); open({ k: 'tx' }) }
      if (e.key === '/') { e.preventDefault(); go('transactions'); setTimeout(() => document.getElementById('search')?.focus(), 50) }
    }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [open, go])

  const p = useMemo(() => s ? project(s, today) : null, [s, today])
  if (fail && mine === undefined) return <main className="setup"><p className="bad" role="alert">{fail}</p></main>
  if (mine === undefined) return null
  if (!s || !p) return <Setup today={real} done={n => { setDlg(null); setMine(n); persist(n); navigator.storage?.persist?.(); setMonth(monthOf(clampDate(real))) }} sample={c => { setDlg(null); setDemo(sampleState(c)); setMonth(monthOf(SAMPLE_TODAY)); location.hash = 'today' }} />

  const ctx: Ctx = {
    s, today, sample, p, open, go, month, setMonth,
    up: (f, msg, undo) => { const back = live.current!; put(f(back)); if (msg) setToast({ msg, back: undo ? back : undefined, n: Date.now() }) },
    replace: n => { setMine(n); persist(n); setToast(n ? { msg: 'Backup restored', n: Date.now() } : null) },
  }
  const View = VIEWS[route], d = dlg?.d
  return <AppCtx.Provider value={ctx}>
    <header className="top"><div className="wrap bar"><a className="brand" href="#today">Ledger 2027</a>
      <nav aria-label="Main">{NAV.map(([r, n]) => <a key={r} href={`#${r}`} aria-current={r === route ? 'page' : undefined}><Icon n={r} />{n}</a>)}</nav>
      {sample && <span className="sample" data-tip="Made-up figures, set on 17 June. Your own ledger is not affected.">Sample</span>}
      {sample ? <button onClick={() => { setDemo(null); setMonth(monthOf(clampDate(real))); setToast(null) }}>{mine ? 'My ledger' : 'Set up mine'}</button>
        : <>{email === null && <button onClick={() => open({ k: 'account' })}>Sign in</button>}<button className="icon" aria-label="Settings" data-tip="Settings and data" onClick={() => open({ k: 'settings' })}><Icon n="settings" /></button></>}</div>
      <div className="wrap"><Strip /></div></header>
    {fail && <p className="wrap notice bad" role="alert">{fail}</p>}
    <main className="wrap"><View /></main>
    <nav className="tabs" aria-label="Main, phone"><a href="#today" aria-current={route === 'today' ? 'page' : undefined}><Icon n="today" size={20} />Today</a><a href="#budget" aria-current={route === 'budget' ? 'page' : undefined}><Icon n="budget" size={20} />Budget</a>
      <button className="add" aria-label="Add entry" onClick={() => open({ k: 'tx' })}><Icon n="add" size={24} /></button>
      <a href="#transactions" aria-current={route === 'transactions' ? 'page' : undefined}><Icon n="transactions" size={20} />Entries</a><button aria-current={/year|recurring|goals|review/.test(route) ? 'page' : undefined} onClick={() => open({ k: 'more' })}><Icon n="more" size={20} />Menu</button></nav>
    <div className="toast" role="status">{toast && <div key={toast.n}><span>{toast.msg}</span>{toast.back && <button onClick={() => { put(toast.back!); setToast(null) }}>Undo</button>}</div>}</div>
    {d && <div key={dlg!.n}>{d.k === 'tx' ? <TxDialog id={d.id} date={d.date} /> : d.k === 'day' ? <DayDialog date={d.date} /> : d.k === 'cat' ? <CatDialog id={d.id} /> : d.k === 'rec' ? <RecDialog rec={d.rec} /> : d.k === 'goal' ? <GoalDialog goal={d.goal} />
      : d.k === 'save' ? <SaveDialog goal={d.goal} /> : d.k === 'import' ? <ImportDialog /> : d.k === 'settings' ? <SettingsDialog /> : d.k === 'account' ? <AccountDialog failed={d.failed} /> : <MoreDialog />}</div>}
    <Tooltip />
  </AppCtx.Provider>
}
