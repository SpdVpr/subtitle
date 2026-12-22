'use client'

import { GoogleFailure, googleFailure, googleProfileUpdate, type GooglePhase } from '@/lib/google-auth'
import { track } from '@/lib/traffic/client'
import { useState, useEffect, createContext, useContext, useRef } from 'react'
import type { User as FirebaseUser } from 'firebase/auth'
import { AuthContextType } from '@/types/auth'
import type { UserProfile } from '@/types/database'
import { analytics } from '@/lib/analytics'
import { safeInternalRedirect } from '@/lib/safe-redirect'
import { pathLocale, languageTag } from '@/i18n/site'
import { authFetch } from '@/lib/auth-fetch'

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

export function useAuthProvider(): AuthContextType {
  const [user, setUser] = useState<FirebaseUser | null>(null)
  const [, setUserVersion] = useState(0)
  const [loading, setLoading] = useState(true)
  const googleBusy = useRef(false)
  const [firebaseServices, setFirebaseServices] = useState<{
    auth: any
    isConfigured: boolean
    popup: () => Promise<import('firebase/auth').UserCredential>
  } | null>(null)

  useEffect(() => {
    let disposed = false
    let unsubscribe: (()=>void)|undefined
    let safety: ReturnType<typeof setTimeout>|undefined
    // Initialize Firebase only on client side
    const initFirebase = async () => {
      try {
        console.log('🔥 Importing Firebase services...')
        const [{ auth, isFirebaseConfigured, googleProvider }, { onAuthStateChanged, signInWithPopup, browserPopupRedirectResolver }] = await Promise.all([
          import('@/lib/firebase'),
          import('firebase/auth'),
        ])
        console.log('🔥 Firebase configured:', isFirebaseConfigured, 'Auth available:', !!auth)
        if (disposed) return

        if (!isFirebaseConfigured || !auth) {
          console.log('🔥 Firebase not configured, stopping initialization')
          setLoading(false)
          return
        }

        // The resolver is passed only on a user click. Do not fetch the
        // database chunk before opening the Google window on a slow phone.
        setFirebaseServices({ auth, isConfigured: true,
          popup: () => signInWithPopup(auth,googleProvider,browserPopupRedirectResolver) })
        // Check for persistent demo user first
        console.log('🔍 Checking for persistent demo user...')
        try {
          const expiry=Number(localStorage.getItem('subtitlebot.verification-expiry.v1'))
          if (expiry && expiry<=Date.now()) void import('@/lib/draft-transfer').then(m=>m.clearTransfer(undefined,true)).catch(()=>{})
        } catch { /* Optional local cleanup. */ }
        let persistentDemoUser: string | null = null
        try { persistentDemoUser = localStorage.getItem('demoUser') } catch { /* Private browsing. */ }
        console.log('🔍 Demo user in localStorage:', !!persistentDemoUser)
        if (persistentDemoUser) {
          try {
            const demoUser = JSON.parse(persistentDemoUser)
            console.log('✅ Found persistent demo user:', demoUser.email)
            setUser(demoUser)
            setLoading(false)
            return
          } catch (error) {
            console.error('❌ Failed to parse persistent demo user:', error)
            localStorage.removeItem('demoUser')
          }
        }

        unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
          if (disposed || googleBusy.current) return
          clearTimeout(safety)
          console.log('🔥 Auth state changed:', !!firebaseUser)

          if (firebaseUser) {
            // Set user immediately to prevent loading screen hang
            setUser(firebaseUser)
            setLoading(false)

            // Handle user profile asynchronously (don't block UI)
            const handleUserProfile = async () => {
              try {
                if (sessionStorage.getItem('subtitlebot_registration_in_progress') === '1') return
                const { UserService } = await import('@/lib/database')
                const existingUser = await UserService.getUser(firebaseUser.uid)
                if (!existingUser) {
                  console.log('👤 Creating new user profile')
                  await UserService.createUser(
                    firebaseUser.uid,
                    firebaseUser.email!,
                    firebaseUser.displayName || undefined
                  )
                } else {
                  // Initialize legacy wallets without granting confusing welcome credits.
                  if ((existingUser as any).creditsBalance == null) {
                    console.log('💰 Initializing legacy credit wallet')
                    try {
                      await UserService.updateUser(firebaseUser.uid, {
                        creditsBalance: 0,
                        creditsTotalPurchased: (existingUser as any).creditsTotalPurchased || 0,
                        updatedAt: new Date() as any
                      } as any)
                    } catch (e) {
                      console.warn('Failed to initialize legacy wallet:', e)
                    }
                  } else {
                    // Update last login time
                    await UserService.updateUser(firebaseUser.uid, {
                      updatedAt: new Date() as any
                    })
                  }
                }
              } catch (error) {
                console.warn('Failed to update user profile:', error)
              }
            }

            // Run profile handling in background
            handleUserProfile()
          } else {
            setUser(null)
            setLoading(false)
          }
        })

        // Safety timeout: prevent stuck loading states if onAuthStateChanged is delayed
        safety = setTimeout(() => {
          if (disposed || googleBusy.current) return
          console.log('⏰ Auth safety timeout triggered - forcing loading to false')
          setLoading(false)
        }, 3000) // Reduced from 4s to 3s

      } catch (error) {
        if (disposed) return
        console.error('Failed to initialize Firebase:', error)
        setLoading(false)
      }
    }

    void initFirebase()
    return ()=>{disposed=true;clearTimeout(safety);unsubscribe?.()}
  }, [])

  const signIn = async (email: string, password: string) => {
    console.log('🔑 SignIn attempt:', { email })

    if (!firebaseServices?.isConfigured || !firebaseServices.auth) {
      throw new Error('Firebase is not configured. Please set up your environment variables.')
    }

    setLoading(true)
    try {
      const { signInWithEmailAndPassword } = await import('firebase/auth')
      await signInWithEmailAndPassword(firebaseServices.auth, email, password)
      // Track user login
      analytics.userLoggedIn('email')
    } catch (error) {
      setLoading(false)
      throw error
    }
  }

  const verificationDestination = (path:string) => {
    const url = new URL(safeInternalRedirect(path,'/translate'),window.location.origin)
    if (url.searchParams.has('selection')) url.searchParams.set('verifiedReturn','1')
    return url.href
  }

  const signUp = async (email: string, password: string, continueUrl = '/translate') => {
    if (!firebaseServices?.isConfigured || !firebaseServices.auth) {
      throw new Error('Firebase is not configured. Please set up your environment variables.')
    }

    setLoading(true)
    try {
      const [{ createUserWithEmailAndPassword, sendEmailVerification }, { UserService }] = await Promise.all([
        import('firebase/auth'),
        import('@/lib/database'),
      ])
      // Generate browser fingerprint for anti-abuse tracking
      const { getOrGenerateFingerprint } = await import('@/lib/browser-fingerprint')
      const browserFingerprint = await getOrGenerateFingerprint()

      // Check registration with anti-abuse system
      const checkResponse = await fetch('/api/registration/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ browserFingerprint, email })
      })

      let isAllowed = false
      let suspiciousScore = 0
      let duplicateDetected = false

      if (checkResponse.ok) {
        const checkResult = await checkResponse.json()
        isAllowed = Boolean(checkResult.isAllowed)
        suspiciousScore = checkResult.suspiciousScore
        duplicateDetected = checkResult.duplicateIpCount > 0 || checkResult.duplicateFingerprintCount > 0

        console.log('🔍 Registration check:', {
          suspiciousScore,
          isAllowed,
          reasons: checkResult.reasons
        })
      } else {
        throw new Error('Registration protection is temporarily unavailable. Please try again.')
      }

      if (!isAllowed) {
        throw new Error('Registration could not be completed. Please use a permanent email address or contact support.')
      }

      sessionStorage.setItem('subtitlebot_registration_in_progress', '1')
      const { user: firebaseUser } = await createUserWithEmailAndPassword(firebaseServices.auth, email, password)

      // Keep the selected file accessible if the email opens a new tab.
      await import('@/lib/draft-transfer').then(m=>m.keepForVerification(firebaseUser.uid,continueUrl)).catch(()=>{})
      // Send email verification with custom settings
      firebaseServices.auth.languageCode = languageTag(pathLocale(window.location.pathname))
      await sendEmailVerification(firebaseUser, {
        url: verificationDestination(continueUrl),
        handleCodeInApp: false
      })

      // Create user profile in Firestore with tracking data
      await UserService.createUser(
        firebaseUser.uid,
        firebaseUser.email!,
        firebaseUser.displayName || undefined,
        {
          creditsBalance: 0,
          registrationTracking: {
            browserFingerprint,
            userAgent: navigator.userAgent,
            suspiciousScore,
            duplicateDetected,
            registrationMethod: 'email'
          }
        }
      )
      sessionStorage.removeItem('subtitlebot_registration_in_progress')

      // Record registration in tracking system
      try {
        const recordResponse = await authFetch('/api/registration/record', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: firebaseUser.uid,
            email: firebaseUser.email,
            browserFingerprint,
            registrationMethod: 'email',
            acquisition: localStorage.getItem('subtitlebot_attribution') || undefined
          })
        })

        if (recordResponse.ok) {
          const recordResult = await recordResponse.json()
          console.log('✅ Registration recorded:', recordResult)
        } else {
          const errorData = await recordResponse.json()
          console.error('❌ Failed to record registration:', errorData)
        }
      } catch (recordError) {
        console.error('❌ Error recording registration:', recordError)
        // Don't throw - registration should succeed even if tracking fails
      }

      // Track user registration
      analytics.userRegistered('email')

      // Don't set loading to false here - let onAuthStateChanged handle it
      // This ensures proper redirect flow
    } catch (error) {
      sessionStorage.removeItem('subtitlebot_registration_in_progress')
      setLoading(false)
      throw error
    }
  }

  const signOut = async () => {
    try {
      sessionStorage.removeItem('subtitlebot_pending_translation')
      sessionStorage.removeItem('subtitlebot.previous.v1')
      sessionStorage.removeItem('subtitlebot.finder.v1')
      sessionStorage.removeItem('subtitlebot.credit-return.v1')
      sessionStorage.removeItem('subtitlebot.checkout-progress.v1')
      sessionStorage.removeItem('subtitlebot.next-file')
    } catch {}

    await import('@/lib/video-recovery').then(m=>m.sweepVideoStorage(true)).catch(()=>{})
    await import('@/lib/draft-transfer').then(m=>m.clearTransfer()).catch(()=>{})
    // Clear demo user from localStorage
    localStorage.removeItem('demoUser')
    setUser(null)
    setLoading(false)

    if (firebaseServices?.isConfigured && firebaseServices.auth) {
      const { signOut: firebaseSignOut } = await import('firebase/auth')
      await firebaseSignOut(firebaseServices.auth)
    }

    // Force redirect to homepage after sign out
    // Use window.location for a clean state reset
    window.location.href = '/'
  }

  const resetPassword = async (email: string) => {
    if (!firebaseServices?.isConfigured || !firebaseServices.auth) {
      throw new Error('Firebase is not configured. Please set up your environment variables.')
    }
    const { sendPasswordResetEmail } = await import('firebase/auth')
    firebaseServices.auth.languageCode = languageTag(pathLocale(window.location.pathname))
    await sendPasswordResetEmail(firebaseServices.auth, email)
  }

  const sendVerificationEmail = async (continueUrl = '/translate') => {
    if (!firebaseServices?.isConfigured || !firebaseServices.auth) {
      throw new Error('Firebase is not configured. Please set up your environment variables.')
    }

    const currentUser = firebaseServices.auth.currentUser
    if (!currentUser) {
      throw new Error('No user is currently signed in.')
    }

    if (currentUser.emailVerified) {
      throw new Error('Email is already verified.')
    }

    const { sendEmailVerification } = await import('firebase/auth')
    firebaseServices.auth.languageCode = languageTag(pathLocale(window.location.pathname))
    await import('@/lib/draft-transfer').then(m=>m.keepForVerification(currentUser.uid,continueUrl)).catch(()=>{})
    await sendEmailVerification(currentUser, {
      url: verificationDestination(continueUrl),
      handleCodeInApp: false
    })
  }

  // Firebase caches emailVerified until the user object is reloaded, so a user who
  // clicked the link in another tab still looks unverified here. Reload, refresh the
  // ID token (the API checks its email_verified claim) and re-render consumers.
  const refreshEmailVerification = async (): Promise<boolean> => {
    const currentUser = firebaseServices?.auth?.currentUser
    if (!currentUser) return false
    try {
      await currentUser.reload()
      if (!currentUser.emailVerified) return false
      await currentUser.getIdToken(true)
      setUserVersion((version) => version + 1)
      return true
    } catch (error) {
      console.warn('Failed to refresh email verification:', error)
      return false
    }
  }

  const signInWithGoogle = async () => {
    if (!firebaseServices?.auth) throw new GoogleFailure('init','unavailable')
    if (googleBusy.current) throw new GoogleFailure('popup','cancelled')
    const {auth,popup} = firebaseServices
    if (typeof navigator!=='undefined' && navigator.onLine===false) throw new GoogleFailure('popup','network')
    let phase:GooglePhase = 'popup'
    let signedIn: FirebaseUser | undefined
    googleBusy.current = true
    setLoading(true)
    try {
      const result = await popup()
      signedIn = result.user
      if (!signedIn?.email) throw new GoogleFailure('profile','account')
      phase = 'profile'
      const {UserService} = await import('@/lib/database')
      const existingUser = await UserService.getUser(signedIn.uid)
      if (auth.currentUser?.uid !== signedIn.uid) throw new GoogleFailure('profile','cancelled')
      if (!existingUser) {
        phase = 'check'
        // Generate browser fingerprint for anti-abuse tracking
        const { getOrGenerateFingerprint } = await import('@/lib/browser-fingerprint')
        const browserFingerprint = await getOrGenerateFingerprint()

        // Check registration with anti-abuse system
        const checkResponse = await fetch('/api/registration/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(15000) : undefined,
          body: JSON.stringify({ browserFingerprint, email: result.user.email })
        })

        let isAllowed = false
        let suspiciousScore = 0
        let duplicateDetected = false

        if (checkResponse.ok) {
          const checkResult = await checkResponse.json()
          isAllowed = Boolean(checkResult.isAllowed)
          suspiciousScore = checkResult.suspiciousScore
          duplicateDetected = checkResult.duplicateIpCount > 0 || checkResult.duplicateFingerprintCount > 0

        } else {
          throw new GoogleFailure('check',checkResponse.status===429?'throttled':'unavailable')
        }
        if (!isAllowed) {
          // A missing Firestore document alone does not establish that
          // this is a new Firebase account.
          const { getAdditionalUserInfo } = await import('firebase/auth')
          if (getAdditionalUserInfo(result)?.isNewUser) await signedIn.delete()
          throw new GoogleFailure('check','denied')
        }
        phase = 'profile'
        if (auth.currentUser?.uid !== signedIn.uid) throw new GoogleFailure('profile','cancelled')
        await UserService.createUser(
          result.user.uid,
          result.user.email!,
          result.user.displayName || undefined,
          {
            creditsBalance: 0,
            registrationTracking: {
              browserFingerprint,
              userAgent: navigator.userAgent,
              suspiciousScore,
              duplicateDetected,
              registrationMethod: 'google'
            }
          }
        )
        await UserService.updateUser(result.user.uid, { emailVerified: signedIn.emailVerified })

        phase = 'record'
        // A temporary analytics write error must not invalidate sign-in.
        // The authenticated credit read already repairs missing records.
        try {
          let acquisition: string | undefined
          try { acquisition=localStorage.getItem('subtitlebot_attribution') || undefined } catch {}
          const recordResponse = await authFetch('/api/registration/record', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userId: result.user.uid,
              email: result.user.email,
              browserFingerprint,
              registrationMethod: 'google',
              acquisition
            })
          })

          if (!recordResponse.ok) track('google_record_error',{phase:'record', reason:'unavailable'})
        } catch { track('google_record_error',{phase:'record',reason:'network'}) }
        analytics.userRegistered('google')
      } else {
        // A missing Google photo/name must not send undefined to Firestore.
        await UserService.updateUser(signedIn.uid,googleProfileUpdate(signedIn))
        analytics.userLoggedIn('google')
      }
      if (auth.currentUser?.uid !== signedIn.uid) throw new GoogleFailure('profile','cancelled')
      setUser(signedIn)
    } catch (error) {
      if (signedIn && auth.currentUser?.uid === signedIn.uid) {
        try { await auth.signOut() } catch { /* Keep incomplete profiles out of the UI. */ }
      }
      setUser(null)
      throw googleFailure(error,phase)
    } finally {
      googleBusy.current=false
      setLoading(false)
    }
  }

  return {
    user,
    loading,
    signIn,
    signUp,
    signOut,
    resetPassword,
    signInWithGoogle,
    sendVerificationEmail,
    refreshEmailVerification,
  }
}



// Helper function to get user profile
export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  try {
    const [{ db }, { doc, getDoc }] = await Promise.all([
      import('@/lib/firebase-db'),
      import('firebase/firestore'),
    ])
    if (!db) return null

    const userRef = doc(db, 'users', uid)
    const userSnap = await getDoc(userRef)

    if (userSnap.exists()) {
      return { uid, ...userSnap.data() } as UserProfile
    }

    return null
  } catch (error) {
    console.error('Failed to get user profile:', error)
    return null
  }
}

export { AuthContext }
