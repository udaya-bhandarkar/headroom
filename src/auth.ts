import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'

// Google sends people back with ?code= or an error. Read it before the client tidies the address.
export const back = /[?#&](code|error)=/.test(location.href)
export const sb = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_KEY, { auth: { flowType: 'pkce' } })

/** How a return from Google went: null on any ordinary page load. */
export const returned: Promise<'in' | 'failed' | null> = !back ? Promise.resolve(null) : (async () => {
  const { error } = await sb.auth.initialize(), { data } = await sb.auth.getSession()
  history.replaceState(null, '', location.pathname) // drop the used code or error, so a reload starts clean
  return error || !data.session ? 'failed' : 'in'
})()

/** The signed-in email, null when signed out, undefined while checking. */
export function useEmail() {
  const [email, set] = useState<string | null>()
  useEffect(() => {
    const { data } = sb.auth.onAuthStateChange((_, session) => set(session ? session.user.email ?? 'your Google account' : null))
    return () => data.subscription.unsubscribe()
  }, [])
  return email
}

/** Leaves for Google. Resolves only if that couldn't start, with what to tell the person. */
export async function signIn() {
  if (!navigator.onLine) return "You're offline. Connect to the internet to sign in."
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } })
  return error ? "Google sign-in couldn't start. Please try again." : ''
}
