// Signing in, the account and its data, and the first screen of a new budget.
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { autopost, digitsOf, emptyState, kindOf, parseAmount, shift, toCsv, uid, validate, yearOf, type State } from './engine.ts'
import { fmtNear, LONG, useApp } from './ctx.tsx'
import { Err, Field, H2, Mark, Row } from './ui.tsx'
import { Shell } from './shell.tsx'
import { download, useLedger } from './store.ts'
import { accountData, accountLedger, chooseLedger, deleteAccount, leave, soon, useSync } from './cloud.ts'
import type { Local } from './sync.ts'
import { useEmail } from './auth.ts'
import { ask as asked, GoogleButton } from './profile.tsx'

async function readBackup(f: File): Promise<State> {
  let x: unknown
  try { x = JSON.parse(await f.text()) } catch { throw new Error("This backup can't be read: it is not a JSON file.") }
  return validate(x)
}
const backup = (name: string, s: object) => download(`headroom-${name}.json`, JSON.stringify(s), 'application/json')
const amount = (n: number, cur: string) => new Intl.NumberFormat(undefined, { style: 'currency', currency: cur }).format(n / 10 ** digitsOf(cur))

function Facts({ title, s, today }: { title: string; s: State; today: string }) {
  const now = autopost(s, today), kind = kindOf(now), last = now.tx.reduce((a, t) => t.date > a ? t.date : a, '')
  const bal = now.tx.reduce((a, t) => t.date > today || t.date < s.start ? a : a + (kind(t.cat) === 'income' ? t.amount : -t.amount), now.opening) - now.goals.reduce((a, g) => a + g.saves.reduce((n, x) => x.date < s.start ? n : n + x.amount, 0), 0)
  return <><h3 className="font-semibold">{title}</h3><dl className="my-2 grid gap-1 text-sm">{[['Balance', amount(bal, s.currency)], ['Entries', now.tx.length], ['Bills and goals', now.recs.length + now.goals.length], ['Latest entry', last ? fmtNear(last, today, { day: 'numeric', month: 'short' }) : 'None']].map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-quiet">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl></>
}
/** For a device whose budget isn't linked to the account: upload it, or choose which of two to keep. */
function MoveBudget({ here }: { here: State }) {
  const { today } = useApp(), [acct, setAcct] = useState<Local | null>(null), [keep, setKeep] = useState<'browser' | 'account' | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const look = useCallback(() => { setAcct(null); setKeep(null); accountLedger().then(setAcct, () => setErr("Your account can't be reached, so nothing has been changed.")) }, [])
  useEffect(look, [look])
  const theirs = acct?.state, other = (k: typeof keep) => backup(`${k === 'browser' ? 'account' : 'device'}-${today}`, k === 'browser' ? theirs! : here)
  const choose = async (k: 'browser' | 'account') => { setBusy(true); setErr(''); const e = await chooseLedger(k, { here, account: acct! }); setBusy(false); setErr(e); if (e) look() }
  const pick = (k: 'browser' | 'account') => { setErr(''); setKeep(k) }, box = 'rounded-xl bg-side p-4'
  return <section className="mb-6 grid gap-3"><H2>Bring your budget together</H2><Err>{err}</Err>
    {!acct ? err ? <button type="button" className="btn" onClick={() => { setErr(''); look() }}>Try again</button> : <p role="status" className="note">Checking what’s in your account…</p>
      : !theirs ? <><p>Your account is empty. Upload this budget to use it on all your devices. It stays on this device too.</p><div className={box}><Facts title="On this device" s={here} today={today} /></div><button type="button" className="btn main" disabled={busy} onClick={() => choose('browser')}>{busy ? 'Uploading…' : 'Upload this budget'}</button></>
      : keep ? <><p>{keep === 'browser' ? 'Your account’s budget will be replaced by this device’s, on every device you use.' : 'This device’s budget will be replaced by the one in your account.'} Save a backup of the one being replaced first if you may want it.</p>
          <button type="button" className="btn" onClick={() => other(keep)}>Save a backup</button>
          <div className="flex gap-2"><button type="button" className="btn flex-1" disabled={busy} onClick={() => setKeep(null)}>Back</button><button type="button" className="btn stop flex-1" disabled={busy} onClick={() => choose(keep)}>{busy ? 'Replacing…' : 'Replace it'}</button></div></>
      : <><p>You have two different budgets. Choose which one to keep. They can’t be combined, because rent or pay in both would count twice.</p>
          <div className="grid gap-3 lg:grid-cols-2">{([['browser', 'On this device', here], ['account', 'In your account', theirs]] as const).map(([k, title, x]) => <div key={k} className={box}><Facts title={title} s={x} today={today} /><button type="button" className="btn w-full bg-white" onClick={() => pick(k)}>Keep this one</button></div>)}</div></>}
  </section>
}

type Ask = 'out' | 'delete' | 'erase' | 'restore' | null
/** Also shown with `bare` before there is a budget, for managing the account alone. */
export function Account({ bare }: { bare?: boolean }) {
  const { open, today, sample, leaveSample, synced, replace, erase, news, tell } = useApp(), { state, linked } = useLedger(), { email, kind, label, text } = useSync()
  const [ask, setAsk] = useState<Ask>(asked.out ? 'out' : null), [remove, setRemove] = useState(false), [word, setWord] = useState(''), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [next, setNext] = useState<State | null>(null)
  useEffect(() => { asked.out = false }, [])
  /** A prepared file the phone wouldn't save without another tap. */
  const [ready, setReady] = useState<[string, object] | null>(null)
  const move = email && kind === 'separate' && state
  const act = async (name: string, f: () => Promise<string>, done?: string) => { setBusy(name); setErr(''); tell({}); const e = await f(); setBusy(''); if (e) return setErr(e); setAsk(null); if (done) tell({ done }) }
  const show = (a: Ask) => { setAsk(a === ask ? null : a); setRemove(false); setWord(''); setErr(''); tell({}) }
  const hand = async (name: string, x: object) => setReady(await backup(name, x) ? null : [name, x])
  const save = () => ready ? hand(...ready) : act('save', async () => {
    if (!email) { await hand(today, state!); return '' }
    const { data, err } = await accountData()
    if (data) { await hand(`account-data-${today}`, data); return '' }
    if (!state) return err!
    await hand(today, state); return `${err!.split(',')[0].replace(/\.$/, '')}. The file has what’s on this device instead.`
  })
  const also = <label className="check"><input type="checkbox" checked={remove} onChange={e => setRemove(e.target.checked)} />Also remove the budget from this device</label>
  const box = 'my-2 grid gap-3 rounded-xl bg-side p-4', buttons = (yes: string, during: string, on: () => void, off = false, look = 'stop') => <div className="flex gap-2"><button type="button" className="btn flex-1 bg-white" disabled={!!busy} onClick={() => setAsk(null)}>Cancel</button><button type="button" className={`btn flex-1 ${look}`} disabled={!!busy || off} onClick={on}>{busy ? during : yes}</button></div>
  const typed = <Field label="Type delete to confirm"><input className="box bg-white" value={word} autoComplete="off" autoCapitalize="none" onChange={e => setWord(e.target.value)} /></Field>, sure = word.trim().toLowerCase() === 'delete'
  const page = (a: string, b: string, body: ReactNode) => <Shell bare={bare} tab="account" title="Account and settings"><div className="border-t border-line px-5 pt-5 pb-10 lg:px-6"><p className="text-xl font-semibold tracking-tight break-words">{a}</p><p role="status" className="mb-6 text-quiet">{b}</p>{body}</div></Shell>
  if (sample) return page('Sample data', 'Made-up figures. Your own budget isn’t affected.', <button type="button" className="btn main w-full lg:w-60" onClick={leaveSample}>{state ? 'Back to my budget' : 'Set up my budget'}</button>)
  return page(email === undefined ? 'Checking your account…' : email ?? 'Not signed in', !email ? 'Your entries are saved on this device' : `${label || 'Signed in'}. ${!state && kind === 'synced' ? 'Your account has no budget yet.' : text}`.replace(/^Offline\. |^Synced\. (?=Your)/, ''), <div className="grid items-start gap-x-16 gap-y-2 lg:max-w-5xl lg:grid-cols-2"><div>
    {news.done && <p role="status" className="mb-5 rounded-xl bg-side p-4 ">{news.done}</p>}
    {email === null && <section className="mb-6 grid gap-2"><p className="mb-1 ">{linked ? 'Sign in again to carry on syncing.' : 'Sign in to use your budget on more than one device. It works without an account too.'}</p><GoogleButton key={String(news.failed)} failed={news.failed} />
      <p className="note">Google shares your name, email address and profile picture to create your account.{!linked && state && ' Your budget is only uploaded if you choose to.'}</p></section>}
    {email && (kind === 'offline' || kind === 'problem') && <button type="button" className="btn mb-6 w-full" onClick={() => soon(0)}>Try syncing again</button>}
    {move && <MoveBudget here={move} />}
    {(state || email) && <section className="mb-6"><H2>Your data</H2><ul>
      <Row title={busy === 'save' ? 'Preparing…' : ready ? 'Your file is ready' : 'Download my data'} detail={ready ? 'Tap to save it' : email ? 'Everything in your account, as one file' : 'A backup you can restore on any device'} chevron onClick={() => { if (!busy) save() }} />
      {move && <Row title="Download this device’s budget" detail="It isn’t in your account" chevron onClick={() => backup(`device-${today}`, state)} />}
      {state && !bare && <><Row title="Export entries" detail="A spreadsheet file (CSV)" chevron onClick={() => download('headroom.csv', toCsv(state), 'text/csv')} />
        <Row title="Restore a backup" detail={synced ? 'Replaces your budget on every device' : 'Replaces what’s on this device'} chevron accept=".json,application/json" onFile={async f => { show(null); setNext(null); try { setNext(await readBackup(f)); setAsk('restore') } catch (x) { setErr((x as Error).message) } }} />
        <Row title="Starting balance" detail={`On ${fmtNear(state.start, today, { ...LONG, year: 'numeric' })}`} value={amount(state.opening, state.currency)} chevron onClick={() => open({ k: 'opening' })} />
        <Row title="Currency" value={state.currency} detail="Can’t be changed later" /></>}</ul>
      {ask === 'restore' && next && state && <div className={box}><p>Replace your {state.tx.length} entries with the {next.tx.length} in this file{synced && ', on every device you use'}? Download your data first if you may want it back.</p>{buttons('Replace', 'Replacing…', () => { setAsk(null); replace(next) })}</div>}
    </section>}
    {!ask && <Err>{err}</Err>}</div>
    {(state || email) && <section><H2>{email ? 'Account' : 'Start again'}</H2><ul>
      {email && <Row title="Sign out" detail="You choose whether to keep a copy here" chevron onClick={() => show('out')} />}
      {state && !bare && <Row title="Erase my budget" detail={synced ? 'Clears it on every device, and keeps your account' : 'Clears everything on this device'} danger chevron onClick={() => show('erase')} />}
      {email && <Row title="Delete account" detail="Removes it and the budget in it, for good" danger chevron onClick={() => show('delete')} />}</ul>
      {ask === 'out' && <div className={box}><p>Your other devices stay signed in.{state && (synced ? ' Your budget stays on this device unless you remove it. On a shared computer, remove it.' : ' The budget on this device stays here.')}</p>{state && synced && also}
        <Err>{err}</Err>{buttons('Sign out', 'Signing out…', () => act('out', () => leave(remove), remove ? 'You’re signed out, and your budget has been removed from this device. It’s still in your account.' : 'You’re signed out.'), false, 'main')}</div>}
      {ask === 'erase' && <div className={box}><p>This deletes every entry, limit, bill and goal from {synced ? 'your account and every device you use' : 'this device'}. It can’t be undone.</p>{typed}<Err>{err}</Err>{buttons('Erase', 'Erasing…', () => act('erase', erase, 'Your budget has been erased.'), !sure)}</div>}
      {ask === 'delete' && <div className={box}><p>This permanently deletes your account and the budget in it. It can’t be undone. Download your data first if you may want it. Other devices keep their own copy until you erase it there.</p>{state && also}{typed}
        <Err>{err}</Err>{buttons('Delete', 'Deleting…', () => act('delete', () => deleteAccount(remove), 'Your account and everything in it has been deleted.'), !sure)}</div>}
    </section>}
  </div>)
}

const CUR = ['GBP', 'EUR', 'USD', 'INR', 'AUD', 'CAD', 'NZD', 'SGD', 'AED', 'CHF', 'SEK', 'ZAR', 'JPY']
const BY: Record<string, string> = { GB: 'GBP', US: 'USD', IN: 'INR', AU: 'AUD', CA: 'CAD', NZ: 'NZD', SG: 'SGD', AE: 'AED', CH: 'CHF', SE: 'SEK', ZA: 'ZAR', JP: 'JPY', IE: 'EUR', DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR' }
export function Setup({ today, done, sample, linked }: { linked: boolean; today: string; done: (s: State) => void; sample: (cur: string) => void }) {
  const [cur, setCur] = useState(BY[navigator.language.split('-')[1]] ?? 'GBP'), [err, setErr] = useState(''), [when, setWhen] = useState('last'), [lost, setLost] = useState(''), email = useEmail(), symbol = new Intl.NumberFormat(undefined, { style: 'currency', currency: cur }).formatToParts(0).find(p => p.type === 'currency')!.value
  return <main className="flex h-dvh flex-col overflow-y-auto lg:grid lg:grid-cols-2">
    <section className="flex shrink-0 flex-col justify-between gap-8 bg-action px-6 pt-[max(calc(env(safe-area-inset-top)+0.75rem),2rem)] pb-8 text-white lg:p-20"><p className="flex items-center gap-2.5 text-xl font-semibold tracking-tight"><Mark className="size-8 rounded-lg ring-1 ring-white/30" />Headroom</p><div><h1 className="max-w-[11em] text-[2.5rem] leading-[1.03] font-[650] tracking-[-0.045em] lg:text-6xl">Know what’s safe to spend today</h1><p className="mt-4 max-w-[30em] text-lg">Your bills and goals come out first. What’s left is shared across the days until your next month starts.</p></div><p className="max-w-[34em] max-lg:hidden">It works without an account. Sign in only if you want your budget on more than one device.</p></section>
    <section className="mx-auto w-full max-w-md px-6 pt-7 pb-[max(env(safe-area-inset-bottom),2rem)] lg:self-center">
      <form onSubmit={e => {
        e.preventDefault()
        const f = new FormData(e.currentTarget), get = (k: string) => { const v = String(f.get(k)).trim(); return v ? parseAmount(v, digitsOf(cur)) : 0 }, opening = get('opening'), pay = get('pay'), day = +(f.get('payday') || 1)
        if (opening === null || pay === null || pay < 0) return setErr('Enter plain amounts, like 1250.50.')
        if (!Number.isInteger(day) || day < 1 || day > 31) return setErr('Enter your payday as a day from 1 to 31.')
        const s = { ...emptyState(cur, today), opening }
        // January has 31 days, so any payday is a valid first date. Only paydays from today on are recorded.
        if (pay && when === 'last') s.recs.push({ id: uid(), name: 'Salary', amount: pay, cat: 'salary', freq: 'monthly', last: true, start: `${today.slice(0, 7)}-01`, through: shift(today, -1) })
        else if (pay) s.recs.push({ id: uid(), name: 'Salary', amount: pay, cat: 'salary', freq: 'monthly', start: `${yearOf(today)}-01-${String(day).padStart(2, '0')}`, through: shift(today, -1) })
        done(s)
      }}>
        <h2 className="mb-4 text-2xl font-semibold tracking-tight">Set up your budget</h2>
        <div className="grid grid-cols-[2fr_3fr] gap-x-3 gap-y-4">
          <Field label="Currency" className="col-span-2"><select className="box" value={cur} onChange={e => setCur(e.target.value)}>{CUR.map(c => <option key={c} value={c}>{new Intl.DisplayNames(undefined, { type: 'currency' }).of(c)} ({c})</option>)}</select></Field>
          <Field label="Money I have now" className="col-span-2"><input name="opening" className="box" inputMode="decimal" autoComplete="off" placeholder={`${symbol}0`} /></Field>
          <Field label="Monthly pay"><input name="pay" className="box" inputMode="decimal" autoComplete="off" placeholder={`${symbol}0`} /></Field>
          <Field label="Payday"><select className="box" value={when} onChange={e => setWhen(e.target.value)}><option value="last">Last working day</option><option value="day">Same date each month</option></select></Field>
          {when === 'day' ? <Field label="Which date?" className="col-span-2"><input name="payday" className="box" inputMode="numeric" autoComplete="off" placeholder="1 to 31" /></Field> : <p className="note col-span-2">Moves earlier for weekends and bank holidays in England. It counts towards the month after, which is the month it pays for.</p>}</div>
        <div className="mt-3"><Err>{err}</Err></div><button className="btn main mt-2 h-11 w-full">Start</button></form>
      <div className="mt-6 grid gap-2 text-center">
        {email === null ? <><p className="note">Have an account, or want to sync your devices?</p><GoogleButton /></>
          : email && <><p className="note break-words">Signed in as {email}. {linked ? 'The budget you start here will sync to your account.' : 'Your account can’t be reached, so a budget started now stays on this device.'}</p>
            <div className="flex gap-2">{!linked && <button type="button" className="btn flex-1" onClick={() => soon(0)}>Try again</button>}<a href="#account" className="btn flex-1">Manage account</a></div></>}
        <div className="flex gap-2"><button type="button" onClick={() => sample(cur)} className="btn flex-1 px-2">Try sample data</button>
        <label className="btn flex-1 px-2 has-[:focus-visible]:outline-2">Restore a backup<input type="file" className="sr-only" accept=".json,application/json" onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; setLost(''); if (f) try { done(await readBackup(f)) } catch (x) { setLost((x as Error).message) } }} /></label></div><Err>{lost}</Err></div>
    </section></main>
}
