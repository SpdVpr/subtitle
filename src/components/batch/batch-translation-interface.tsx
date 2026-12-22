'use client'
import { toast } from 'sonner'
import { seriesRef, orderEpisodes } from '@/lib/series-context'
import { SeriesMemoryOption, SeriesMemoryStatus } from '@/components/translation/series-memory'
import { useTranslatorTrace } from '@/hooks/use-translator-trace'
import { useSite } from '@/i18n/client'

import { recoverTranslation, requestId, RequestRejected } from '@/lib/recover-translation'
import { authFetch } from '@/lib/auth-fetch'
import { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'
import { useDropzone } from 'react-dropzone'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { VariantPicker } from '@/components/translation/variant-picker'
import { targetVariantFor } from '@/lib/translation-variants'
import { MobileLanguagePicker } from '../translation/mobile-language-picker'
import { CreditsDisplay } from '@/components/ui/credits-display'
import {
  Upload,
  X,
  Files,
  FileText,
  Archive,
  Download,
  Calculator,
  AlertCircle,
  CheckCircle,
  Clock,
  Zap,
  Eye,
  Edit3,
  Crown
} from 'lucide-react'
import { QualityChoice } from '@/components/translation/quality-choice'
import { getTranslationCredits } from '@/lib/credit-policy'
import { subtitleInput, isSubtitleZip } from '@/lib/subtitle-input'
import { SubtitleProcessor } from '@/lib/subtitle-processor'
import { SUPPORTED_LANGUAGES } from '@/types/subtitle'
import { TranslationFeedback } from '@/components/translation/translation-feedback'
import { CreditPicker } from '@/components/credits/credit-picker'
import { useRefreshOnReturn } from '@/hooks/use-credit-checkout'
import { retention } from '@/lib/retention-client'
import { track } from '@/lib/traffic/client'
import { analytics } from '@/lib/analytics'

export interface BatchFile {
  os?: string
  part?: number
  publicTitle?: string
  seriesId?: string | number
  file: File
  id: string
  status: 'pending' | 'processing' | 'completed' | 'error'
  progress: number
  result?: any
  error?: string
  subtitleCount?: number
}

interface BatchTranslationInterfaceProps {
  onReset?: () => void
  initial?: { seriesEnabled?: boolean; files: BatchFile[]; target: string; variant: string; model: 'standard' | 'premium' }
  locale?: 'en' | 'cs'
}

export function BatchTranslationInterface({ locale = 'en', initial, onReset }: BatchTranslationInterfaceProps) {
  const { tr, localPath, uiLocale } = useSite()

  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const [seriesEnabled, setSeriesEnabled] = useState(initial?.seriesEnabled ?? true)
  const attempts = useRef(new Map<string, string>())
  const recoveryController = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    recoveryController.current = controller
    return () => controller.abort()
  }, [])
  const [files, setFiles] = useState<BatchFile[]>(initial?.files ?? [])
  const [targetLanguage, setTargetLanguage] = useState<string>(initial?.target ?? '')
  const [variantChoice, setVariantChoice] = useState(initial?.variant ?? '')
  const targetVariant = targetVariantFor(targetLanguage, variantChoice)
  const [translationModel, setTranslationModel] = useState<'standard' | 'premium'>(initial?.model ?? 'standard') // Default to cheaper option
  const [settingsVisible, setSettingsVisible] = useState(!initial)
  const [downloadedId, setDownloadedId] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [balanceFailed, setBalanceFailed] = useState(false)
  const [invalidCount, setInvalidCount] = useState(0)
  const [queueSize, setQueueSize] = useState(0)
  useEffect(() => {
    if (initial) return
    const params = new URLSearchParams(location.search)
    if (params.get('seriesContext') === 'off') setSeriesEnabled(false)
    const target = params.get('targetLanguage')
    if (!target || !SUPPORTED_LANGUAGES.some(language => language.code === target)) return
    setTargetLanguage(target)
    setVariantChoice(targetVariantFor(target, params.get('targetVariant')))
    if (params.get('translationModel') === 'premium') setTranslationModel('premium')
  }, [])
  const [userCredits, setUserCredits] = useState<number | null>(null)
  const [freeTranslationAvailable, setFreeTranslationAvailable] = useState(false)
  const refreshCreditsRef = useRef<(() => void) | null>(null)
  const [overallProgress, setOverallProgress] = useState<number>(0)
  const [currentFileIndex, setCurrentFileIndex] = useState<number>(0)

  // Fetch user credits
  const fetchUserCredits = useCallback(async () => {
    if (!user) return
    try {
      const response = await authFetch('/api/user/credits', { cache: 'no-store' })
      if (!response.ok) throw new Error('Balance unavailable')
      const data = await response.json()
      setUserCredits(data.credits || 0)
      setFreeTranslationAvailable(Boolean(data.freeTranslationAvailable))
      setBalanceFailed(false)
    } catch {
      setBalanceFailed(true)
      setUserCredits(null)
    }
  }, [user])
  useEffect(() => { if (initial?.files.length) void retention({ action: 'second' }) }, [])
  useEffect(() => { void fetchUserCredits() }, [fetchUserCredits])
  useRefreshOnReturn(() => { if (!isProcessing) { void fetchUserCredits(); refreshCreditsRef.current?.() } })

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    const newFiles: BatchFile[] = []
    let invalid = 0
    for (const upload of acceptedFiles) {
      try {
        const candidates = await isSubtitleZip(upload)
          ? await (await import('@/lib/subtitle-archive')).subtitleArchive(upload)
          : [{ read: async () => upload }]
        for (const candidate of candidates) {
          try {
            const file = await subtitleInput(await candidate.read())
            const subtitleCount = SubtitleProcessor.parseSubtitleFile(await file.text(), file.name).length
            if (!subtitleCount) { invalid++; continue }
            newFiles.push({ file, id: requestId(), status: 'pending', progress: 0, subtitleCount })
          } catch { invalid++ }
        }
      } catch {
        invalid++
      }
    }
    if (invalid) track('upload_error', { reason: 'invalid', count: invalid, mode: 'batch' })
    setInvalidCount(invalid)
    if (newFiles.length) void retention({ action: 'second' })
    setFiles(prev => [...prev, ...newFiles])
  }, [])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    disabled: isProcessing
  })

  // Match server billing per file and never resubmit a completed episode.
  const identity = (file: BatchFile) => seriesRef(file.publicTitle || file.file.name, file.seriesId)
  const ordered = seriesEnabled ? orderEpisodes(files, identity) : files
  const queue = ordered.filter(file => file.status !== 'completed')
  const charge = (file: BatchFile, model = translationModel) => {
    if (file.status === 'completed') return Number(file.result?.creditsCharged || 0)
    return getTranslationCredits(file.subtitleCount || 0, model)
  }
  const totalEstimatedCost = queue.reduce((total, file) => total + charge(file), 0)
  const totalSubtitles = queue.reduce((total, file) => total + (file.subtitleCount || 0), 0)

  const removeFile = (id: string) => {
    if (initial && files.length === 1) { onReset?.(); return }
    setFiles(prev => prev.filter(file => file.id !== id))
  }

  // Handle edit button click for completed translations
  const handleEditTranslation = async (file: BatchFile) => {
    if (!file.result?.translatedContent) {
      console.error('No translated content available for editing')
      return
    }

    // Store data in sessionStorage for preview page
    const previewData = {
      originalFile: file.file.name, publicTitle: file.publicTitle, seriesId: file.seriesId, seriesEnabled,
      sourceLanguage: 'Auto-detect',
      targetLanguage: file.result.targetLanguage || targetLanguage,
      targetVariant: file.result.targetVariant,
      aiService: 'premium',
      translatedFileName: file.result.translatedFileName || `${file.file.name.replace('.srt', '')}_translated.srt`
    }

    // Open synchronously, then populate the new tab only after its own
    // original is available. Otherwise the previous episode could be used.
    const preview = window.open('about:blank', '_blank')
    try {
      if (!preview) throw new Error('Popup blocked')
      preview.opener = null
      const source = await file.file.text()
      if (preview.closed) return
      preview.sessionStorage.setItem('originalContent', source)
      preview.sessionStorage.setItem('translatedContent', file.result.translatedContent)
      preview.sessionStorage.setItem('previewData', JSON.stringify(previewData))
      preview.location.replace(localPath('/preview'))
    } catch {
      preview?.close()
      toast.error(tr('Preview unavailable. Download your SRT instead.'))
    }
  }

  const canStartTranslation = queue.length > 0 && targetLanguage && !isProcessing && user && userCredits !== null && totalEstimatedCost <= userCredits

  const trace = useTranslatorTrace({
    mode: 'batch', model: translationModel, hasFile: files.length > 0, target: targetLanguage,
    auth: authLoading ? 'loading' : !user ? 'guest' : user.emailVerified ? 'verified' : 'unverified',
    step: authLoading ? 'checking' : !user ? 'register' : isProcessing ? 'processing'
      : !files.length ? 'file' : !queue.length ? (downloadedId ? 'download' : 'done')
      : !targetLanguage ? 'target' : balanceFailed ? 'error' : userCredits === null ? 'checking'
      : totalEstimatedCost > userCredits ? 'credits' : 'ready',
  }, initial ? 'restored' : 'upload')

  const startBatchTranslation = async () => {
    if (!canStartTranslation) return
    const signal = recoveryController.current?.signal ?? new AbortController().signal
    setQueueSize(queue.length)
    analytics.batchTranslationStarted(queue.length, targetLanguage, trace.start())
    setIsProcessing(true)
    setOverallProgress(0)
    setCurrentFileIndex(0)

    try {
      console.log(`📁 Processing ${queue.length} files...`)

      // Process files one by one
      for (let i = 0; i < queue.length; i++) {
        if (signal.aborted) return
        const file = queue[i]
        const imported = file.os ? { os: file.os, part: file.part } : {}
        console.log(`🔄 Processing file ${i + 1}/${queue.length}: ${file.file.name}`)

        // Update current file index and progress
        setCurrentFileIndex(i + 1)
        const progressPerFile = 100 / queue.length
        const currentProgress = (i / queue.length) * 100
        setOverallProgress(currentProgress)

        // Update file status to processing
        setFiles(prev => prev.map(f =>
          f.id === file.id ? { ...f, status: 'processing' as const, progress: 0, error: undefined } : f
        ))

        try {
          // Create translation job (similar to single file translation)
          console.log('📤 Creating FormData...')
          const formData = new FormData()
          formData.append('file', file.file)
          formData.append('full','1')
          formData.append('maxCredits',String(charge(file)))
          if(file.os)formData.append('imported','1')
          formData.append('seriesContext', seriesEnabled ? 'on' : 'off')
          if (file.seriesId) formData.append('seriesId', String(file.seriesId))
          if (file.publicTitle) formData.append('publicTitle', file.publicTitle)
          formData.append('targetLanguage', targetLanguage)
          if (targetVariant) formData.append('targetVariant', targetVariant)
          formData.append('sourceLanguage', 'auto')
          formData.append('aiService', 'premium')
          formData.append('userId', user.uid)
          formData.append('translationModel', translationModel) // Add model selection

          console.log('📤 Sending request to /api/translate-stream...')

          try {
            // Use streaming API for real progress updates
            if (file.os) track('os_episode_start', { ...imported, model: translationModel })
            const token = attempts.current.get(file.id) || requestId()
            attempts.current.set(file.id, token)
            formData.append('attempt', token)
            let translationResult: any = null
            try {
              const response = await authFetch('/api/translate-stream', {
                method: 'POST',
                body: formData
              })

              if (!response.ok) {
                const errorText = await response.text()
                console.error('❌ API Error:', errorText)
                if (response.status < 500) throw new RequestRejected(`Translation failed: ${response.statusText} - ${errorText}`)
                throw new Error('Check status')
              }

              // Handle streaming response
              const reader = response.body?.getReader()
              if (!reader) {
                throw new Error('No response body reader available')
              }

              const decoder = new TextDecoder()
              let buffer = ''

              while (true) {
                const { done, value } = await reader.read()
                if (done) break

                buffer += decoder.decode(value, { stream: true })
                const lines = buffer.split('\n')
                buffer = lines.pop() || ''

                for (const line of lines) {
                  if (line.startsWith('data: ')) {
                    try {
                      const data = JSON.parse(line.substring(6))

                      if (data.type === 'progress') {
                        // Update real progress from API
                        const realProgress = Math.min(data.progress || 0, 99)
                        setFiles(prev => prev.map(f =>
                          f.id === file.id ? { ...f, progress: realProgress } : f
                        ))
                        console.log(`📊 Real progress: ${data.stage} (${realProgress}%) - ${data.details || ''}`)
                      } else if (data.type === 'result' || data.type === 'complete') {
                        translationResult = data
                        // Set progress to 100% when complete
                        setFiles(prev => prev.map(f =>
                          f.id === file.id ? { ...f, progress: 100 } : f
                        ))
                      } else if (data.type === 'error') {
                        if (data.code === 'ATTEMPT_EXISTS' || data.message?.startsWith('Translation timeout')) throw new Error('Check status')
                        throw new RequestRejected(data.error || data.message || 'Translation failed')
                      }
                    } catch (parseError) {
                      if (!(parseError instanceof SyntaxError)) throw parseError
                    }
                  }
                }
              }

              if (!translationResult) {
                throw new Error('No translation result received')
              }

            } catch (failure) {
              if (failure instanceof RequestRejected) {
                attempts.current.delete(file.id)
                throw failure
              }
              if (!translationResult) {
                track('recovery_start')
                const recovered = await recoverTranslation(token, authFetch, signal)
                if (signal.aborted) return
                if (recovered.status !== 'completed') {
                  if (recovered.status !== 'unconfirmed') attempts.current.delete(file.id)
                  track(recovered.status === 'unconfirmed' ? 'recovery_unconfirmed' : 'recovery_failed')
                  throw new Error(tr('No completed file was found. Check your history before trying again.'))
                }
                translationResult = recovered.data
                track('recovery_done')
              }
            }
            attempts.current.delete(file.id)
            const result = translationResult
            console.log('✅ Translation result:', result)

            // The translation endpoint already stores the job and charges once.
            if (result.translatedContent) {
              track('batch_file_done', { ...trace.outcome(), ...imported, free: result.paymentKind === 'free' })
              if (result.paymentKind === 'free') {
                void retention({ action: 'first', segment: initial ? 'series' : 'unknown' }).then(ok => {
                  if (ok && queue.length > 1) void retention({ action: 'second' })
                })
              }
              setFiles(prev => prev.map(f =>
                f.id === file.id ? {
                  ...f,
                  status: 'completed' as const,
                  progress: 100,
                  result
                } : f
              ))
            } else {
              throw new Error('No translated content in response')
            }

            // Update overall progress
            const completedProgress = ((i + 1) / queue.length) * 100
            setOverallProgress(completedProgress)

            // Refresh credits after each successful translation
            await fetchUserCredits()
            if (refreshCreditsRef.current && typeof refreshCreditsRef.current === 'function') {
              try {
                refreshCreditsRef.current()
              } catch (error) {
                console.warn('Failed to refresh credits display:', error)
              }
            }

          } catch (error) {
            track('batch_file_fail', { ...trace.outcome(), ...imported })
            console.error(`Error translating file ${file.file.name}:`, error)

            // Update file status to error
            setFiles(prev => prev.map(f =>
              f.id === file.id ? {
                ...f,
                status: 'error' as const,
                progress: 0,
                error: error instanceof Error ? error.message : 'Translation failed'
              } : f
            ))
          }
        } catch (error) {
          track('batch_file_fail', { ...trace.outcome(), ...imported })
          console.error(`Error processing file ${file.file.name}:`, error)

          // Update file status to error
          setFiles(prev => prev.map(f =>
            f.id === file.id ? {
              ...f,
              status: 'error' as const,
              progress: 0,
              error: error instanceof Error ? error.message : 'File processing failed'
            } : f
          ))
        }
      }

    } catch (error) {
      console.error('❌ Batch translation error:', error)
      alert(tr("Batch translation failed: %1. Please try again.", error instanceof Error ? error.message : 'Unknown error'))
    } finally {
      console.log('🏁 Batch processing finished')
      await fetchUserCredits()
      setIsProcessing(false)
      setOverallProgress(100)
      setCurrentFileIndex(queue.length)
    }
  }

  const downloadFile = (file: BatchFile) => {
    if (!file.result || !file.result.translatedContent) return

    const blob = new Blob([file.result.translatedContent], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = file.result.translatedFileName || file.result.fileName || `translated_${file.file.name}`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    track('batch_download', { ...trace.outcome(), format: 'srt' })
    setDownloadedId(file.id)
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }

  const downloadAllCompleted = () => {
    const completedFiles = files.filter(f => f.status === 'completed' && f.result)

    if (completedFiles.length === 0) return

    // Create and download a ZIP file with all completed translations
    import('jszip').then(({ default: JSZip }) => {
      const zip = new JSZip()

      completedFiles.forEach(file => {
        if (file.result && file.result.translatedContent) {
          const fileName = file.result.translatedFileName || file.result.fileName || `translated_${file.file.name}`
          zip.file(fileName, file.result.translatedContent)
        }
      })

      zip.generateAsync({ type: 'blob' }).then(content => {
        const url = URL.createObjectURL(content)
        const a = document.createElement('a')
        a.href = url
        a.download = `batch_translations_${Date.now()}.zip`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        track('batch_download', { ...trace.outcome(), format: 'zip' })
        const freeFile = completedFiles.find(f => f.result?.paymentKind === 'free')
        setDownloadedId(freeFile?.id || completedFiles[0].id)
        setTimeout(() => URL.revokeObjectURL(url), 30000)
      })
    })
  }

  if (authLoading) return <div className="min-h-32 rounded-xl bg-muted" />
  if (!user) {
    return <section className="sb-work-card p-6 text-center sm:p-10">
      <Files className="mx-auto mb-4 text-primary" size={32} />
      <h2 className="text-xl font-bold">{tr('Multiple Files & ZIP')}</h2>
      <p className="mx-auto my-3 max-w-md text-muted-foreground">{tr('Please log in to use batch translation')}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {['login', 'register'].map(page => <Button key={page} className="min-h-11" variant={page === 'login' ? 'default' : 'outline'}
          ref={page === 'register' ? trace.cta : undefined}
          onClick={() => {
            trace.click(page === 'register' ? 'signup_click' : 'signin_click')
            router.push(localPath('/' + page + '?redirect=' + encodeURIComponent(location.pathname + location.search)))
          }}>
          {page === 'login' ? tr('Sign In') : tr('Create Account')}
        </Button>)}
      </div>
    </section>
  }

  return (
    <div className="space-y-6">
      {/* Credits Display - Centered and Larger */}
      {!initial && <div className="flex justify-center">
        <div className="transform scale-125">
          <CreditsDisplay showBuyButton={false}
            onRefresh={(refreshFn) => {
              refreshCreditsRef.current = refreshFn
            }}
          />
        </div>
      </div>}

      {invalidCount > 0 && <p role="alert" className="text-sm text-destructive">{tr('Skipped unreadable files: %1', invalidCount)}</p>}
      {balanceFailed && <Button variant="outline" onClick={fetchUserCredits}>{tr('Could not check your balance.')} {tr('Try again')}</Button>}
      {/* File Upload Area */}
      {!initial && <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Upload className="h-5 w-5" />
            {tr("Upload Subtitle Files")}
          </CardTitle>
          <CardDescription>
            {tr("Upload multiple subtitle files (SRT, VTT, ASS, SSA, SUB, SBV, TXT) or a ZIP archive containing subtitle files")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div {...getRootProps()} className={'sb-drop cursor-pointer ' + (isDragActive ? 'is-dragging' : '')}>
            <input {...getInputProps()} />
            <Upload size={30} strokeWidth={1.7}/>
            <strong>{tr('Drag & drop subtitle files or ZIP archives here')}</strong>
            <small>SRT · VTT · ASS · SSA · SUB · SBV · TXT · ZIP</small>
            <span className="sb-primary">{tr('Choose subtitles')}</span>
          </div>
        </CardContent>
      </Card>}

      {initial && <button type="button" className="min-h-11 text-start text-sm font-medium text-primary underline"
        aria-expanded={settingsVisible} onClick={() => setSettingsVisible(value => !value)}>
        {tr('Target Language')} · {targetVariant || targetLanguage.toUpperCase()} · {translationModel === 'premium' ? 'Premium' : 'Standard'}
      </button>}
      {settingsVisible && <>
      {/* Translation Model Selection */}
      {files.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{tr("Translation Quality")}</CardTitle>
          </CardHeader>
          <CardContent>
            <QualityChoice value={translationModel} onChange={model => { trace.quality(model); setTranslationModel(model) }} disabled={isProcessing}
              batchCost={model => queue.reduce((total, file) => total + charge(file, model), 0)} />
          </CardContent>
        </Card>
      )}

      {/* Language Selection */}
      {files.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{tr("Target Language")}</CardTitle>
            <CardDescription>
              {tr("Choose the target language for all files")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <MobileLanguagePicker
              value={targetLanguage}
              onChange={setTargetLanguage} onInteraction={trace.language('target')}
              label={tr("Select target language")} locale={locale}
              disabled={isProcessing}
            />
            <VariantPicker language={targetLanguage} value={targetVariant} onChange={value => { trace.variant(); setVariantChoice(value) }} disabled={isProcessing} />
          </CardContent>
        </Card>
      )}

      </>}
      {queue.some(file => identity(file)) && (
        <SeriesMemoryOption enabled={seriesEnabled} onChange={setSeriesEnabled} disabled={isProcessing} />
      )}
      {/* Cost Estimation */}
      {queue.length > 0 && !isProcessing && (
        <Card >
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calculator className={`h-5 w-5 ${translationModel === 'premium' ? 'text-amber-600' : ''}`} />
              {tr("Cost Estimation")}
              {translationModel === 'premium' && (
                <Crown className="h-4 w-4 text-amber-600" />
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="text-center">
                <div className="text-2xl font-bold text-blue-600">{queue.length}</div>
                <div className="text-sm text-gray-600">{tr("Files")}</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-green-600">{totalSubtitles}</div>
                <div className="text-sm text-gray-600">{tr("Subtitles")}</div>
              </div>
              <div className="text-center">
                <div className={`text-2xl font-bold ${translationModel === 'premium' ? 'text-amber-600' : 'text-purple-600'}`}>
                  {totalEstimatedCost.toLocaleString(uiLocale)}
                </div>
                <div className="text-sm text-gray-600">{tr("Credits")}</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-orange-600 dark:text-orange-400">
                  {userCredits !== null ? userCredits.toLocaleString(uiLocale) : '...'}
                </div>
                <div className="text-sm text-gray-600 dark:text-muted-foreground">{tr("Available")}</div>
              </div>
            </div>

            {freeTranslationAvailable && files.length > 0 && (
              <div className="mt-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900 dark:border-green-800/40 dark:bg-green-950/30 dark:text-green-200">
                {tr('Batch translation uses credits for every full file.')} <a className="underline" href={localPath('/translate')}>{tr('Try a free 5-minute sample')}</a>
              </div>
            )}

            {userCredits !== null && totalEstimatedCost > userCredits && (
              <div className="mt-4 p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/30 rounded-lg">
                <div className="flex items-center gap-2 text-red-800 dark:text-red-300">
                  <AlertCircle className="h-4 w-4" />
                  <span className="text-sm font-medium">
                    {tr('You need %1 more credits.', (totalEstimatedCost - userCredits).toLocaleString(uiLocale))}
                  </span>
                </div>
                <CreditPicker source="batch" cost={totalEstimatedCost} balance={userCredits} preserveTab className="mt-3 min-h-11 w-full" />
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Overall Progress */}
      {isProcessing && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5 animate-pulse text-blue-600" />
              {tr("Batch Translation Progress")}
            </CardTitle>
            <CardDescription>
              {tr("Processing file")} {currentFileIndex} {tr("of")} {queueSize}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="flex justify-between text-sm">
                <span>{tr("Overall Progress")}</span>
                <span>{Math.round(overallProgress)}%</span>
              </div>
              <Progress value={overallProgress} className="h-3" />
              <div className="text-center text-sm text-gray-600">
                {Math.round(overallProgress) === 100 ?
                  tr("All files processed!") :
                  tr("%1 completed, %2 failed", files.filter(f => f.status === 'completed').length, files.filter(f => f.status === 'error').length)
                }
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* File List */}
      {files.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{tr("Files to Translate (")}{files.length})</CardTitle>
            <CardDescription>
              {tr("Review your files before starting batch translation")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {ordered.map((file) => (
                <div key={file.id} className="flex flex-wrap items-center gap-3 p-3 border rounded-lg">
                  <FileText className="h-5 w-5 text-gray-400 flex-shrink-0" />

                  <div className="min-w-0 basis-[75%] grow sm:flex-1">
                    <div className="font-medium truncate">{file.file.name}</div>
                    <div className="text-sm text-gray-500 dark:text-muted-foreground">
                      {file.subtitleCount} {tr("subtitles •")} {charge(file).toLocaleString(uiLocale)} {tr("credits")}
                    </div>

                    {(file.status === 'processing' || file.status === 'completed') && (
                      <div className="mt-2">
                        <div className="flex justify-between text-xs text-muted-foreground mb-1">
                          <span>
                            {file.status === 'completed' ? tr("Completed") :
                              (file.progress || 0) < 30 ? tr("Analysis & research...") : tr("Translating...")}
                          </span>
                          <span>{Math.round(file.progress || 0)}%</span>
                        </div>
                        <Progress
                          value={file.progress || 0}
                          className={`h-2 ${file.status === 'completed' ? 'bg-green-100' : ''}`}
                        />
                      </div>
                    )}

                    <SeriesMemoryStatus status={file.result?.seriesContext} />
                    {file.result?.contextFallback && <p className="text-sm text-amber-700 dark:text-amber-300">{tr('Scene analysis unavailable. Using nearby dialogue.')}</p>}
                    {file.error && (
                      <div className="text-sm text-red-600 dark:text-red-400 mt-1">{file.error}</div>
                    )}
                  </div>

                  <div className="ms-auto flex flex-wrap items-center gap-2">
                    {file.status === 'pending' && (
                      <Badge variant="secondary">
                        <Clock className="h-3 w-3 mr-1" />
                        {tr("Pending")}
                      </Badge>
                    )}

                    {file.status === 'processing' && (
                      <Badge className="bg-blue-500 dark:bg-primary">
                        <Zap className="h-3 w-3 mr-1" />
                        {tr("Processing")}
                      </Badge>
                    )}

                    {file.status === 'completed' && (
                      <>
                        <Badge className="bg-green-500 dark:bg-green-600">
                          <CheckCircle className="h-3 w-3 mr-1" />
                          {tr("Completed")}
                        </Badge>
                        <div className="flex gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleEditTranslation(file)}
                            title={tr("Edit & Preview")}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => downloadFile(file)}
                            title={tr("Download")}
                          >
                            <Download className="h-4 w-4" />
                          </Button>
                        </div>
                      </>
                    )}

                    {file.status === 'error' && (
                      <Badge variant="destructive">
                        <AlertCircle className="h-3 w-3 mr-1" />
                        {tr("Error")}
                      </Badge>
                    )}

                    {!isProcessing && file.status !== 'completed' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={tr('Remove') + ' ' + file.file.name}
                        onClick={() => removeFile(file.id)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                  {file.status === 'completed' && (file.id === downloadedId || file.result?.paymentKind === 'free') &&
                    <div className="w-full space-y-3">
                      <TranslationFeedback job={file.result?.jobId === 'pending' ? undefined : file.result?.jobId}
                        free={file.result?.paymentKind === 'free'} downloaded={downloadedId === file.id}
                        onEdit={() => handleEditTranslation(file)} />
                    </div>}
                </div>
              ))}
            </div>

            {/* Action Buttons */}
            <div className="mt-6 flex flex-col flex-wrap gap-3 sm:flex-row">
              <Button
                ref={trace.cta}
                onClick={startBatchTranslation}
                disabled={!canStartTranslation}
                className="h-auto min-h-11 flex-1 whitespace-normal"
              >
                {isProcessing ? (
                  <>
                    <Zap className="h-4 w-4 mr-2 animate-spin" />
                    {tr("Processing...")}
                  </>
                ) : (
                  <>
                    <Zap className="h-4 w-4 mr-2" />
                    {tr("Start Batch Translation")}
                  </>
                )}
              </Button>

              {files.some(f => f.status === 'completed') && (
                <Button
                  variant="outline"
                  onClick={downloadAllCompleted}
                >
                  <Download className="h-4 w-4 mr-2" />
                  {tr("Download All")}
                </Button>
              )}

              {!isProcessing && (
                <Button
                  variant="outline"
                  onClick={() => initial ? onReset?.() : setFiles([])}
                >
                  {tr("Clear All")}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
