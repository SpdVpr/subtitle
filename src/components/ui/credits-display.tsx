'use client'
import { transcriptionRate } from '@/lib/generation'
import { useSite } from '@/i18n/client'

import { authFetch } from '@/lib/auth-fetch'
import { useState, useEffect } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Coins, Plus, Info } from 'lucide-react'
import Link from 'next/link'

interface CreditsDisplayProps {
  showBuyButton?: boolean
  className?: string
  onRefresh?: (refreshFn: () => void) => void
}

export function CreditsDisplay({ showBuyButton = true, className = '', onRefresh }: CreditsDisplayProps) {
  const { tr, localPath, uiLocale } = useSite()

  const { user } = useAuth()
  const [credits, setCredits] = useState<number | null>(null)
  const [freeTranslationAvailable, setFreeTranslationAvailable] = useState(false)
  const [loading, setLoading] = useState(true)

  const fetchCredits = async () => {
    if (!user) {
      setLoading(false)
      return
    }

    try {
      const response = await authFetch(`/api/user/credits?userId=${user.uid}`)
      if (response.ok) {
        const data = await response.json()
        setCredits(data.credits || 0)
        setFreeTranslationAvailable(Boolean(data.freeTranslationAvailable))
      } else {
        console.error('Failed to fetch credits:', response.status)
        setCredits(0)
      }
    } catch (error) {
      console.error('Failed to fetch credits:', error)
      setCredits(0)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    // Only fetch credits if user exists and we don't already have credits
    if (user && credits === null) {
      fetchCredits()
    }
  }, [user, credits])

  // Expose refresh function to parent
  useEffect(() => {
    if (onRefresh) {
      onRefresh(fetchCredits)
    }
  }, [onRefresh])

  // Listen for global credit refresh events
  useEffect(() => {
    const handleRefreshCredits = () => {
      console.log('🔄 Credits refresh triggered in CreditsDisplay')
      fetchCredits()
    }

    window.addEventListener('refreshCredits', handleRefreshCredits)

    return () => {
      window.removeEventListener('refreshCredits', handleRefreshCredits)
    }
  }, [])

  if (!user || loading) {
    return (
      <div className={`flex items-center space-x-2 ${className}`}>
        <div className="w-4 h-4 bg-gray-200 dark:bg-muted rounded animate-pulse" />
        <div className="w-16 h-4 bg-gray-200 dark:bg-muted rounded animate-pulse" />
      </div>
    )
  }

  const creditsValue = Number(credits) || 0
  const isLowCredits = creditsValue < 5

  return (
    <div className={`flex items-center space-x-2 ${className}`}>
      <div className={`flex items-center space-x-1 px-2 py-1 rounded-full text-sm font-medium ${isLowCredits
          ? 'bg-destructive/10 text-destructive'
          : 'bg-primary/10 text-primary'
        }`}>
        <Coins className="w-4 h-4" />
        <span>{creditsValue.toLocaleString(uiLocale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>
      </div>

      {freeTranslationAvailable && (
        <div className="rounded-full bg-green-100 px-2 py-1 text-sm font-medium text-green-800 dark:bg-green-900/30 dark:text-green-300">
          {tr('5 minutes free · Full files use credits')}
        </div>
      )}

      {showBuyButton && (
        <Button size="sm" variant="outline" asChild>
          <Link href={localPath("/buy-credits")}>
            <Plus className="w-3 h-3 mr-1" />
            {tr("Buy")}
          </Link>
        </Button>
      )}
    </div>
  )
}

export function CreditsCard() {
  const { tr, localPath, uiLocale } = useSite()

  const { user } = useAuth()
  const [credits, setCredits] = useState<number | null>(null)
  const [totalPurchased, setTotalPurchased] = useState<number>(0)
  const [freeTranslationAvailable, setFreeTranslationAvailable] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchCredits = async () => {
      if (!user) {
        setLoading(false)
        return
      }

      try {
        const response = await authFetch(`/api/user/credits?userId=${user.uid}`)
        if (response.ok) {
          const data = await response.json()
          setCredits(data.credits || 0)
          setTotalPurchased(data.totalPurchased || 0)
          setFreeTranslationAvailable(Boolean(data.freeTranslationAvailable))
        } else {
          console.error('Failed to fetch credits:', response.status)
          setCredits(0)
        }
      } catch (error) {
        console.error('Failed to fetch credits:', error)
        setCredits(0)
      } finally {
        setLoading(false)
      }
    }

    fetchCredits()
  }, [user])

  if (!user) return null

  const creditsValue = credits || 0
  const isLowCredits = creditsValue < 5

  return (
    <Card className="w-full">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center space-x-2">
          <Coins className="w-5 h-5 text-blue-600 dark:text-primary" />
          <span>{tr("Credits Balance")}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <div className="space-y-2">
            <div className="w-24 h-8 bg-gray-200 dark:bg-muted rounded animate-pulse" />
            <div className="w-32 h-4 bg-gray-200 dark:bg-muted rounded animate-pulse" />
          </div>
        ) : (
          <>
            <div className="flex items-baseline space-x-2">
              <span className={`text-3xl font-bold ${isLowCredits ? 'text-red-600 dark:text-red-400' : 'text-blue-600 dark:text-primary'}`}>
                {creditsValue.toLocaleString(uiLocale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
              </span>
              <span className="text-gray-500 dark:text-muted-foreground">{tr("credits")}</span>
            </div>

            {freeTranslationAvailable && (
              <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900 dark:border-green-800/40 dark:bg-green-950/30 dark:text-green-200">
                {tr('Choose one free trial per account. Download a 5-minute subtitle translation or generate subtitles for one video with translation. Full subtitle files use credits.')}
              </div>
            )}

            {isLowCredits && !freeTranslationAvailable && (
              <div className="flex items-center space-x-2 text-destructive bg-destructive/10 p-2 rounded">
                <Info className="w-4 h-4" />
                <span className="text-sm">{tr("Low credits - consider buying more")}</span>
              </div>
            )}

            {totalPurchased > 0 && (
              <div className="text-sm text-muted-foreground">
                {tr("Lifetime credited:")} {totalPurchased.toLocaleString(uiLocale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
              </div>
            )}

            <div className="space-y-2">
              <Button asChild className="w-full">
                <Link href={localPath("/buy-credits")}>
                  <Plus className="w-4 h-4 mr-2" />
                  {tr("Buy More Credits")}
                </Link>
              </Button>

              <div className="text-xs text-muted-foreground space-y-1">
                <div>{tr("• Standard: 0.5 credits per 20 subtitles")}</div>
                <div>{tr("• Premium: 1.5 credits per 20 subtitles")}</div>
                <div>• {tr('Audio transcription')} · {transcriptionRate(uiLocale,tr)}</div>
                <div>{tr("• Includes context research & cultural adaptation")}</div>
                <div>{tr("• Credit packages start at $0.008 per credit")}</div>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
