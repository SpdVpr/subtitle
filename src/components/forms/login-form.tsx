'use client'
import { googleFailure, googleHint } from '@/lib/google-auth'
import { track } from '@/lib/traffic/client'
import { PendingFile } from './pending-file'
import { useSite } from '@/i18n/client'

import { useState, useEffect } from 'react'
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
import { Chrome, Loader2, AlertCircle } from 'lucide-react'
import { currentRedirect } from '@/lib/safe-redirect'

const createLoginSchema = (locale: 'en' | 'cs', tr: (key: string) => string) => {
  const messages = {
    en: {
      invalidEmail: 'Invalid email address',
      passwordMin: 'Password must be at least 6 characters'
    },
    cs: {
      invalidEmail: 'Neplatná emailová adresa',
      passwordMin: 'Heslo musí mít alespoň 6 znaků'
    }
  }

  const m = messages[locale]

  return z.object({
    email: z.string().email(tr(m.invalidEmail)),
    password: z.string().min(6, tr(m.passwordMin)),
  })
}

type LoginFormData = z.infer<ReturnType<typeof createLoginSchema>>

interface LoginFormProps {
  inline?: { change:()=>void; back:string; onAttempt:()=>void }
  locale?: 'en' | 'cs'
}

export function LoginForm({ locale = 'en', inline }: LoginFormProps) {
  const { tr, localPath } = useSite()

  const [isLoading, setIsLoading] = useState(false)
  const [suggestEmail,setSuggestEmail] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { signIn, signInWithGoogle, user, loading:authLoading } = useAuth()
  const router = useRouter()
  const [returnPath, setReturnPath] = useState('/translate')
  useEffect(() => { setReturnPath(currentRedirect('/translate')) }, [])

  // Localized texts
  const texts = {
    en: {
      title: tr("Welcome Back"),
      description: tr("Sign in to your account to continue translating"),
      email: tr("Email"),
      password: tr("Password"),
      signIn: tr("Sign In"),
      signInWithGoogle: tr("Continue with Google"),
      dontHaveAccount: tr("Don't have an account?"),
      signUp: tr("Sign up"),
      signingIn: tr("Signing in..."),
      forgotPassword: tr("Forgot your password?"),
      resetPassword: tr("Reset password")
    },
    cs: {
      title: 'Vítejte zpět',
      description: 'Přihlaste se do svého účtu a pokračujte v překládání',
      email: 'Email',
      password: 'Heslo',
      signIn: 'Přihlásit se',
      signInWithGoogle: 'Pokračovat přes Google',
      dontHaveAccount: 'Nemáte účet?',
      signUp: 'Registrovat se',
      signingIn: 'Přihlašuji...',
      forgotPassword: 'Zapomněli jste heslo?',
      resetPassword: 'Obnovit heslo'
    }
  }

  const t = texts[locale]

  // Redirect to dashboard if already logged in and reset loading state
  useEffect(() => {
    if (!inline && user && !isLoading) {
      router.push(localPath(currentRedirect(locale === 'cs' ? '/cs/dashboard' : '/dashboard')))
    }
  }, [user, router, locale, isLoading])

  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
  } = useForm<LoginFormData>({
    resolver: zodResolver(createLoginSchema(locale, tr)),
  })

  const onSubmit = async (data: LoginFormData) => {
    setIsLoading(true)
    setError(null)
    setSuggestEmail(false)

    try {
      inline?.onAttempt()
      await signIn(data.email, data.password)
    } catch (error: any) {
      console.error('Login error:', error)

      // Handle specific Firebase auth errors
      let errorMessage = tr("Failed to sign in")
      if (error.code === 'auth/user-not-found') {
        errorMessage = tr("No account found with this email. Please register first.")
      } else if (error.code === 'auth/wrong-password') {
        errorMessage = tr("Incorrect password. Please try again.")
      } else if (error.code === 'auth/invalid-email') {
        errorMessage = tr("Please enter a valid email address.")
      } else if (error.code === 'auth/user-disabled') {
        errorMessage = tr("This account has been disabled. Please contact support.")
      } else if (error.code === 'auth/too-many-requests') {
        errorMessage = tr("Too many failed attempts. Please try again later.")
      } else if (error.message) {
        errorMessage = error.message
      }

      setError(errorMessage)
    } finally {
      setIsLoading(false)
    }
  }

  const handleGoogleSignIn = async () => {
    if (isLoading || authLoading) return
    setIsLoading(true)
    setSuggestEmail(false)
    setError(null)
    try {
      inline?.onAttempt()
      track('google_login_start')
      await signInWithGoogle()
    } catch (error) {
      const { phase,reason } = googleFailure(error)
      track('google_login_error',{method:'google',phase,reason})
      setSuggestEmail(reason !== 'denied' && reason !== 'throttled')
      setError(googleHint(reason,tr))
    } finally { setIsLoading(false) }
  }

  const quickLogin = async (email: string, password: string) => {
    setValue('email', email)
    setValue('password', password)
    await onSubmit({ email, password })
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
        {/* Google Sign-in Button */}
        <Button
          type="button"
          className="w-full"
          size="lg"
          onClick={handleGoogleSignIn}
          disabled={isLoading || authLoading}
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <Chrome className="h-4 w-4 mr-2" />
          )}
          {t.signInWithGoogle}
        </Button>

        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <Separator className="w-full" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-white px-2 text-gray-500">
              {locale === 'cs' ? 'Nebo pokračujte s emailem' : tr("Or continue with email")}
            </span>
          </div>
        </div>

        {/* Error Message */}
        {error && (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-red-600 bg-red-50 p-3 rounded-md">
            <AlertCircle className="h-4 w-4" />
            <span className="text-sm">{error}</span>
          </div>
        )}

        {suggestEmail && <button type="button" className="min-h-11 text-sm font-semibold text-primary underline"
          onClick={()=>{track('google_email_fallback',{step:'login'});document.getElementById('email')?.focus()}}>
          {tr('Continue with email')}
        </button>}
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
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
              id="password" autoComplete="current-password"
              type="password"
              placeholder={locale === 'cs' ? 'Zadejte heslo' : tr("Enter your password")}
              {...register('password')}
              disabled={isLoading}
            />
            {errors.password && (
              <p className="text-sm text-red-600">{errors.password.message}</p>
            )}
          </div>

          {error && (
            <div className="p-3 text-sm text-red-600 bg-red-50 border border-red-200 rounded-md">
              {error}
            </div>
          )}

          <Button type="submit" className="w-full" disabled={isLoading}>
            {isLoading ? t.signingIn : t.signIn}
          </Button>

          <div className="text-center space-y-2">
            <Link
              target={inline?'_blank':undefined} rel={inline?'noopener':undefined}
              href={localPath(locale === 'cs' ? '/cs/forgot-password' : '/forgot-password')}
              className="text-sm text-primary hover:underline"
            >
              {t.forgotPassword}
            </Link>
            <p className="text-sm text-gray-600">
              {t.dontHaveAccount}{' '}
              {inline ? <button type="button" onClick={inline.change} disabled={isLoading} className="font-medium text-primary underline">{t.signUp}</button> :
                <Link href={localPath(`${locale === 'cs' ? '/cs/register' : '/register'}?redirect=${encodeURIComponent(returnPath)}`)} className="text-primary hover:underline">{t.signUp}</Link>}
            </p>
          </div>
        </form>
      </CardContent>

    </Card>
  )
}
