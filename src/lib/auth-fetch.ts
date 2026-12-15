/**
 * fetch() wrapper for authenticated user API calls. Attaches the current user's
 * Firebase ID token as a Bearer credential so the server can derive the userId
 * from the verified token instead of trusting a spoofable ?userId= param.
 *
 * Firebase is imported lazily so that this helper (used by the global auth
 * provider) does not pull the Auth SDK into the initial bundle of every page.
 */
export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  let token = ''
  let registration: {userId:string;registrationMethod:string} | undefined
  try {
    const { auth } = await import('@/lib/firebase')
    const user = auth?.currentUser
    if (user) {
      const currentToken = await user.getIdTokenResult()
      const needsVerificationRefresh = user.emailVerified && currentToken.claims.email_verified !== true
      token = await user.getIdToken(needsVerificationRefresh)
      if (input.split('?')[0]==='/api/user/credits' && user.emailVerified) {
        registration={userId:user.uid,registrationMethod:user.providerData.some(p=>p.providerId==='google.com')?'google':'email'}
      }
    }
  } catch {
    // fall through with empty token -> server returns 401
  }
  const headers = new Headers(init.headers || {})
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const response=await fetch(input, { ...init, headers })
  // Recover a failed registration write once, using this request's exact
  // account and token. Never infer a free file from the browser profile.
  if(registration && token && response.ok && response.headers.get('X-Registration-Pending')==='1') {
    try {
      const {getOrGenerateFingerprint}=await import('./browser-fingerprint')
      const recorded=await fetch('/api/registration/record',{
        method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({...registration,browserFingerprint:await getOrGenerateFingerprint()}),
        signal:init.signal,
      })
      if(recorded.ok) return fetch(input,{...init,headers})
    } catch { /* Without a server record only purchased credits are available. */ }
  }
  return response
}
