import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'

// Google sends people back with a token or an error after the #. Read it, and clear it from the address, before anything else.
const reply = new URLSearchParams(location.hash.slice(1))
export const back = reply.has('id_token') || reply.has('error')
if (back) history.replaceState(null, '', location.pathname)
export const sb = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_KEY, { auth: { flowType: 'pkce' } })

/** Goes to Google and comes straight back here, so its page names this site and not the storage behind it. The token that
 *  comes back only works with the secret kept in this browser. Both addresses must be listed for this client in Google Cloud. */
const GOOGLE = '746298057930-0377aqp5f4pq5bj2k4f0rbr5q1ik3jho.apps.googleusercontent.com', SECRET = 'headroom-google'
async function toGoogle() {
  const secret = crypto.randomUUID() + crypto.randomUUID(), hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret)))
  localStorage.setItem(SECRET, secret)
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: GOOGLE, redirect_uri: `${location.origin}/`, response_type: 'id_token', scope: 'openid email profile', nonce: [...hash].map(b => b.toString(16).padStart(2, '0')).join(''), prompt: 'select_account' })}`)
}
/** Finishes signing in. Resolves to whether it worked. */
async function fromGoogle(token: string | null) {
  const nonce = localStorage.getItem(SECRET)
  localStorage.removeItem(SECRET)
  if (!token || !nonce) return false
  const { error } = await sb.auth.signInWithIdToken({ provider: 'google', token, nonce })
  if (error) console.error('Sign-in', error)
  return !error
}

/** How a return from Google went: null on any ordinary page load. */
export const returned: Promise<'in' | 'failed' | null> = !back ? Promise.resolve(null) : (async () => {
  return await fromGoogle(reply.get('id_token')).catch(() => false) ? 'in' : 'failed'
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
  return toGoogle().then(() => '', () => "Google sign-in couldn't start. Please try again.")
}
