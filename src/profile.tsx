// The profile button at the top right: who is signed in, and signing in.
import { useRef, useState } from 'react'
import { UserRound } from 'lucide-react'
import { signIn } from './auth.ts'
import { useSync } from './cloud.ts'
import { useApp, type Route } from './ctx.tsx'
import { Err } from './ui.tsx'

const NO = "Sign-in didn't finish, so nothing has changed. You can try again."
/** Google's own button design: their logo, colours and wording. */
export function GoogleButton({ failed }: { failed?: boolean }) {
  const [err, setErr] = useState(failed ? NO : '')
  return <><button type="button" className="flex h-11 w-full items-center justify-center gap-2.5 rounded-lg border border-[#747775] bg-white font-medium text-[#1f1f1f]" onClick={async () => { setErr(''); setErr(await signIn()) }}>
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></svg>
    Continue with Google</button><Err>{err}</Err></>
}

/** Set when Sign out is chosen here, so the account page opens on that question. */
export const ask = { out: false }

export function Profile({ tab }: { tab: Route }) {
  const { sample, leaveSample } = useApp(), { email, kind, label, text } = useSync(), box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null)
  const inn = !!email && !sample, trouble = kind === 'problem' || kind === 'separate' || kind === 'offline', close = () => box.current?.hidePopover()
  const line = 'flex min-h-11 items-center rounded-lg px-3 hover:bg-side lg:min-h-9'
  return <>
    <button ref={button} type="button" popoverTarget="profile" aria-label={inn ? `Profile, signed in as ${email}${label && `, ${label}`}` : sample ? 'Profile, sample data' : email === null ? 'Profile, not signed in' : 'Profile'} className={`relative flex size-11 shrink-0 items-center justify-center rounded-full lg:size-9 ${inn ? 'bg-action font-semibold text-white' : 'border border-edge bg-white hover:bg-side'}`}>
      {inn ? <>{email[0].toUpperCase()}<span aria-hidden className={`absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-white ${trouble ? 'bg-warn' : 'bg-[#2f9e5b]'}`} /></> : <UserRound size={18} aria-hidden />}</button>
    <div ref={box} id="profile" popover="auto" role="dialog" aria-label="Profile" onBeforeToggle={() => { const r = button.current!.getBoundingClientRect(); Object.assign(box.current!.style, { top: `${r.bottom + 6}px`, right: `${document.documentElement.clientWidth - r.right}px` }) }}
      className="fixed inset-auto m-0 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-edge bg-white p-2 text-ink shadow-raised">
      <div className="grid gap-1 px-3 pt-2 pb-3"><p className="font-semibold break-words">{sample ? 'Sample data' : email === undefined ? 'Checking your account…' : email ?? 'Not signed in'}</p>
        <p className="text-sm text-quiet">{sample ? 'Made-up figures. Leave the sample to sign in or use your own budget.' : inn ? <>{label && <b className={`font-medium ${trouble ? 'text-warn' : 'text-gain'}`}>{label.replace(/([^…])$/, '$1.')} </b>}{text}</> : 'Your budget is saved on this device only. Sign in to use it on your other devices too.'}</p>
        {sample ? <button type="button" className="btn mt-2" onClick={leaveSample}>Leave sample</button> : email === null && <div className="mt-2 grid gap-2"><GoogleButton /></div>}</div>
      <div className="border-t border-line pt-2"><a href="#account" onClick={close} className={line}>Account and settings</a>
        {inn && tab !== 'account' && <a href="#account" onClick={() => { ask.out = true; close() }} className={line}>Sign out</a>}</div></div></>
}
