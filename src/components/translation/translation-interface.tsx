'use client'


import { authFetch } from '@/lib/auth-fetch'
import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'
import { useTranslationProgress } from '@/hooks/use-translation-progress'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { FileUpload } from './file-upload'
import { LanguageSelector } from './language-selector'
import { ContextualTranslationProgress } from './contextual-translation-progress'
import { ErrorBoundary } from '../common/ErrorBoundary'
import { SubtitleProcessor } from '@/lib/subtitle-processor'
import { TranslationResult } from '@/types/subtitle'
import { CreditsDisplay } from '@/components/ui/credits-display'
import { TranslationJobService } from '@/lib/database'
import { Download, Crown, AlertCircle, Eye, Calculator, PictureInPicture2, Star, StarOff, Zap } from 'lucide-react'
import { useFavoriteLanguages } from '@/hooks/use-favorite-languages'
import { analytics } from '@/lib/analytics'
import { setTrafficActivity } from '@/lib/traffic/client'
import { toast } from 'sonner'
import {
  CREDIT_RATES,
  getTranslationCredits,
} from '@/lib/credit-policy'

const STARTER_PACK = { credits: 500, price: 5 }

// S01E02, 1x02 or "Episode 2" in a file name means the visitor is watching a series.
const EPISODE_FILE_PATTERN = /S\d{1,2}\s*E\d{1,3}|\b\d{1,2}x\d{2}\b|episode[\s._-]*\d+/i

interface TranslationInterfaceProps {
  locale?: 'en' | 'cs'
}

declare global {
  interface Window {
    subtitleCount?: number
    translationStartTime?: number
  }
}

export function TranslationInterface({ locale = 'en' }: TranslationInterfaceProps) {
  const router = useRouter()
  const { user, refreshEmailVerification } = useAuth()
  const isCs = locale === 'cs'
  const langPrefix = isCs ? '/cs' : ''
  const { isFavorite, toggleFavorite } = useFavoriteLanguages()
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [sourceLanguage, setSourceLanguage] = useState<string>('auto') // Default to auto-detect
  const [targetLanguage, setTargetLanguage] = useState<string>('')
  const [translationModel, setTranslationModel] = useState<'standard' | 'premium'>('standard') // Default to cheaper option
  const [isTranslating, setIsTranslating] = useState(false)
  const [translationResult, setTranslationResult] = useState<TranslationResult | null>(null)
  const [notifyOnComplete, setNotifyOnComplete] = useState<boolean>(false)
  const [estimatedCost, setEstimatedCost] = useState<number | null>(null)
  const [subtitleCount, setSubtitleCount] = useState<number | null>(null)
  const [refreshCredits, setRefreshCredits] = useState<(() => void) | null>(null)
  const [isCompleted, setIsCompleted] = useState(false)
  const [userCredits, setUserCredits] = useState<number | null>(null)
  const [freeTranslationAvailable, setFreeTranslationAvailable] = useState(false)
  const [creditStatusLoading, setCreditStatusLoading] = useState(true)
  const [retryCount, setRetryCount] = useState(0)
  const [catalogContext, setCatalogContext] = useState<{ title: string } | null>(null)
  const [maxRetries] = useState(2)
  const {
    progress: translationProgress,
    startProgress,
    updateProgress,
    completeProgress,
    errorProgress
  } = useTranslationProgress()
  const originalTitleRef = useRef<string>('')
  const lastStreamStageRef = useRef<string>('initializing')
  const lastStreamProgressRef = useRef<number>(0)

  // Live view on /admin: this visitor is translating right now, and into which language.
  useEffect(() => {
    setTrafficActivity(isTranslating ? 'translating' : null, isTranslating ? targetLanguage : null)
    return () => setTrafficActivity(null)
  }, [isTranslating, targetLanguage])
  const registerCreditsRefresh = useCallback((refreshFn: () => void) => {
    setRefreshCredits(() => refreshFn)
  }, [])

  // Title useEffect - store original title for restoration
  useEffect(() => {
    if (!originalTitleRef.current) originalTitleRef.current = document.title
    const params = new URLSearchParams(window.location.search)
    const requestedSource = params.get('sourceLanguage')
    const requestedTarget = params.get('targetLanguage')
    if (requestedSource) setSourceLanguage(requestedSource)
    if (requestedTarget) setTargetLanguage(requestedTarget)
    const from = params.get('from') || 'direct'
    const catalogTitle = params.get('title')?.trim()
    if ((from.startsWith('subtitle-catalog') || from.startsWith('subtitle-search')) && catalogTitle && requestedTarget) {
      setCatalogContext({ title: catalogTitle.slice(0, 120) })
    }
    analytics.translationIntent(from)
  }, [])

  useEffect(() => {
    if (translationProgress.isActive) {
      const pct = translationProgress.progress || 0
      const roundedPct = Math.max(0, Math.min(100, Math.round(pct)))
      document.title = `${roundedPct}% • SubtitleBot`
    } else if (translationResult?.status === 'completed') {
      document.title = '✅ Done • SubtitleBot'
      // Restore original title after delay
      const timer = setTimeout(() => {
        document.title = originalTitleRef.current || 'SubtitleBot'
      }, 3000)
      return () => clearTimeout(timer)
    } else {
      document.title = originalTitleRef.current || 'SubtitleBot'
    }
  }, [translationProgress.isActive, translationProgress.progress, translationResult?.status])

  // Separate effect for notifications to avoid blocking
  useEffect(() => {
    if (translationResult?.status === 'completed' && notifyOnComplete && selectedFile) {
      if ('Notification' in window) {
        Notification.requestPermission().then((perm) => {
          if (perm === 'granted') {
            new Notification('Překlad dokončen', {
              body: `${selectedFile.name} je připraven`,
            })
          }
        })
      }
    }
  }, [translationResult?.status, notifyOnComplete, selectedFile])

  // Cleanup blob URLs on unmount
  useEffect(() => {
    return () => {
      if (translationResult?.downloadUrl && translationResult.downloadUrl.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(translationResult.downloadUrl)
        } catch (error) {
          console.warn('Failed to cleanup blob URL on unmount:', error)
        }
      }
    }
  }, [translationResult?.downloadUrl])

  // Visitors often verify in another tab and come back here with a stale
  // "unverified" user; refresh once so the button does not send them away again.
  useEffect(() => {
    if (user && !user.emailVerified) void refreshEmailVerification()
  }, [user])

  // Fetch user credits
  useEffect(() => {
    const fetchCredits = async () => {
      if (!user) {
        setCreditStatusLoading(false)
        return
      }

      try {
        setCreditStatusLoading(true)
        const response = await authFetch(`/api/user/credits?userId=${user.uid}`)
        if (response.ok) {
          const data = await response.json()
          setUserCredits(data.credits || 0)
          setFreeTranslationAvailable(Boolean(data.freeTranslationAvailable))
        }
      } catch (error) {
        console.error('Failed to fetch credits:', error)
        setUserCredits(0)
      } finally {
        setCreditStatusLoading(false)
      }
    }

    fetchCredits()
  }, [user])

  // Recalculate cost when subtitle count or model changes
  useEffect(() => {
    if (selectedFile && subtitleCount) {
      if (user && creditStatusLoading) {
        setEstimatedCost(null)
        return
      }
      const eligibleForFree =
        freeTranslationAvailable || !user
      const estimated = eligibleForFree ? 0 : getTranslationCredits(subtitleCount, translationModel)
      setEstimatedCost(estimated)
    }
  }, [selectedFile, subtitleCount, translationModel, freeTranslationAvailable, user, creditStatusLoading])

  const handleFileSelect = async (file: File) => {
    setSelectedFile(file)

    // Track file upload
    analytics.fileUploaded(file.name.split('.').pop() || 'unknown', file.size)

    // Parse subtitle file to count subtitles
    try {
      const text = await file.text()
      const parsed = SubtitleProcessor.parseSubtitleFile(text, file.name)
      setSubtitleCount(parsed.length)

      try {
        if (file.size <= 4 * 1024 * 1024) {
          sessionStorage.setItem('subtitlebot_pending_translation', JSON.stringify({
            name: file.name,
            type: file.type,
            content: text,
            sourceLanguage,
            targetLanguage,
            translationModel,
          }))
        }
      } catch {
        // The upload still works; only cross-login restoration is unavailable.
      }

        // Set global variable for adaptive timeout
        ; (window as any).subtitleCount = parsed.length

      // Warn about very long files on Vercel Free plan
      if (parsed.length > 500) {
        console.warn(`⚠️ Large file detected: ${parsed.length} subtitles. May approach Vercel timeout limits.`)
      }
    } catch (error) {
      console.error('Error parsing subtitle file:', error)
      setSubtitleCount(null)
    }
  }

  const handleFileRemove = () => {
    setSelectedFile(null)
    setSubtitleCount(null)
    setEstimatedCost(null)
    sessionStorage.removeItem('subtitlebot_pending_translation')
  }

  useEffect(() => {
    if (selectedFile) return
    try {
      const raw = sessionStorage.getItem('subtitlebot_pending_translation')
      if (!raw) return
      const pending = JSON.parse(raw)
      if (!pending?.content || !pending?.name) return
      const restored = new File([pending.content], pending.name, { type: pending.type || 'text/plain' })
      setSourceLanguage(pending.sourceLanguage || 'auto')
      setTargetLanguage(pending.targetLanguage || '')
      setTranslationModel(pending.translationModel === 'premium' ? 'premium' : 'standard')
      setSelectedFile(restored)
      const parsed = SubtitleProcessor.parseSubtitleFile(pending.content, pending.name)
      setSubtitleCount(parsed.length)
    } catch {
      sessionStorage.removeItem('subtitlebot_pending_translation')
    }
  }, [selectedFile])

  useEffect(() => {
    if (!selectedFile) return
    try {
      const raw = sessionStorage.getItem('subtitlebot_pending_translation')
      if (!raw) return
      const pending = JSON.parse(raw)
      sessionStorage.setItem('subtitlebot_pending_translation', JSON.stringify({
        ...pending,
        sourceLanguage,
        targetLanguage,
        translationModel,
      }))
    } catch {
      // Persistence is an activation aid, not a requirement for translation.
    }
  }, [selectedFile, sourceLanguage, targetLanguage, translationModel])

  const handleTranslate = async () => {
    if (!selectedFile || !targetLanguage || !user) {
      return
    }

    setIsTranslating(true)
    setTranslationResult(null)
    setIsCompleted(false)

    // Track translation start
    analytics.translationStarted(
      sourceLanguage === 'auto' ? 'auto' : sourceLanguage,
      targetLanguage,
      selectedFile.size
    )

      // Store start time for duration calculation
      ; (window as any).translationStartTime = Date.now()

    try {
      // Start progress tracking
      startProgress()

      const formData = new FormData()
      formData.append('file', selectedFile)
      formData.append('targetLanguage', targetLanguage)
      formData.append('sourceLanguage', sourceLanguage === 'auto' ? '' : sourceLanguage)
      formData.append('userId', user.uid)
      formData.append('translationModel', translationModel) // Add model selection

      // Try streaming endpoint first, fallback to simple endpoint
      let response
      try {
        response = await authFetch('/api/translate-stream', {
          method: 'POST',
          body: formData,
        })

        if (response.status === 405) {
          response = await authFetch('/api/translate-simple', {
            method: 'POST',
            body: formData,
          })
        }
      } catch (error) {
        response = await authFetch('/api/translate-simple', {
          method: 'POST',
          body: formData,
        })
      }

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || `HTTP ${response.status}`)
      }

      const contentType = response.headers.get('content-type')

      if (contentType?.includes('application/json')) {
        const data = await response.json()
        if (data.error) throw new Error(data.error)
        await handleTranslationComplete(data)
      } else {
        await handleStreamingResponse(response)
      }

    } catch (error) {
      console.error('Translation failed:', error)

      // Track translation failure
      analytics.translationFailed(
        sourceLanguage === 'auto' ? 'auto' : sourceLanguage,
        targetLanguage,
        error instanceof Error ? error.message : 'Unknown error'
      )

      // A disconnected request may still finish on the server. Do not submit it again automatically.
      // Reset retry count on final failure
      setRetryCount(0)

      errorProgress(error instanceof Error ? error.message : 'Translation failed')
      setTranslationResult({
        status: 'error',
        error: error instanceof Error ? error.message : 'Translation failed'
      })
    } finally {
      setIsTranslating(false)
    }
  }

  const handleStreamingResponse = async (response: Response) => {
    if (!response.body) {
      throw new Error('No response body')
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let lastProgressTime = Date.now()
    let progressStuckCount = 0
    let streamFailure: Error | null = null

    // Adaptive timeout based on subtitle count
      const subtitleCount = window.subtitleCount || 500 // Get from global or default
    const baseTimeout = 180000 // 3 minutes base
    const timeoutPerSubtitle = 200 // 200ms per subtitle
    const adaptiveTimeout = Math.min(
      baseTimeout + (subtitleCount * timeoutPerSubtitle),
      290000 // Max 4.83 minutes (under Vercel 5 minute limit)
    )

    const timeoutId = setTimeout(() => {
      streamFailure = new Error('Translation timeout')
      void reader.cancel()
    }, adaptiveTimeout)

    // Progress monitoring to detect stuck translation (more lenient for translation phase)
    const progressMonitor = setInterval(() => {
      const now = Date.now()
      const timeSinceLastProgress = now - lastProgressTime

      // Different timeouts for different stages
      let timeoutThreshold = 60000 // Default 60 seconds
      if (lastStreamStageRef.current === 'finalizing') {
        timeoutThreshold = 30000 // Only 30 seconds for finalizing
      } else if (lastStreamStageRef.current === 'translating') {
        timeoutThreshold = 90000 // 90 seconds for translating
      }

      if (timeSinceLastProgress > timeoutThreshold) {
        progressStuckCount++
        console.warn(`⚠️ No progress for ${Math.round(timeSinceLastProgress / 1000)}s in ${lastStreamStageRef.current} stage (count: ${progressStuckCount})`)

        if (progressStuckCount >= 3) { // Reduced from 5 to 3
          console.error('❌ Translation appears stuck, cancelling...')
          streamFailure = new Error('Translation timeout - progress stuck')
          void reader.cancel()
          clearInterval(progressMonitor)
        }
      }
    }, 10000) // Check every 10 seconds (more frequent)

    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) {
          break
        }

        buffer += decoder.decode(value, { stream: true })

        // Process complete lines
        const lines = buffer.split('\n')
        buffer = lines.pop() || '' // Keep incomplete line in buffer

        for (const line of lines) {
          if (line.trim()) {
            try {
              // Remove "data: " prefix if present
              const cleanLine = line.startsWith('data: ') ? line.substring(6) : line
              if (!cleanLine.trim()) continue

              const data = JSON.parse(cleanLine)

              if (data.type === 'progress') {
                // Track progress changes
                if (!lastStreamProgressRef.current || Math.abs(data.progress - lastStreamProgressRef.current) > 5) {
                  lastStreamProgressRef.current = data.progress
                }
                lastStreamStageRef.current = data.stage // Track current stage
                lastProgressTime = Date.now() // Reset progress timer
                progressStuckCount = 0 // Reset stuck counter
                updateProgress(data.stage, data.progress, data.details)
              } else if (data.type === 'connected') {
                // Connection established
              } else if (data.type === 'result' || data.type === 'complete') {
                await handleTranslationComplete(data)
                return
              } else if (data.type === 'error') {
                throw new Error(data.error || data.message)
              }
            } catch (parseError) {
              if (!(parseError instanceof SyntaxError)) throw parseError
              console.warn('Invalid streaming JSON:', parseError)
            }
          }
        }
      }

      // Process any remaining buffer
      if (buffer.trim()) {
        try {
          const cleanLine = buffer.startsWith('data: ') ? buffer.substring(6) : buffer
          if (cleanLine.trim()) {
            const data = JSON.parse(cleanLine)

            if (data.type === 'progress') {
              lastProgressTime = Date.now() // Reset progress timer
              progressStuckCount = 0 // Reset stuck counter
              updateProgress(data.stage, data.progress, data.details)

              // Special handling for finalizing stage - expect result soon
              if (data.stage === 'finalizing' && data.progress >= 95) {
                // Finalizing stage reached
              }
            } else if (data.type === 'result' || data.type === 'complete') {
              await handleTranslationComplete(data)
              return
            } else if (data.type === 'error') {
              throw new Error(data.error || data.message)
            }
          }
        } catch (parseError) {
          if (!(parseError instanceof SyntaxError)) throw parseError
          console.warn('Invalid final streaming JSON:', parseError)
        }
      }
      throw streamFailure || new Error('Translation connection closed before a result was received. Check translation history before retrying.')
    } finally {
      clearTimeout(timeoutId)
      clearInterval(progressMonitor)
      reader.releaseLock()
    }
  }

  const handleTranslationComplete = async (data: any) => {
    if (!isCompleted) {
      setIsCompleted(true)

      try {
        completeProgress()
      } catch (error) {
        console.warn('Error calling completeProgress:', error)
      }

      let downloadUrl = ''
      let translatedContent = ''

      if (data.translatedContent) {
        // Direct content (streaming result)
        translatedContent = data.translatedContent
        const blob = new Blob([translatedContent], { type: 'text/plain; charset=utf-8' })
        downloadUrl = URL.createObjectURL(blob)
      } else if (data.translatedFileUrl) {
        // File URL (database result)
        downloadUrl = data.translatedFileUrl
      } else {
        throw new Error('No translated content or file URL provided')
      }

      const result: TranslationResult = {
        status: 'completed',
        downloadUrl,
        translatedContent,
        translatedFileName: data.translatedFileName || 'translated.srt',
        originalFileName: selectedFile?.name || 'unknown.srt',
        paymentKind: data.paymentKind,
        creditsUsed: Number(data.creditsCharged || data.creditsUsed || 0),
      }

      setTranslationResult(result)
      if (data.paymentKind === 'free') setFreeTranslationAvailable(false)
      if (data.paymentKind === 'free') {
        analytics.freeTranslationCompleted(data.subtitleCount || subtitleCount || 0, targetLanguage)
      }
      sessionStorage.removeItem('subtitlebot_pending_translation')

      // Track successful translation completion
      analytics.translationCompleted(
        sourceLanguage === 'auto' ? 'auto' : sourceLanguage,
        targetLanguage,
        Date.now() - (window.translationStartTime || Date.now()),
        data.subtitleCount || subtitleCount || 0,
        data.paymentKind === 'free'
      )

      // Store translated content in sessionStorage for video player
      if (translatedContent) {
        sessionStorage.setItem('translatedContent', translatedContent)

        // Also store preview data for compatibility
        const previewData = {
          originalFileName: selectedFile?.name || 'unknown.srt',
          translatedFileName: result.translatedFileName,
          sourceLanguage: sourceLanguage === 'auto' ? 'en' : sourceLanguage,
          targetLanguage: targetLanguage,
          translatedContent: translatedContent
        }
        sessionStorage.setItem('previewData', JSON.stringify(previewData))
      }

      // Refresh credits
      if (refreshCredits) {
        refreshCredits()
      }

      // Trigger global credits refresh for header
      window.dispatchEvent(new CustomEvent('refreshCredits'))
    }
  }

  const handleDownload = async () => {
    if (!translationResult?.downloadUrl) return

    // Track file download
    analytics.fileDownloaded(
      translationResult.translatedFileName?.split('.').pop() || 'srt',
      targetLanguage
    )

    try {
      if (translationResult.downloadUrl.startsWith('blob:')) {
        // Direct blob download
        const a = document.createElement('a')
        a.href = translationResult.downloadUrl
        a.download = translationResult.translatedFileName || 'translated.srt'
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
      } else {
        // File URL download
        const response = await fetch(translationResult.downloadUrl)
        if (!response.ok) throw new Error('Download failed')

        const blob = await response.blob()
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = translationResult.translatedFileName || 'translated.srt'
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        URL.revokeObjectURL(url)
      }
    } catch (error) {
      console.error('Download failed:', error)
      // Fallback: open in new tab
      if (translationResult.downloadUrl) {
        window.open(translationResult.downloadUrl, '_blank')
      }
    }
  }

  // Reduced console logging for performance

  return (
    <ErrorBoundary>
      <div className="space-y-4 sm:space-y-6">
        <Card>
          <CardHeader className="pb-4 sm:pb-6">
            <CardTitle className="text-lg sm:text-xl">AI Subtitle Translation</CardTitle>
            <CardDescription className="text-sm sm:text-base">Upload your SRT file and translate it to any language</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 sm:space-y-6">
            {catalogContext && (
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 dark:border-blue-800/40 dark:bg-blue-950/30 dark:text-blue-200">
                <strong>{catalogContext.title}</strong>
                {locale === 'cs'
                  ? ': nahrajte soubor titulků stažený z OpenSubtitles. Cílový jazyk je předvyplněný níže.'
                  : ': upload the subtitle file you downloaded from OpenSubtitles. Your target language is already selected below.'}
              </div>
            )}
            {user && (
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 sm:gap-0">
                <span className="text-sm text-muted-foreground">Credits:</span>
                <CreditsDisplay
                  onRefresh={registerCreditsRefresh}
                  className="self-start sm:self-auto"
                />
              </div>
            )}

            {(freeTranslationAvailable || !user) && (
              <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900 dark:border-green-800/40 dark:bg-green-950/30 dark:text-green-200">
                <strong>First file free:</strong> Translate one complete subtitle file in either quality. No credits or card needed.
              </div>
            )}

            {!user && (
              <div className="p-4 bg-yellow-50 dark:bg-yellow-950/30 border border-yellow-200 dark:border-yellow-800/30 rounded-lg">
                <div className="flex items-center gap-2 text-yellow-800 dark:text-yellow-300">
                  <AlertCircle className="h-4 w-4" />
                  <span className="font-medium">Upload first, sign in when ready</span>
                </div>
                <p className="text-yellow-700 dark:text-yellow-400 mt-1">
                  Choose your file and languages now. We will keep them in this tab while you sign in or create an account.
                </p>
              </div>
            )}

            <FileUpload
              onFileSelect={handleFileSelect}
              onFileRemove={handleFileRemove}
              selectedFile={selectedFile}
              disabled={isTranslating}
            />

            {/* Translation Model Selection */}
            <div className="space-y-3">
              <label className="block text-sm font-medium text-foreground">
                Translation Quality
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Button
                  variant={translationModel === 'standard' ? 'default' : 'outline'}
                  className={`h-auto p-4 justify-start text-left ${translationModel === 'standard'
                    ? 'bg-primary text-primary-foreground'
                    : 'hover:bg-muted'
                    }`}
                  onClick={() => setTranslationModel('standard')}
                  disabled={isTranslating}
                >
                  <div className="flex flex-col items-start w-full">
                    <div className="flex items-center gap-2 mb-1">
                      <Zap className="h-4 w-4" />
                      <span className="font-medium">Standard</span>
                      <Badge variant="secondary" className="text-xs">Gemini Flash</Badge>
                    </div>
                    <p className="text-xs opacity-80 mb-2">Fast, reliable translation</p>
                    <div className="text-sm font-semibold">{CREDIT_RATES.standard} credits per 20 subtitles</div>
                  </div>
                </Button>

                <Button
                  variant={translationModel === 'premium' ? 'default' : 'outline'}
                  className={`h-auto p-4 justify-start text-left relative overflow-hidden border-2 ${translationModel === 'premium'
                    ? 'bg-gradient-to-r from-amber-400 via-yellow-500 to-amber-600 text-black border-yellow-400 shadow-lg shadow-yellow-500/25'
                    : 'bg-white dark:bg-card border-yellow-300 dark:border-yellow-600/50 hover:border-yellow-400 hover:shadow-md hover:shadow-yellow-500/20'
                    }`}
                  onClick={() => setTranslationModel('premium')}
                  disabled={isTranslating}
                >
                  {translationModel === 'premium' && (
                    <div className="absolute inset-0 bg-gradient-to-r from-yellow-400/20 via-amber-300/20 to-yellow-500/20 animate-pulse" />
                  )}
                  <div className="flex flex-col items-start w-full relative z-10">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-yellow-600">👑</span>
                      <span className="font-medium">Premium</span>
                      <Badge
                        variant="secondary"
                        className="text-xs bg-amber-100 text-amber-800 border border-amber-300"
                      >
                        Gemini Pro
                      </Badge>
                    </div>
                    <p className={`text-xs mb-2 ${translationModel === 'premium' ? 'text-amber-900' : 'text-gray-600 dark:text-gray-400'
                      }`}>
                      Best quality with context
                    </p>
                    <div className={`text-sm font-semibold ${translationModel === 'premium' ? 'text-amber-900' : 'text-gray-900 dark:text-gray-100'
                      }`}>
                      {CREDIT_RATES.premium} credits per 20 subtitles
                    </div>
                  </div>
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  Source Language
                </label>
                <div className="flex gap-2">
                  <LanguageSelector
                    placeholder="Select source language"
                    value={sourceLanguage}
                    onValueChange={setSourceLanguage}
                    disabled={isTranslating}
                    includeAutoDetect={true}
                    excludeLanguage={targetLanguage}
                  />
                  {sourceLanguage && sourceLanguage !== 'auto' && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="px-2"
                      onClick={() => toggleFavorite(sourceLanguage)}
                      disabled={isTranslating}
                      title={isFavorite(sourceLanguage) ? "Remove from favorites" : "Add to favorites"}
                    >
                      {isFavorite(sourceLanguage) ? (
                        <Star className="h-4 w-4 fill-yellow-400 text-yellow-400" />
                      ) : (
                        <StarOff className="h-4 w-4 text-muted-foreground" />
                      )}
                    </Button>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  Target Language
                </label>
                <div className="flex gap-2">
                  <LanguageSelector
                    placeholder="Select target language"
                    value={targetLanguage}
                    onValueChange={setTargetLanguage}
                    disabled={isTranslating}
                    excludeLanguage={sourceLanguage === 'auto' ? '' : sourceLanguage}
                  />
                  {targetLanguage && targetLanguage !== 'auto' && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="px-2"
                      onClick={() => toggleFavorite(targetLanguage)}
                      disabled={isTranslating}
                      title={isFavorite(targetLanguage) ? "Remove from favorites" : "Add to favorites"}
                    >
                      {isFavorite(targetLanguage) ? (
                        <Star className="h-4 w-4 fill-yellow-400 text-yellow-400" />
                      ) : (
                        <StarOff className="h-4 w-4 text-muted-foreground" />
                      )}
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Cost Calculator */}
            {selectedFile && subtitleCount && estimatedCost !== null && translationResult?.status !== 'completed' && (
              <div className={`p-4 border rounded-lg ${userCredits !== null && userCredits < estimatedCost
                ? 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800/30'
                : translationModel === 'premium'
                  ? 'bg-gradient-to-br from-amber-50 to-yellow-50 dark:from-amber-950/30 dark:to-yellow-950/30 border-2 border-yellow-300 dark:border-yellow-600/30 shadow-lg shadow-yellow-500/10'
                  : 'bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800/30'
                }`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Calculator className={`h-5 w-5 ${userCredits !== null && userCredits < estimatedCost
                      ? 'text-destructive'
                      : translationModel === 'premium'
                        ? 'text-amber-600'
                        : 'text-primary'
                      }`} />
                    <div>
                      <h4 className={`font-medium ${userCredits !== null && userCredits < estimatedCost
                        ? 'text-destructive'
                        : 'text-foreground'
                        }`}>Translation Cost</h4>
                      <p className={`text-sm mt-1 ${userCredits !== null && userCredits < estimatedCost
                        ? 'text-destructive/80'
                        : 'text-muted-foreground'
                        }`}>
                        {subtitleCount} subtitles • {Math.ceil(subtitleCount / 20)} batches
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`text-2xl font-bold ${userCredits !== null && userCredits < estimatedCost
                      ? 'text-destructive'
                      : translationModel === 'premium'
                        ? 'text-amber-600'
                        : 'text-primary'
                      }`}>
                      {estimatedCost === 0 ? 'FREE' : `${estimatedCost.toFixed(1)} credits`}
                    </div>
                    <p className={`text-xs ${userCredits !== null && userCredits < estimatedCost
                      ? 'text-destructive/80'
                      : 'text-muted-foreground'
                      }`}>
                      {estimatedCost === 0 ? 'Your first file' : `~$${(estimatedCost / 100).toFixed(2)} USD`}
                    </p>
                  </div>
                </div>

                {userCredits !== null && userCredits < estimatedCost && (
                  <div className="mt-3 p-3 bg-destructive/10 border border-destructive/20 rounded">
                    <div className="flex items-center gap-2 text-destructive">
                      <AlertCircle className="h-4 w-4" />
                      <span className="font-medium text-sm">{isCs ? 'Nedostatek kreditů' : 'Insufficient Credits'}</span>
                    </div>
                    <p className="text-destructive/80 text-xs mt-1">
                      {isCs
                        ? `Tento soubor stojí ${estimatedCost.toFixed(1)} kreditů (~$${(estimatedCost / 100).toFixed(2)}), máte ${userCredits.toFixed(1)}. Balíček za $${STARTER_PACK.price} pokryje přibližně ${Math.floor(STARTER_PACK.credits / estimatedCost)} takových souborů a kredity nevyprší.`
                        : `This file costs ${estimatedCost.toFixed(1)} credits (~$${(estimatedCost / 100).toFixed(2)}) and you have ${userCredits.toFixed(1)}. The $${STARTER_PACK.price} pack covers about ${Math.floor(STARTER_PACK.credits / estimatedCost)} files like this, and credits never expire.`}
                    </p>
                    <Button asChild size="sm" className="mt-2">
                      <a href={`${langPrefix}/buy-credits`}>{isCs ? 'Koupit kredity' : 'Buy credits'}</a>
                    </Button>
                  </div>
                )}

                <div className={`mt-3 pt-3 border-t ${userCredits !== null && userCredits < estimatedCost
                  ? 'border-red-200 dark:border-red-800/30'
                  : 'border-blue-200 dark:border-blue-800/30'
                  }`}>
                  <div className={`flex justify-between items-center text-xs ${userCredits !== null && userCredits < estimatedCost
                    ? 'text-destructive/80'
                    : 'text-primary/80'
                    }`}>
                    <span className="flex items-center gap-1">
                      {translationModel === 'premium' ? (
                        <>
                          <Crown className="h-3 w-3 text-yellow-600" />
                          <span>Premium AI with context research</span>
                          <span className="text-yellow-600">👑</span>
                        </>
                      ) : (
                        <>
                          <Zap className="h-3 w-3" />
                          <span>Standard AI translation</span>
                        </>
                      )}
                    </span>
                    <span>Rate: {CREDIT_RATES[translationModel]} credits per 20 subtitles</span>
                  </div>
                </div>
              </div>
            )}

            <ContextualTranslationProgress
              progress={translationProgress}
              selectedFile={selectedFile}
              result={translationResult}
            />

            {translationResult?.status === 'completed' ? (
              // After translation is completed
              <div className="space-y-3">
                <Button
                  onClick={handleDownload}
                  className="w-full flex items-center justify-center gap-2"
                  size="lg"
                >
                  <Download className="h-5 w-5" />
                  Download Translated Subtitles
                </Button>

                <div className="flex gap-2">
                  <Button
                    onClick={() => {
                      if (translationResult?.translatedContent) {
                        // Store data in sessionStorage for preview page
                        const previewData = {
                          originalFile: selectedFile?.name || 'unknown.srt',
                          sourceLanguage: sourceLanguage === 'auto' ? 'Auto-detect' : sourceLanguage,
                          targetLanguage: targetLanguage,
                          aiService: 'google',
                          translatedFileName: translationResult.translatedFileName || 'translated.srt'
                        }

                        sessionStorage.setItem('previewData', JSON.stringify(previewData))
                        sessionStorage.setItem('translatedContent', translationResult.translatedContent)

                        // If we have original content, store it too
                        if (selectedFile) {
                          selectedFile.text().then(originalContent => {
                            sessionStorage.setItem('originalContent', originalContent)
                          }).catch(console.error)
                        }

                        // Navigate to preview page
                        router.push(locale === 'cs' ? '/cs/preview' : '/preview')
                      }
                    }}
                    variant="outline"
                    className="flex-1 flex items-center gap-2"
                  >
                    <Eye className="h-4 w-4" />
                    Edit & Preview
                  </Button>

                  <Button
                    onClick={async () => {
                      if (!translationResult) return

                      let subtitleContent = ''

                      if (translationResult.translatedContent) {
                        // Direct content available
                        subtitleContent = translationResult.translatedContent
                      } else if (translationResult.downloadUrl) {
                        // Need to fetch from URL
                        try {
                          const response = await fetch(translationResult.downloadUrl)
                          if (response.ok) {
                            subtitleContent = await response.text()
                          } else {
                            throw new Error('Failed to fetch subtitle content')
                          }
                        } catch (error) {
                          console.error('Failed to fetch subtitles:', error)
                          toast.error('Failed to load subtitles for PiP overlay')
                          return
                        }
                      }

                      if (subtitleContent) {
                        // Store translated subtitles for Video Tools PiP
                        sessionStorage.setItem('pipSubtitles', subtitleContent)
                        sessionStorage.setItem('pipSubtitleFileName', translationResult.translatedFileName || 'translated.srt')

                        // Navigate to Video Tools
                        router.push(locale === 'cs' ? '/cs/video-tools' : '/video-tools')
                      } else {
                        toast.error('No subtitle content available for PiP overlay')
                      }
                    }}
                    variant="outline"
                    className="flex-1 flex items-center gap-2"
                  >
                    <PictureInPicture2 className="h-4 w-4" />
                    PiP Overlay
                  </Button>
                </div>

                {translationResult?.paymentKind === 'free' && (() => {
                  // Price the next file like this one, in dollars, instead of abstract credits.
                  const nextCost = getTranslationCredits(subtitleCount || 1000, translationModel)
                  const filesPerPack = Math.floor(STARTER_PACK.credits / nextCost)
                  const isEpisode = EPISODE_FILE_PATTERN.test(selectedFile?.name || '')
                  return (
                    <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 dark:border-blue-800/40 dark:bg-blue-950/30">
                      <h4 className="font-semibold text-blue-950 dark:text-blue-200">{isCs ? 'Bezplatný překlad je hotový' : 'Your free translation is complete'}</h4>
                      <p className="mt-1 text-sm text-blue-800 dark:text-blue-300">
                        {isCs
                          ? `Další soubor této délky stojí jen ~$${(nextCost / 100).toFixed(2)}. Balíček za $${STARTER_PACK.price} vystačí zhruba na ${filesPerPack} takových souborů a kredity nevyprší.`
                          : `Your next file of this length costs only ~$${(nextCost / 100).toFixed(2)}. The $${STARTER_PACK.price} pack covers about ${filesPerPack} files like this, and credits never expire.`}
                      </p>
                      {isEpisode && (
                        <p className="mt-2 text-sm text-blue-800 dark:text-blue-300">
                          {isCs
                            ? `Sledujete seriál? Nahrajte zbytek série najednou v hromadném překladu. ${Math.min(filesPerPack, 10)} dílů vyjde zhruba na $${((nextCost * Math.min(filesPerPack, 10)) / 100).toFixed(2)}.`
                            : `Watching a series? Upload the rest of the season at once with batch translation. ${Math.min(filesPerPack, 10)} episodes cost about $${((nextCost * Math.min(filesPerPack, 10)) / 100).toFixed(2)}.`}
                        </p>
                      )}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button asChild size="sm">
                          <a href={`${langPrefix}/buy-credits`}>{isCs ? `Koupit kredity od $${STARTER_PACK.price}` : `Get credits from $${STARTER_PACK.price}`}</a>
                        </Button>
                        {isEpisode && (
                          <Button asChild size="sm" variant="outline">
                            <a href={`${langPrefix}/batch`}>{isCs ? 'Přeložit celou sérii' : 'Translate the whole season'}</a>
                          </Button>
                        )}
                      </div>
                    </div>
                  )
                })()}
              </div>
            ) : (
              // Before/during translation
              <Button
                onClick={async () => {
                  const returnTo = `${window.location.pathname}${window.location.search}`
                  if (!user) {
                    // Most visitors reaching this button are new, so start at sign-up;
                    // the form links to sign-in and keeps the redirect.
                    window.location.href = `${langPrefix}/register?redirect=${encodeURIComponent(returnTo)}`
                    return
                  }
                  if (!user.emailVerified && !(await refreshEmailVerification())) {
                    window.location.href = `/verify-email?redirect=${encodeURIComponent(returnTo)}`
                    return
                  }
                  handleTranslate()
                }}
                disabled={
                  !selectedFile ||
                  !targetLanguage ||
                  isTranslating ||
                  (Boolean(user) && creditStatusLoading) ||
                  (Boolean(user) && userCredits !== null && estimatedCost !== null && userCredits < estimatedCost)
                }
                className="w-full"
                size="lg"
              >
                {isTranslating ? 'Translating...' : !user ? (isCs ? 'Zaregistrujte se a přeložte první soubor zdarma' : 'Sign up free to translate your first file') : !user.emailVerified ? 'Verify email to start' : creditStatusLoading ? 'Checking your free file...' :
                  (userCredits !== null && estimatedCost !== null && userCredits < estimatedCost) ?
                    'Insufficient Credits' : 'Start Translation'}
              </Button>
            )}

            {translationResult?.status === 'error' && (
              <div className="p-4 bg-destructive/10 border border-destructive/20 rounded-lg">
                <div className="flex items-center gap-2 text-destructive">
                  <AlertCircle className="h-4 w-4" />
                  <span className="font-medium">Translation Failed</span>
                </div>
                <p className="text-destructive/80 mt-1">{translationResult.error}</p>
              </div>
            )}

            {translationResult?.status === 'completed' && (
              <div className="p-4 bg-primary/10 border border-primary/20 rounded-lg">
                <div className="flex items-center gap-2 text-primary">
                  <Crown className="h-4 w-4" />
                  <span className="font-medium">Translation Completed!</span>
                </div>
                <p className="text-primary/80 mt-1">
                  Your subtitle file has been translated successfully.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </ErrorBoundary>
  )
}
