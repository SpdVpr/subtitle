'use client'
import { useSite } from '@/i18n/client'

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/hooks/useAuth'

const forgotPasswordSchema = (tr: (text: string) => string) => z.object({
  email: z.string().email(tr('Invalid email address')),
})

type ForgotPasswordFormData = z.infer<ReturnType<typeof forgotPasswordSchema>>

export function ForgotPasswordForm() {
  const { tr, localPath } = useSite()

  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const { resetPassword } = useAuth()

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordFormData>({
    resolver: zodResolver(forgotPasswordSchema(tr)),
  })

  const onSubmit = async (data: ForgotPasswordFormData) => {
    setIsLoading(true)
    setError(null)

    try {
      await resetPassword(data.email)
      setSuccess(true)
    } catch (error: any) {
      setError(error.message || tr("Failed to send reset email"))
    } finally {
      setIsLoading(false)
    }
  }

  if (success) {
    return (
      <Card className="w-full max-w-md mx-auto">
        <CardHeader>
          <CardTitle>{tr("Check Your Email")}</CardTitle>
          <CardDescription>
            {tr("We've sent a password reset link to your email address.")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild className="w-full">
            <Link href={localPath("/login")}>{tr("Back to Sign In")}</Link>
          </Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="w-full max-w-md mx-auto">
      <CardHeader>
        <CardTitle>{tr("Reset Password")}</CardTitle>
        <CardDescription>
          {tr("Enter your email address and we'll send you a link to reset your password")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="email" className="text-sm font-medium">
              {tr("Email")}
            </label>
            <Input
              id="email"
              type="email"
              placeholder={tr("Enter your email")}
              {...register('email')}
              disabled={isLoading}
            />
            {errors.email && (
              <p className="text-sm text-red-600">{errors.email.message}</p>
            )}
          </div>

          {error && (
            <div className="p-3 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/30 rounded-md">
              {error}
            </div>
          )}

          <Button type="submit" className="w-full" disabled={isLoading}>
            {isLoading ? tr("Sending...") : tr("Send Reset Link")}
          </Button>

          <p className="text-center text-sm text-gray-600 dark:text-muted-foreground">
            {tr("Remember your password?")}{' '}
            <Link href={localPath("/login")} className="text-blue-600 dark:text-blue-400 hover:underline">
              {tr("Sign in")}
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  )
}
