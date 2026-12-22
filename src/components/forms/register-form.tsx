'use client'
import { googleFailure, googleHint } from '@/lib/google-auth'
import { PendingFile } from './pending-file'
import { useSite } from '@/i18n/client'

import { track } from '@/lib/traffic/client'
import { useState, useEffect, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { useAuth } from '@/hooks/useAuth'
import { Chrome, Loader2, AlertCircle, Mail } from 'lucide-react'
import { currentRedirect } from '@/lib/safe-redirect'
import { analytics } from '@/lib/analytics'

const createRegisterSchema = (locale: 'en' | 'cs', tr: (key: string) => string) => {
  const messages = {
    en: {
      invalidEmail: 'Invalid email address',
      passwordMin: 'Password must be at least 6 characters',
      passwordsDontMatch: "Passwords don't match"
    },
    cs: {
      invalidEmail: 'Neplatná emailová adresa',
      passwordMin: 'Heslo musí mít alespoň 6 znaků',
      passwordsDontMatch: 'Hesla se neshodují'
    }
  }

  const m = messages[locale]

  return z.object({
    email: z.string().email(tr(m.invalidEmail)),
    password: z.string().min(6, tr(m.passwordMin)),
    confirmPassword: z.string(),
  }).refine((data) => data.password === data.confirmPassword, {
    message: tr(m.passwordsDontMatch),
    path: ["confirmPassword"],
  })
}

type RegisterFormData = z.infer<ReturnType<typeof createRegisterSchema>>

interface RegisterFormProps {
  inline?: { change:()=>void; back:string; onAttempt:()=>void }
  locale?: 'en' | 'cs'
}

export function RegisterForm({ locale = 'en', inline }: RegisterFormProps) {
  const { tr, localPath } = useSite()

  const [isLoading, setIsLoading] = useState(false)
  const [suggestEmail,setSuggestEmail] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const { signUp, signInWithGoogle, user, loading:authLoading } = useAuth()
  const router = useRouter()
  const interacted = useRef(false)
  const formStarted = (method: 'email' | 'google') => {
    if (interacted.current) return
    interacted.current = true
    track('signup_form_start', { method })
  }
  const [returnPath, setReturnPath] = useState('/translate')
  useEffect(() => { setReturnPath(currentRedirect('/translate')) }, [])

  // Localized texts
  const texts = {
    en: {
      title: tr("Create Account"),
      description: tr('Choose one free trial per account. Download a 5-minute subtitle translation or generate subtitles for one video with translation. Full subtitle files use credits.'),
      email: tr("Email"),
      password: tr("Password"),
      confirmPassword: tr("Confirm Password"),
      createAccount: tr("Create Account"),
      signUpWithGoogle: tr("Sign up with Google"),
      googleHint: tr("Fastest: start translating right away, no email verification"),
      orEmail: tr("Or continue with email"),
      alreadyHaveAccount: tr("Already have an account?"),
      signIn: tr("Sign in"),
      accountCreated: tr("Account Created!"),
      accountCreatedDesc: tr("Your account has been created successfully. Please check your email to verify your account before you can start translating."),
      verificationSent: tr("Verification email sent!"),
      checkInbox: tr("Please check your inbox and click the verification link."),
      invalidEmail: tr("Invalid email address"),
      passwordMin: tr("Password must be at least 6 characters"),
      passwordsDontMatch: tr("Passwords don't match")
    },
    cs: {
      title: 'Vytvořit účet',
      description: tr('Choose one free trial per account. Download a 5-minute subtitle translation or generate subtitles for one video with translation. Full subtitle files use credits.'),
      email: 'Email',
      password: 'Heslo',
      confirmPassword: 'Potvrdit heslo',
      createAccount: 'Vytvořit účet',
      signUpWithGoogle: 'Registrovat se přes Google',
      googleHint: 'S Googlem můžete pokračovat bez dalšího ověřování e-mailu.',
      orEmail: 'Nebo použijte e-mail',
      alreadyHaveAccount: 'Už máte účet?',
      signIn: 'Přihlásit se',
      accountCreated: 'Účet vytvořen',
      accountCreatedDesc: 'Váš účet byl úspěšně vytvořen. Prosím zkontrolujte svůj email a ověřte účet před začátkem překládání.',
      verificationSent: 'Ověřovací email odeslán!',
      checkInbox: 'Prosím zkontrolujte svou schránku a klikněte na ověřovací odkaz.',
      invalidEmail: 'Neplatná emailová adresa',
      passwordMin: 'Heslo musí mít alespoň 6 znaků',
      passwordsDontMatch: 'Hesla se neshodují'
    }
  }

  const t = texts[locale]

  // Redirect to dashboard if already logged in and reset loading state
  useEffect(() => {
    if (!inline && user && !isLoading && !success) {
      setIsLoading(false) // Reset loading state when user is authenticated
      router.push(localPath(currentRedirect(locale === 'cs' ? '/cs/dashboard' : '/dashboard')))
    }
  }, [user, router, locale, isLoading, success])

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(createRegisterSchema(locale, tr)),
  })

  const onSubmit = async (data: RegisterFormData) => {
    setIsLoading(true)
    setError(null)
    setSuggestEmail(false)

    try {
      inline?.onAttempt()
      formStarted('email')
      analytics.signUpStarted('email')
      const redirectPath = inline?.back || currentRedirect(localPath(locale === 'cs' ? '/cs/translate' : '/translate'))
      await signUp(data.email, data.password, redirectPath)
      if (inline) return
      setSuccess(true)
      // Redirect to email verification page after successful registration
      setTimeout(() => router.push(localPath(`/verify-email?redirect=${encodeURIComponent(redirectPath)}`)), 2000)
    } catch (error: any) {
      track('signup_error', { method: 'email', reason: 'failed' })
      console.error('Registration error:', error)

      // Handle specific Firebase auth errors
      let errorMessage = tr("Failed to create account")
      if (error.code === 'auth/email-already-in-use') {
        errorMessage = tr("This email is already registered. Please sign in instead or use a different email.")
      } else if (error.code === 'auth/weak-password') {
        errorMessage = tr("Password is too weak. Please use at least 6 characters.")
      } else if (error.code === 'auth/invalid-email') {
        errorMessage = tr("Please enter a valid email address.")
      } else if (error.message) {
        errorMessage = error.message
      }

      setError(errorMessage)
    } finally {
      setIsLoading(false)
    }
  }

  const handleGoogleSignUp = async () => {
    if (isLoading || authLoading) return
    setIsLoading(true)
    setSuggestEmail(false)
    setError(null)
    try {
      inline?.onAttempt()
      formStarted('google')
      analytics.signUpStarted('google')
      await signInWithGoogle()
    } catch (error) {
      const { phase,reason } = googleFailure(error)
      track('signup_error',{method:'google',phase,reason})
      setSuggestEmail(reason !== 'denied' && reason !== 'throttled')
      setError(googleHint(reason,tr))
    } finally { setIsLoading(false) }
  }

  if (success) {
    return (
      <Card className="sb-auth-panel w-full max-w-md mx-auto">
        <CardHeader>
          <CardTitle>{t.accountCreated}</CardTitle>
          <CardDescription>
            {t.accountCreatedDesc}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="bg-blue-50 border border-blue-200 rounded-md p-4">
            <div className="flex">
              <div className="flex-shrink-0">
                <Mail className="h-5 w-5 text-blue-400" />
              </div>
              <div className="ml-3">
                <p className="text-sm font-medium text-blue-800">
                  {t.verificationSent}
                </p>
                <p className="mt-1 text-sm text-blue-700">
                  {t.checkInbox}
                </p>
              </div>
            </div>
          </div>
          <Button asChild className="w-full">
            <Link href={localPath(`/verify-email?redirect=${encodeURIComponent(returnPath)}`)}>{tr("Continue to Email Verification")}</Link>
          </Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className={inline?'sb-auth-panel gen-embedded w-full max-w-md mx-auto':'sb-auth-panel w-full max-w-md mx-auto'}>
      {!inline && <CardHeader>
        <h1>{t.title}</h1>
        <CardDescription>
          {t.description}
        </CardDescription>
      </CardHeader>}
      <CardContent className="space-y-6">
        {!inline && <PendingFile />}
        {/* Google Sign-up Button: the primary path, it needs no email verification */}
        <div className="space-y-1.5">
          <Button
            type="button"
            className="w-full"
            size="lg"
            onClick={handleGoogleSignUp}
            disabled={isLoading || authLoading}
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Chrome className="h-4 w-4 mr-2" />
            )}
            {t.signUpWithGoogle}
          </Button>
          {!inline && <p className="text-center text-xs text-muted-foreground">{t.googleHint}</p>}
        </div>

        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <Separator className="w-full" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-white dark:bg-background px-2 text-gray-500 dark:text-muted-foreground">{t.orEmail}</span>
          </div>
        </div>

        {/* Error Message */}
        {error && (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 p-3 rounded-md">
            <AlertCircle className="h-4 w-4" />
            <div className="text-sm">
              {error}
              {error.includes('already registered') && (
                <div className="mt-2">
                  {inline ? <button type="button" onClick={inline.change} className="font-semibold underline">{t.signIn}</button> :
                    <Link href={localPath(`/login?redirect=${encodeURIComponent(returnPath)}`)} className="text-primary hover:underline font-medium">{tr("Go to Sign In →")}</Link>}
                </div>
              )}
            </div>
          </div>
        )}

        {suggestEmail && <button type="button" className="min-h-11 text-sm font-semibold text-primary underline"
          onClick={()=>{track('google_email_fallback',{step:'register'});document.getElementById('email')?.focus()}}>
          {tr('Continue with email')}
        </button>}
        <form onInputCapture={() => formStarted('email')}
          onSubmit={handleSubmit(onSubmit, () => track('signup_error', { method: 'email', reason: 'validation' }))} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="email" className="text-sm font-medium">
              {t.email}
            </label>
            <Input
              id="email" autoComplete="email" inputMode="email" autoCapitalize="none"
              type="email"
              placeholder={locale === 'cs' ? 'Zadejte váš email' : tr("Enter your email")}
              {...register('email')}
              disabled={isLoading}
            />
            {errors.email && (
              <p className="text-sm text-red-600">{errors.email.message}</p>
            )}
          </div>

          <div className="space-y-2">
            <label htmlFor="password" className="text-sm font-medium">
              {t.password}
            </label>
            <Input
              id="password" autoComplete="new-password"
              type="password"
              placeholder={locale === 'cs' ? 'Vytvořte heslo' : tr("Create a password")}
              {...register('password')}
              disabled={isLoading}
            />
            {errors.password && (
              <p className="text-sm text-red-600">{errors.password.message}</p>
            )}
          </div>

          <div className="space-y-2">
            <label htmlFor="confirmPassword" className="text-sm font-medium">
              {t.confirmPassword}
            </label>
            <Input
              id="confirmPassword" autoComplete="new-password"
              type="password"
              placeholder={locale === 'cs' ? 'Potvrďte heslo' : tr("Confirm your password")}
              {...register('confirmPassword')}
              disabled={isLoading}
            />
            {errors.confirmPassword && (
              <p className="text-sm text-red-600">{errors.confirmPassword.message}</p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={isLoading}>
            {isLoading
              ? (locale === 'cs' ? 'Vytvářím účet...' : tr("Creating account..."))
              : t.createAccount
            }
          </Button>

          <p className="text-center text-sm text-gray-600">
            {t.alreadyHaveAccount}{' '}
            {inline ? <button type="button" onClick={inline.change} disabled={isLoading} className="font-medium text-primary underline">{t.signIn}</button> :
              <Link href={localPath(`${locale === 'cs' ? '/cs/login' : '/login'}?redirect=${encodeURIComponent(returnPath)}`)} className="text-primary hover:underline">{t.signIn}</Link>}
          </p>
        </form>
      </CardContent>
    </Card>
  )
}
