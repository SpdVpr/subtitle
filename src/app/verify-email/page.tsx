'use client'
import { useSite } from '@/i18n/client'

import { useState, useRef, useEffect, Suspense } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/hooks/useAuth'
import { EmailVerificationService } from '@/lib/email-verification'
import { safeInternalRedirect } from '@/lib/safe-redirect'
import { analytics } from '@/lib/analytics'
import { 
  CheckCircle, 
  XCircle, 
  Mail, 
  Loader2,
  ArrowLeft
} from 'lucide-react'

function VerifyEmailPageInner() {
  const { tr, localPath } = useSite()

  const { user, sendVerificationEmail, refreshEmailVerification } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [status, setStatus] = useState<'loading' | 'success' | 'error' | 'pending'>('loading')
  const [message, setMessage] = useState('')
  const [isResending, setIsResending] = useState(false)
  const [isChecking, setIsChecking] = useState(false)

  const consumed = useRef('')
  const finishing = useRef(false)
  const destination = () => {
    const back=new URL(safeInternalRedirect(searchParams.get('redirect'),'/translate'),location.origin)
    if (back.searchParams.has('selection')) back.searchParams.set('verifiedReturn','1')
    const fallback=localPath(back.pathname+back.search+back.hash)
    try {
      const raw=searchParams.get('continueUrl')
      if (!raw) return fallback
      const url = new URL(raw,location.origin)
      if (url.origin!==location.origin) return fallback
      return localPath(safeInternalRedirect(url.pathname+url.search+url.hash,fallback))
    } catch { return fallback }
  }

  const finishVerified = (uid: string) => {
    if(finishing.current) return
    finishing.current=true
    setStatus('success')
    setMessage(tr("Your email has been verified successfully!"))
    import('@/lib/database').then(({ UserService }) =>
      UserService.updateUser(uid, { emailVerified: true } as any)
    ).catch(console.warn)
    setTimeout(() => {
      window.location.replace(destination())
    }, 800)
  }

  useEffect(() => {
    const actionCode = searchParams.get('oobCode')


    if (actionCode) {
      // Verify email with action code
      if(consumed.current===actionCode) return
      consumed.current=actionCode
      void verifyEmailWithCode(actionCode)
    } else {
      // Just show verification status
      if (user?.emailVerified) {
        finishVerified(user.uid)
      } else {
        setStatus('pending')
        setMessage(tr("Check your email for a verification link"))
      }
    }
  }, [searchParams, user])

  // The link in the email is usually opened in another tab, which does not update
  // this one. Re-check whenever the user comes back here and every few seconds.
  useEffect(() => {
    if (status !== 'pending' || !user) return
    let cancelled = false
    let pendingCheck=false
    const check = async () => {
      if (cancelled || pendingCheck || document.visibilityState === 'hidden') return
      pendingCheck=true
      const verified=await refreshEmailVerification()
      pendingCheck=false
      if (verified && !cancelled) {
        analytics.emailVerified('email_link_other_tab')
        finishVerified(user.uid)
      }
    }
    const interval = window.setInterval(check, 5000)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      cancelled = true
      window.clearInterval(interval)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [status, user])

  const handleCheckVerified = async () => {
    if (!user) return
    setIsChecking(true)
    try {
      if (await refreshEmailVerification()) {
        analytics.emailVerified('email_link_other_tab')
        finishVerified(user.uid)
      } else {
        setMessage(tr("Not verified yet. Open the link in the email we sent, then come back to this tab."))
      }
    } finally {
      setIsChecking(false)
    }
  }

  const verifyEmailWithCode = async (actionCode: string) => {
    try {
      await EmailVerificationService.verifyEmail(actionCode)
      setStatus('success')
      setMessage(tr("Your email has been verified successfully!"))
      analytics.emailVerified('email_link')

      setTimeout(()=>window.location.replace(destination()),800)
    } catch (error) {
      setStatus('error')
      setMessage(error instanceof Error ? error.message : tr("Failed to verify email"))
    }
  }

  const handleResendVerification = async () => {
    if (!user) return

    setIsResending(true)
    try {
      await sendVerificationEmail(destination())
      setMessage(tr("Verification email sent! Check your inbox."))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : tr("Failed to send verification email"))
    } finally {
      setIsResending(false)
    }
  }

  const getStatusIcon = () => {
    switch (status) {
      case 'loading':
        return <Loader2 className="h-12 w-12 text-blue-500 animate-spin" />
      case 'success':
        return <CheckCircle className="h-12 w-12 text-green-500" />
      case 'error':
        return <XCircle className="h-12 w-12 text-red-500" />
      case 'pending':
        return <Mail className="h-12 w-12 text-blue-500" />
      default:
        return null
    }
  }

  const getStatusColor = () => {
    switch (status) {
      case 'success':
        return 'text-green-600 dark:text-green-400'
      case 'error':
        return 'text-red-600 dark:text-red-400'
      default:
        return 'text-gray-600 dark:text-muted-foreground'
    }
  }

  return (
    <>
      <div className="py-8">
        <div className="sb-verify container mx-auto px-4 sm:px-6 lg:px-8 max-w-lg">
        <Card>
          <CardHeader className="text-center">
            <div className="flex justify-center mb-4">
              {getStatusIcon()}
            </div>
            <CardTitle className="text-2xl">
              {status === 'success' && tr("Email Verified!")}
              {status === 'error' && tr("Verification Failed")}
              {status === 'loading' && tr("Verifying Email...")}
              {status === 'pending' && tr("Verify Your Email")}
            </CardTitle>
            <CardDescription className={getStatusColor()}>
              {message}
            </CardDescription>
          </CardHeader>
          
          <CardContent className="space-y-4">
            {status === 'pending' && user && (
              <div className="space-y-4">
                <div className="text-center">
                  <p className="text-sm text-gray-600 dark:text-muted-foreground mb-4">
                    {tr("We sent a verification link to:")}
                  </p>
                  <p className="font-medium text-gray-900 dark:text-foreground">{user.email}</p>
                </div>

                <Button
                  onClick={handleCheckVerified}
                  disabled={isChecking}
                  className="w-full"
                >
                  {isChecking ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      {tr("Checking...")}
                    </>
                  ) : (
                    <>
                      <CheckCircle className="h-4 w-4 mr-2" />
                      {tr("I've verified my email, continue")}
                    </>
                  )}
                </Button>
                <p className="text-xs text-center text-gray-500 dark:text-muted-foreground">
                  {tr("This page continues automatically once your email is verified.")}
                </p>

                <div className="text-center">
                  <p className="text-sm text-gray-600 dark:text-muted-foreground mb-4">
                    {tr("Didn't receive the email? Check your spam folder or request a new one.")}
                  </p>
                  
                  <Button 
                    onClick={handleResendVerification}
                    disabled={isResending}
                    variant="outline"
                    className="w-full"
                  >
                    {isResending ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        {tr("Sending...")}
                      </>
                    ) : (
                      <>
                        <Mail className="h-4 w-4 mr-2" />
                        {tr("Resend Verification Email")}
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )}

            {status === 'success' && (
              <div className="text-center">
                <p className="text-sm text-gray-600 dark:text-muted-foreground mb-4">
                  {tr("Taking you back to your translation...")}
                </p>
                <Button
                  onClick={() => window.location.replace(destination())}
                  className="w-full"
                >
                  {tr("Continue now")}
                </Button>
              </div>
            )}

            {status === 'error' && (
              <div className="space-y-4">
                <div className="text-center">
                  <p className="text-sm text-gray-600 dark:text-muted-foreground mb-4">
                    {tr("The verification link may be expired or invalid.")}
                  </p>
                </div>
                
                {user && (
                  <Button 
                    onClick={handleResendVerification}
                    disabled={isResending}
                    className="w-full"
                  >
                    {isResending ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        {tr("Sending...")}
                      </>
                    ) : (
                      <>
                        <Mail className="h-4 w-4 mr-2" />
                        {tr("Send New Verification Email")}
                      </>
                    )}
                  </Button>
                )}
                
                <Button 
                  variant="outline" 
                  onClick={() => router.push(localPath('/dashboard'))}
                  className="w-full"
                >
                  <ArrowLeft className="h-4 w-4 mr-2" />
                  {tr("Back to Dashboard")}
                </Button>
              </div>
            )}

            {!user && status === 'pending' && (
              <div className="text-center">
                <p className="text-sm text-gray-600 mb-4">
                  {tr("Please log in to verify your email address.")}
                </p>
                <Button onClick={() => router.push(localPath('/login?redirect='+encodeURIComponent(destination())))} className="w-full">
                  {tr("Log In")}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
        </div>
      </div>
    </>
  )
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <VerifyEmailPageInner />
    </Suspense>
  )
}
