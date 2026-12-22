'use client'
import { seriesRef } from '@/lib/series-context'
import { SeriesMemoryOption, SeriesMemoryStatus } from './series-memory'
import { QualityChoice, creditText } from './quality-choice'
import { useTranslatorTrace } from '@/hooks/use-translator-trace'
import { useSite } from '@/i18n/client'

import { runningTranslation, rememberAttempt, forgetAttempt, recoverTranslation, requestId, RequestRejected, type Attempt } from '@/lib/recover-translation'
import { authFetch } from '@/lib/auth-fetch'
import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'
import { useTranslationProgress } from '@/hooks/use-translation-progress'
import { Button } from '@/components/ui/button'
import { FileUpload } from './file-upload'
import { VariantPicker } from '@/components/translation/variant-picker'
import { targetVariantFor } from '@/lib/translation-variants'
import { subtitleSample } from '@/lib/subtitle-sample'
import { firstLine, SampleLines } from './sample-lines'
import { FilePreview } from './file-preview'
import type { SubtitleEntry } from '@/types/subtitle'
import dynamic from 'next/dynamic'
import { MobileLanguagePicker } from './mobile-language-picker'
import { usePhoneLayout } from '@/hooks/use-phone-layout'
import { Progress } from '@/components/ui/progress'
import { SUPPORTED_LANGUAGES } from '@/types/subtitle'
import { ErrorBoundary } from '../common/ErrorBoundary'
import { EncodingUtils, SubtitleProcessor } from '@/lib/subtitle-processor'
import { TranslationResult } from '@/types/subtitle'
import { CreditPicker } from '@/components/credits/credit-picker'
import { useRefreshOnReturn } from '@/hooks/use-credit-checkout'
import { languageName } from '@/i18n/site'
import { retention } from '@/lib/retention-client'
import { checkoutKey, storeDraft, readDraft, pendingKey } from '@/lib/credit-purchase'

import { Download, AlertCircle, Eye, PictureInPicture2, Star, Check, ArrowRight, Search } from 'lucide-react'
import { useFavoriteLanguages } from '@/hooks/use-favorite-languages'
import { searchStep, forgetFinder } from '@/lib/traffic/finder-client'
import { analytics } from '@/lib/analytics'
import { setTrafficActivity, track } from '@/lib/traffic/client'
import { toast } from 'sonner'
import {
  getTranslationCredits,
} from '@/lib/credit-policy'

const ContinueAfterFree = dynamic(() => import('./continue-after-free').then(m=>m.ContinueAfterFree))
const AfterTranslation = dynamic(() => import('./after-translation').then(m => m.AfterTranslation))
const FileOffer = dynamic(() => import('@/components/credits/file-offer').then(m => m.FileOffer))
const MobileResult = dynamic(() => import('./mobile-result').then(m => m.MobileResult))
const ContextualTranslationProgress = dynamic(() => import('./contextual-translation-progress').then(m => m.ContextualTranslationProgress))
const TARGET_KEY = 'subtitlebot.translation.target'
const validLanguage = (value: string | null) => SUPPORTED_LANGUAGES.some(language => language.code === value)

// S01E02, 1x02 or "Episode 2" in a file name means the visitor is watching a series.
const EPISODE_FILE_PATTERN = /S\d{1,2}\s*E\d{1,3}|\b\d{1,2}x\d{2}\b|episode[\s._-]*\d+/i

interface TranslationInterfaceProps {
  onResult?: (completed: boolean) => void
  locale?: 'en' | 'cs'
}

declare global {
  interface Window {
    subtitleCount?: number
    translationStartTime?: number
  }
}

export function TranslationInterface({ locale = 'en', onResult }: TranslationInterfaceProps) {
  const { tr, localPath, uiLocale } = useSite()

  const router = useRouter()
  const phone = usePhoneLayout()
  const { user, loading: authLoading, refreshEmailVerification } = useAuth()
  const isCs = locale === 'cs'
  const langPrefix = isCs ? '/cs' : ''
  const { favoriteLanguages, isFavorite, toggleFavorite } = useFavoriteLanguages()
  const [previewCues, setPreviewCues] = useState<SubtitleEntry[]>([])
  const readySource = useRef('upload')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [sourceLanguage, setSourceLanguage] = useState<string>('auto') // Default to auto-detect
  const [targetLanguage, setTargetLanguage] = useState<string>('')
  const [variantChoice, setVariantChoice] = useState('')
  const targetVariant = targetVariantFor(targetLanguage, variantChoice)
  const [translationModel, setTranslationModel] = useState<'standard' | 'premium'>('standard') // Default to cheaper option
  const [isTranslating, setIsTranslating] = useState(false)
  const [translationResult, setTranslationResult] = useState<TranslationResult | null>(null)
  const [draftUnavailable, setDraftUnavailable] = useState(false)
  const [restoredAcrossTabs,setRestoredAcrossTabs]=useState(false)
  const [checkingFile,setCheckingFile] = useState(false)
  const [returnHint,setReturnHint] = useState('')
  const [restoreFailed, setRestoreFailed] = useState(false)
  const draftId = useRef('')
  const [resumed, setResumed] = useState(false)
  const [creditRequest, setCreditRequest] = useState(0)
  const [creditError, setCreditError] = useState(false)
  const errorRef = useRef<HTMLDivElement>(null)
  const formRef = useRef<HTMLDivElement>(null)
  const requestInFlight = useRef(false)
  const [subtitleCount, setSubtitleCount] = useState<number | null>(null)
  const cursor = useState(0)
  const sourceCues = useRef<SubtitleEntry[]>([])
  const sampleToken = useRef('')
  const restoringSample = useRef(false)
  const invited = useRef<File | null>(null)
  const delivered = useRef(false)
  const mounted = useRef(false)
  const [recovery, setRecovery] = useState<Attempt | null>(null)
  const [waiting, setWaiting] = useState(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const [userCredits, setUserCredits] = useState<number | null>(null)
  const [freeTranslationAvailable, setFreeTranslationAvailable] = useState(false)
  const [creditStatusLoading, setCreditStatusLoading] = useState(true)
  const [seriesEnabled, setSeriesEnabled] = useState(true)
  const [catalogContext, setCatalogContext] = useState<{ title: string; os?: string; manualOs?: string; finder?: string; anime?: boolean; movie?: boolean; seriesId?: number | string } | null>(null)
  const imported = catalogContext?.os ? { os: catalogContext.os, part: 1 } : {}
  const [hideOffer,setHideOffer] = useState(false)
  const nextFile = useRef<File | null>(null)
  const [downloaded, setDownloaded] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const {
    progress: translationProgress,
    startProgress,
    updateProgress,
    resetProgress,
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
  const defaultsApplied = useRef(false)
  // URL and browser preferences are defaults only. A restored file wins,
  // even when React replays mount effects in development.
  useEffect(() => {
    if (defaultsApplied.current) return
    defaultsApplied.current = true
    if (!originalTitleRef.current) originalTitleRef.current = document.title
    const params = new URLSearchParams(window.location.search)
    if (params.get('seriesContext') === 'off') setSeriesEnabled(false)
    const requestedSource = params.get('sourceLanguage')
    const requestedTarget = params.get('targetLanguage')
    const source = requestedSource && validLanguage(requestedSource) ? requestedSource : 'auto'
    setSourceLanguage(source)
    if (requestedTarget && validLanguage(requestedTarget) && requestedTarget !== source) {
      setTargetLanguage(requestedTarget)
      setVariantChoice(targetVariantFor(requestedTarget, params.get('targetVariant')))
      if (params.get('translationModel') === 'premium') setTranslationModel('premium')
    } else {
      try {
        const previous = localStorage.getItem(TARGET_KEY)
        const suggested = previous || (uiLocale === 'pt-br' ? 'pt' : uiLocale)
        if ((previous || uiLocale !== 'en') && validLanguage(suggested) && suggested !== source) setTargetLanguage(suggested)
      } catch { /* Target selection still works without storage. */ }
    }
    const from = params.get('from') || 'direct'
    const catalogTitle = params.get('title')?.trim()
    if ((from.startsWith('subtitle-catalog') || from.startsWith('subtitle-search') || from === 'anime-search') && catalogTitle) {
      setCatalogContext({ title: catalogTitle.slice(0, 120), anime: from === 'anime-search' })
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

  const chooseTarget = (value: string) => {
    setTargetLanguage(value)
    try { localStorage.setItem(TARGET_KEY, value) } catch {}
  }

  useEffect(() => {
    let current = true
    setCreditError(false)
    setUserCredits(null)
    setFreeTranslationAvailable(false)
    if (!user) {
      setCreditStatusLoading(false)
      return
    }
    setCreditStatusLoading(true)
    authFetch('/api/user/credits?userId=' + user.uid)
      .then(async response => {
        if (!response.ok) throw new Error('Credit lookup failed')
        const data = await response.json()
        if (!current) return
        setUserCredits(data.credits || 0)
        setFreeTranslationAvailable(Boolean(data.freeTranslationAvailable))
      })
      .catch(() => { if (current) setCreditError(true) })
      .finally(() => { if (current) setCreditStatusLoading(false) })
    return () => { current = false }
  }, [user, creditRequest])

  useRefreshOnReturn(() => {
    if (user && !requestInFlight.current) setCreditRequest(n => n + 1)
  })
  const completed = translationResult?.status === 'completed'
  useEffect(() => { onResult?.(completed) }, [completed, onResult])
  const checking = authLoading || (!!user && (creditStatusLoading || userCredits === null))
  const showSignup = !!(selectedFile && targetLanguage && !checking && !user)
  const fullCost = getTranslationCredits(subtitleCount || 0, translationModel)
  const sample = translationResult?.sample
  const offered = !!selectedFile && !checking && (!user || freeTranslationAvailable)
  const trial = offered ? subtitleSample(sourceCues.current) : null
  useEffect(()=>{
    if(trial && selectedFile && !user && !completed && selectedFile!==invited.current){
      invited.current=selectedFile
      track('sample_invite',{model:translationModel,lines:trial.total})
    }
  },[selectedFile,trial,user,completed,translationModel])
  const estimatedCost = !selectedFile || !subtitleCount || checking ? null
    : freeTranslationAvailable || !user ? 0 : getTranslationCredits(subtitleCount, translationModel)
  const insufficient = !recovery && !isTranslating && userCredits !== null && estimatedCost !== null && userCredits < estimatedCost
  const trace = useTranslatorTrace({
    mode: 'single', hasFile: !!selectedFile, target: targetLanguage, model: translationModel,
    auth: authLoading ? 'loading' : !user ? 'guest' : user.emailVerified ? 'verified' : 'unverified',
    step: completed ? (downloaded ? 'download' : 'done') : isTranslating || recovery ? 'processing'
      : !selectedFile ? 'file' : !targetLanguage ? 'target' : creditError ? 'error'
      : checking ? 'checking' : insufficient ? 'credits' : !user ? 'register'
      : !user.emailVerified ? 'verify' : translationResult?.status === 'error' ? 'error' : 'ready',
  }, readySource.current)

  useEffect(() => {
    if (!phone && !completed) return
    if (completed || isTranslating) formRef.current?.scrollIntoView({ block: 'start' })
    else if (translationResult?.status === 'error') errorRef.current?.scrollIntoView({ block: 'nearest' })
  }, [completed, isTranslating, phone, translationResult?.status])

  const lastShortfall = useRef<File | null>(null)
  useEffect(() => {
    if (insufficient && selectedFile && !completed && lastShortfall.current !== selectedFile) {
      lastShortfall.current = selectedFile
      track('credit_shortfall', { model: translationModel, credits: estimatedCost, resumed })
    }
  }, [insufficient, selectedFile, completed, translationModel, estimatedCost, resumed])

  const handleFileSelect = async (file: File) => {
    // Track file upload
    analytics.fileUploaded(file.name.split('.').pop() || 'unknown', file.size)

    // Parse subtitle file to count subtitles
    try {
      const text = await file.text()
      const parsed = SubtitleProcessor.parseSubtitleFile(text, file.name)
      if (!parsed.length) throw new Error('Empty subtitles')
      if (completed) {
        setHideOffer(false)
        nextFile.current = file
        setDownloaded(false)
        setTranslationResult(null)
        setCreditStatusLoading(true)
        setCreditRequest(n=>n+1)
        delivered.current = false
        resetProgress()
        track('next_file',{series:!!catalogContext?.seriesId})
        track('continue_ready',{model:translationModel,target:targetLanguage,credits:getTranslationCredits(parsed.length,translationModel)})
        requestAnimationFrame(()=>formRef.current?.scrollIntoView({block:'start'}))
      }
      forgetFinder()
      setCatalogContext(null)
      setRestoredAcrossTabs(false)
      setRestoreFailed(false)
      setReturnHint('')
      setResumed(false)
      setSelectedFile(file)
      readySource.current = 'upload'
      if (user) void retention({ action: 'second' })
      setDraftUnavailable(true)
      sourceCues.current=parsed
      sampleToken.current=''
      setPreviewCues(parsed)
      setSubtitleCount(parsed.length)

      const params = new URLSearchParams(location.search)
      for (const field of ['selection','resumed','cancelled','from','title','sourceLanguage','manual','resume','verifiedReturn']) params.delete(field)
      draftId.current = ''
      try {
        if (file.size <= 4 * 1024 * 1024) {
          const selection = requestId()
          storeDraft(sessionStorage, JSON.stringify({
            selection,
            seriesEnabled, owner: user?.uid, counted: !!user,
            name: file.name,
            type: file.type,
            content: text,
            sourceLanguage,
            targetLanguage,
            targetVariant,
            translationModel,
          }))
          draftId.current = selection
          params.set('selection', selection)
          setDraftUnavailable(false)
        }
      } catch { /* File still available in memory. */ }
      if (!draftId.current) params.set('manual', '1')
      history.replaceState(history.state, '', location.pathname + (params.size ? '?' + params : ''))

      window.subtitleCount = parsed.length
      return true
    } catch {
      if (!completed) setSubtitleCount(null)
      return false
    }
  }

  const handleFileRemove = () => {
    sampleToken.current=''
    restoringSample.current=false
    sourceCues.current=[]
    const previous=draftId.current
    if(previous) void import('@/lib/draft-transfer').then(m=>m.clearTransfer(previous)).catch(()=>{})
    setReturnHint('')
    setHideOffer(false)
    setRestoredAcrossTabs(false)
    nextFile.current = null
    forgetFinder()
    setDownloaded(false)
    if (completed) {
      setCreditRequest(n => n + 1)
      setCreditStatusLoading(true)
    }
    setTranslationResult(null)
    setResumed(false)
    delivered.current = false
    resetProgress()
    setSelectedFile(null)
    setPreviewCues([])
    setSubtitleCount(null)
    setDraftUnavailable(false)
    setCatalogContext(null)
    const params = new URLSearchParams(location.search)
    for (const field of ['selection', 'resumed', 'cancelled', 'from', 'title', 'sourceLanguage','manual','resume','verifiedReturn']) params.delete(field)
    history.replaceState(history.state, '', location.pathname + (params.size ? '?' + params : ''))
    if (!completed) setSourceLanguage('auto')
    try {
      if (draftId.current && JSON.parse(sessionStorage.getItem(pendingKey) || 'null')?.selection === draftId.current)
        sessionStorage.removeItem(pendingKey)
    } catch {}
    draftId.current = ''
    setRestoreFailed(false)
    if (phone || completed) formRef.current?.scrollIntoView({ block: 'start' })
  }

  const restoredOnce = useRef(false)
  useEffect(()=>{
    // A verification link can open before Firebase finishes synchronizing tabs.
    if(returnHint==='signin' && user?.uid && !selectedFile) restoredOnce.current=false
  },[user?.uid,returnHint,selectedFile])
  useEffect(() => {
    if (restoredOnce.current || authLoading || selectedFile) return
    let stale=false
    const params = new URLSearchParams(location.search)
    const selection = params.get('selection')
    const manual = params.get('manual') === '1'
    const running = user && runningTranslation(user.uid, selection || '')
    if (manual && !(params.has('resume') && running && !running.selection)) return
    async function restore(){
      let reason = 'storage'
      let viaBackup=false
      try {
        if (running) {
          setRecovery(running)
          setWaiting(true)
          track('recovery_start')
        }
        if (running && !running.selection) return
        const result = readDraft(sessionStorage, running?.selection || selection, user?.uid)
        if (!running && selection && !result.draft && result.reason!=='owner' && result.reason!=='storage') {
          if (!user) {
            track('verify_no_session')
            setReturnHint('signin')
            return
          }
          setCheckingFile(true)
          const { recoverVerifiedDraft }=await import('@/lib/draft-transfer')
          const saved=await recoverVerifiedDraft(user.uid,selection)
          if (stale || new URLSearchParams(location.search).get('selection')!==selection) return
          if (saved.draft) {
            viaBackup=true
            result.draft=saved.draft
            try { storeDraft(sessionStorage,JSON.stringify(saved.draft)) }
            catch { setDraftUnavailable(true) }
          } else {
            reason=saved.reason==='missing' ? result.reason || 'missing' : saved.reason || 'missing'
            track('verify_restore_miss',{reason})
            setReturnHint(reason)
            throw Error('missing')
          }
        }
        if (!result.draft) {
          if (running || (!selection && ['missing','owner'].includes(result.reason || ''))) return
          reason = result.reason || 'unreadable'
          throw Error(reason)
        }
        const pending = result.draft
        draftId.current = pending.selection || ''
        reason = 'unreadable'
        const parsed = SubtitleProcessor.parseSubtitleFile(pending.content, pending.name)
        if (!parsed.length) throw new Error('Empty subtitles')
        sourceCues.current=parsed
        if(!running && pending.sampleToken && user && pending.owner===user.uid && pending.selection && selection===pending.selection){
          sampleToken.current=pending.sampleToken
          restoringSample.current=true
          setRecovery({token:pending.sampleToken,uid:user.uid,selection:pending.selection,at:Date.now()})
          setWaiting(true)
        }
        const restored = new File([pending.content], pending.name, { type: pending.type || 'text/plain' })
        setSourceLanguage(pending.sourceLanguage || 'auto')
        if (pending.targetLanguage && validLanguage(pending.targetLanguage) && pending.targetLanguage !== pending.sourceLanguage) {
          setTargetLanguage(pending.targetLanguage)
        } else {
          setTargetLanguage(previous => previous === pending.sourceLanguage ? '' : previous)
        }
        setVariantChoice(targetVariantFor(pending.targetLanguage, pending.targetVariant))
        setTranslationModel(pending.translationModel === 'premium' ? 'premium' : 'standard')
        setReturnHint('')
        setRestoreFailed(false)
        if (viaBackup) {
          track('verify_restore')
          setRestoredAcrossTabs(true)
        } else if (params.get('verifiedReturn')==='1') track('verify_same_tab')
        if(params.has('verifiedReturn')){
          params.delete('verifiedReturn')
          history.replaceState(history.state,'',location.pathname+'?'+params)
        }
        setSelectedFile(restored)
        readySource.current = pending.anime ? 'anime' : pending.publicTitle ? 'catalog' : 'restored'
        setSeriesEnabled(pending.seriesEnabled !== false)
        if (pending.publicTitle) setCatalogContext({ title: pending.publicTitle, finder: pending.finder,
          manualOs: typeof pending.manualOs==='string' && /^[a-f0-9]{16}$/.test(pending.manualOs) ? pending.manualOs : undefined,
          os: pending.sourceFileId && !pending.anime && typeof pending.os === 'string' && /^[a-f0-9]{16}$/.test(pending.os) ? pending.os : undefined,
          anime: pending.anime === true, movie: pending.movie, seriesId: pending.seriesId })
        if (user && !pending.counted && !params.has('resumed') && !params.has('cancelled')) {
          void retention({ action: 'second' })
          try { sessionStorage.setItem('subtitlebot_pending_translation', JSON.stringify({ ...pending, counted: true })) } catch {}
        }
        if (params.get('resumed') === '1' && selection && user && pending.owner === user.uid) {
          setResumed(true)
          if(pending.sampleToken)track('sample_return')
          track('draft_resumed', { model: pending.translationModel })
          sessionStorage.removeItem(checkoutKey)
          params.delete('resumed')
          history.replaceState(history.state, '', location.pathname + '?' + params)
        }
        window.subtitleCount = parsed.length
        setPreviewCues(parsed)
        setSubtitleCount(parsed.length)
      } catch {
        if (running || stale) return
        track('upload_error', { reason })
        if (selection) {
          setRestoreFailed(true)
          for (const key of ['selection','resumed','cancelled']) params.delete(key)
          params.set('manual', '1')
          history.replaceState(history.state, '', location.pathname + '?' + params)
        }
      } finally {
        if (!stale) {
          setCheckingFile(false)
          restoredOnce.current=true
        }
      }
    }
    void restore()
    return ()=>{stale=true}
  }, [authLoading, user?.uid, selectedFile])

  useEffect(() => {
    if (!selectedFile || draftUnavailable) return
    try {
      const raw = sessionStorage.getItem('subtitlebot_pending_translation')
      if (!raw) { setDraftUnavailable(true); return }
      const pending = JSON.parse(raw)
      if ((pending.owner && pending.owner !== user?.uid) || (pending.selection || '') !== draftId.current) {
        setDraftUnavailable(true)
        return
      }
      sessionStorage.setItem('subtitlebot_pending_translation', JSON.stringify({
        ...pending,
        owner: user?.uid || pending.owner, seriesEnabled,
        sourceLanguage,
        targetLanguage,
        targetVariant,
        translationModel,
      }))
    } catch {
      setDraftUnavailable(true)
    }
  }, [selectedFile, sourceLanguage, targetLanguage, targetVariant, translationModel, draftUnavailable, user, seriesEnabled])

  const handleTranslate = async (full=false) => {
    if (requestInFlight.current || !selectedFile || !targetLanguage || !user || checking || insufficient) {
      return
    }

    if (recovery || (full && (userCredits===null || userCredits<fullCost))) return
    if(sample)track('sample_finish',{credits:fullCost,model:translationModel})
    else if(trial && !full)track('sample_start',{lines:trial.count,model:translationModel})
    restoringSample.current=false
    const attempt: Attempt = { token: requestId(), uid: user.uid, selection: draftId.current, at: Date.now() }
    if(!full && freeTranslationAvailable)sampleToken.current=attempt.token
    rememberAttempt(attempt)
    if (!attempt.selection) {
      const params = new URLSearchParams(location.search)
      params.set('resume', '1')
      history.replaceState(history.state, '', location.pathname + '?' + params)
    }
    requestInFlight.current = true
    setDownloaded(false)
    if (resumed) track('resumed_start')
    setIsTranslating(true)
    setTranslationResult(null)
    delivered.current = false

    // Track translation start
    searchStep(catalogContext?.finder,'start')
    analytics.translationStarted(
      sourceLanguage === 'auto' ? 'auto' : sourceLanguage,
      targetLanguage,
      selectedFile.size, { ...trace.start(), ...imported }
    )

    window.translationStartTime = Date.now()

    try {
      // Start progress tracking
      startProgress()

      const formData = new FormData()
      formData.append('file', selectedFile)
      formData.append('attempt', attempt.token)
      // Another tab may have used the shared free file since this quote.
      if(full || !freeTranslationAvailable)formData.append('full','1')
      formData.append('maxCredits',String(!full && freeTranslationAvailable ? 0 : fullCost))
      if(catalogContext?.os)formData.append('imported','1')
      formData.append('seriesContext', seriesEnabled ? 'on' : 'off')
      if (catalogContext?.seriesId) formData.append('seriesId', String(catalogContext.seriesId))
      if (catalogContext?.title) formData.append('publicTitle', catalogContext.title.slice(0, 120))
      formData.append('targetLanguage', targetLanguage)
      if (targetVariant) formData.append('targetVariant', targetVariant)
      formData.append('sourceLanguage', sourceLanguage === 'auto' ? '' : sourceLanguage)
      formData.append('userId', user.uid)
      formData.append('translationModel', translationModel) // Add model selection

      // A dropped mobile connection can leave the first job running. Retry only
      // when the streaming endpoint explicitly says it did not accept the method.
      let response = await authFetch('/api/translate-stream', { method: 'POST', body: formData })
      if (response.status === 405) {
        response = await authFetch('/api/translate-simple', { method: 'POST', body: formData })
      }

      if (!response.ok) {
        const errorData = await response.json()
        if (errorData.code === 'ATTEMPT_EXISTS' || response.status >= 500) throw new Error('Check status')
        throw new RequestRejected(errorData.error || 'Translation failed')
      }

      const contentType = response.headers.get('content-type')

      if (contentType?.includes('application/json')) {
        const data = await response.json()
        if (data.error) throw new Error(data.error)
        await handleTranslationComplete(data)
      } else {
        await handleStreamingResponse(response)
      }
      if (mounted.current && delivered.current) forgetAttempt(attempt.token)

    } catch (error) {
      if (!mounted.current) return
      if (!(error instanceof RequestRejected)) {
        track('recovery_start')
        setRecovery(attempt)
        setWaiting(true)
        return
      }
      forgetAttempt(attempt.token)
      console.error('Translation failed:', error)

      // Track translation failure
      analytics.translationFailed(
        sourceLanguage === 'auto' ? 'auto' : sourceLanguage,
        targetLanguage,
        error instanceof Error ? error.message : 'Unknown error', { ...trace.outcome(), ...imported }
      )

      errorProgress(error instanceof Error ? error.message : 'Translation failed')
      setTranslationResult({
        status: 'error',
        error: error instanceof Error ? error.message : 'Translation failed'
      })
    } finally {
      requestInFlight.current = false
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
    const subtitleCount = window.subtitleCount || 500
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
                if (data.code === 'ATTEMPT_EXISTS' || data.message?.startsWith('Translation timeout')) throw new Error('Check status')
                throw new RequestRejected(data.error || data.message)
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
              if (data.code === 'ATTEMPT_EXISTS' || data.message?.startsWith('Translation timeout')) throw new Error('Check status')
                throw new RequestRejected(data.error || data.message)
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
    if (mounted.current && !delivered.current) {
      if (!data.translatedContent && !data.translatedFileUrl) throw new Error('Missing translation')
      delivered.current = true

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
        sample: data.sample || undefined,
        review: data.review,
        contextFallback: data.contextFallback, seriesContext: data.seriesContext,
        id: data.jobId && data.jobId !== 'pending' ? data.jobId : undefined,
        status: 'completed',
        downloadUrl,
        translatedContent,
        translatedFileName: data.translatedFileName || 'translated.srt',
        originalFileName: data.originalFileName || selectedFile?.name || 'unknown.srt',
        paymentKind: data.paymentKind,
        creditsUsed: Number(data.creditsCharged || data.creditsUsed || 0),
      }

      const duration = data.processingTimeMs || (Date.now() - (window.translationStartTime || Date.now()))
      setSeconds(Math.max(1, Math.round(duration / 1000)))
      try {
        const cues=translatedContent ? SubtitleProcessor.parseSRT(translatedContent).slice(0, data.sample?.count || data.subtitleCount || subtitleCount || undefined) : []
        if(data.sample)cursor[1](firstLine(sourceCues.current,cues))
        setPreviewCues(cues)
      } catch {
        // A missing preview must never prevent downloading a finished translation.
        setPreviewCues([])
      }
      setTranslationResult(result)
      setCreditRequest(n => n + 1)
      if(restoringSample.current && data.sample){
        restoringSample.current=false
        setFreeTranslationAvailable(false)
        return
      }
      if(data.sample){
        sampleToken.current=recovery?.token || sampleToken.current
        track('sample_done',{lines:data.sample.count,model:translationModel})
      }else if(sampleToken.current && data.paymentKind==='credits'){
        track('sample_full',{credits:result.creditsUsed,model:translationModel})
        sampleToken.current=''
      }
      if (resumed && !data.sample) track('resumed_done')
      if (data.paymentKind === 'free') setFreeTranslationAvailable(false)
      if (data.paymentKind === 'free') {
        const series = EPISODE_FILE_PATTERN.test(catalogContext?.title || selectedFile?.name || '')
        void retention({ action: 'first', segment: series ? 'series' : catalogContext?.movie ? 'movie' : 'unknown' })
        analytics.freeTranslationCompleted(data.subtitleCount || subtitleCount || 0, data.targetLanguage || targetLanguage)
      }
      try {
        const id=recovery?.selection || draftId.current
        if(id) void import('@/lib/draft-transfer').then(m=>m.clearTransfer(id)).catch(()=>{})
        const key = 'subtitlebot_pending_translation'
        const draft = JSON.parse(sessionStorage.getItem(key) || 'null')
        if (draft?.selection === (recovery?.selection || draftId.current)){
          if(data.sample && sampleToken.current){
            sessionStorage.setItem(key,JSON.stringify({...draft,sampleToken:sampleToken.current,owner:user?.uid}))
          }else sessionStorage.removeItem(key)
        }
        if(!data.sample){
          const params = new URLSearchParams(location.search)
          for (const field of ['selection','resumed','cancelled','resume','manual','verifiedReturn','from','title','sourceLanguage']) params.delete(field)
          history.replaceState(history.state, '', location.pathname + (params.size ? '?' + params : ''))
        }
      } catch { if(data.sample)setDraftUnavailable(true) }

      // Track successful translation completion
      if (catalogContext?.manualOs) track('os_manual_done',{os:catalogContext.manualOs})
      searchStep(catalogContext?.finder,'done')
      analytics.translationCompleted(
        data.sourceLanguage || sourceLanguage,
        data.targetLanguage || targetLanguage,
        duration,
        data.subtitleCount || subtitleCount || 0,
        data.paymentKind === 'free', { ...trace.outcome(), ...imported }
      )

      // Storage pressure must never turn a delivered translation into a failed one.
      if (translatedContent) {
        try {
          sessionStorage.removeItem('originalContent')
          sessionStorage.setItem('translatedContent', translatedContent)
          sessionStorage.setItem('previewData', JSON.stringify({
            originalFile: result.originalFileName, seriesEnabled, seriesId: catalogContext?.seriesId, publicTitle: catalogContext?.title,
            aiService: 'google',
            translatedFileName: result.translatedFileName,
            sourceLanguage: data.sourceLanguage || sourceLanguage,
            targetLanguage: data.targetLanguage || targetLanguage, targetVariant: data.targetVariant || targetVariant,
          }))
        } catch { /* Download and sharing use the in-memory result. */ }
      }

      // Trigger global credits refresh for header
      window.dispatchEvent(new CustomEvent('refreshCredits'))
    }
  }

  // Probe by attempt, never by title or by "most recent file". A navigation
  // aborts only the probes. The next visit can resume without any new debit.
  useEffect(() => {
    if (recovery && !authLoading && recovery.uid !== user?.uid) { setWaiting(false); setRecovery(null); return }
    if (!recovery || !waiting || !user || recovery.uid !== user.uid) return
    const controller = new AbortController()
    const { signal } = controller
    void recoverTranslation(recovery.token, authFetch, signal).then(async response => {
      if (signal.aborted) return
      if (response.status === 'unconfirmed') {
        setWaiting(false)
        track('recovery_unconfirmed')
        return
      }
      if (response.status === 'completed') {
        const { data } = response
        setSourceLanguage(data.sourceLanguage || 'auto')
        setTargetLanguage(data.targetLanguage)
        setVariantChoice(data.targetVariant || '')
        setTranslationModel(data.translationModel === 'premium' ? 'premium' : 'standard')
        setSubtitleCount(data.sample?.total || data.subtitleCount)
        await handleTranslationComplete(data)
        track('recovery_done')
      } else {
        setTranslationResult({ status: 'error', error: tr('No completed file was found. Check your history before trying again.') })
        setCreditRequest(n => n + 1)
        track('recovery_failed')
      }
      forgetAttempt(recovery.token)
      setWaiting(false)
      setRecovery(null)
    }).catch(() => { if (!signal.aborted) setWaiting(false) })
    return () => controller.abort()
  }, [recovery, waiting, user?.uid, authLoading])

  const handleDownload = async () => {
    if (!translationResult?.downloadUrl) return

    // Track file download
    analytics.fileDownloaded(
      translationResult.translatedFileName?.split('.').pop() || 'srt',
      targetLanguage, { ...trace.outcome(), ...imported }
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
        setTimeout(() => URL.revokeObjectURL(url), 30000)
      }
      searchStep(catalogContext?.finder,'download')
      if(sample)track('sample_download',{model:translationModel})
      setDownloaded(true)
    } catch (error) {
      console.error('Download failed:', error)
      // Fallback: open in new tab
      if (translationResult.downloadUrl) {
        window.open(translationResult.downloadUrl, '_blank')
      }
    }
  }

  const openEditor = async () => {
    if (!translationResult?.translatedContent) return
    try {
      sessionStorage.removeItem('originalContent')
      sessionStorage.setItem('translatedContent', translationResult.translatedContent)
      sessionStorage.setItem('previewData', JSON.stringify({
        originalFile: selectedFile?.name || 'unknown.srt', seriesEnabled, seriesId: catalogContext?.seriesId, publicTitle: catalogContext?.title,
        sourceLanguage: sourceLanguage === 'auto' ? 'Auto-detect' : sourceLanguage,
        targetLanguage, targetVariant, aiService: 'google',
        translatedFileName: translationResult.translatedFileName || 'translated.srt',
      }))
      if (sample) sessionStorage.setItem('originalContent',SubtitleProcessor.generateSRT(sourceCues.current.slice(0,sample.count)))
      else if (selectedFile) sessionStorage.setItem('originalContent', await selectedFile.text())
      router.push(localPath(langPrefix + '/preview'))
    } catch {
      toast.error(isCs ? 'Náhled nelze otevřít. Stáhněte SRT.' : tr("Preview unavailable. Download your SRT instead."))
    }
  }

  const preview = (!completed || previewCues.length > 0) && (
    <FilePreview cursor={sample?cursor:undefined} key={(selectedFile?.name || 'empty') + String(completed)} cues={previewCues} done={completed} anime={catalogContext?.anime} />
  )

  return (
    <ErrorBoundary>
      <div ref={formRef} className={'sb-studio scroll-mt-24' + (completed ? ' sb-completed' : '')}>
        <div className="sb-work-card">
          <div className="sb-work-body">
            {recovery && !completed && <div role="status" className="space-y-4">
              <h2 className="text-xl font-semibold">{waiting ? tr('Checking your translation…') : tr('Waiting for confirmation')}</h2>
              <p>{tr('We are checking the original request. No new translation or charge will be started.')}</p>
              {!waiting && <Button onClick={() => setWaiting(true)}>{tr('Check again')}</Button>}
              <a className="block text-primary underline" href={localPath('/dashboard#translations')}>{tr('Translation History')}</a>
              {!waiting && <button className="text-sm underline" onClick={() => {
                forgetAttempt(recovery.token)
                setRecovery(null)
                handleFileRemove()
              }}>{tr('Choose another file')}</button>}
            </div>}
            {!completed && !isTranslating && !recovery && <>
              <section className="sb-step">
                <div className="sb-step-label">
                  <span className={selectedFile ? 'is-ready' : ''}>{selectedFile ? <Check size={16}/> : '1'}</span>
                  <h2>{tr('Subtitle file')}</h2>
                  {!selectedFile && <a className="sb-help-link" href={localPath('/subtitles-search')}><Search size={16}/>{tr('Find subtitles')}</a>}
                </div>
                {selectedFile && selectedFile===nextFile.current && <p role="status" className="mb-3 text-sm font-medium">{tr('Next file ready. Your language and quality settings are saved.')}</p>}
              {checkingFile && <p role="status">{tr('Restoring your file…')}</p>}
                {returnHint==='signin' && !selectedFile && <div role="status" className="mb-3 space-y-2 text-sm">
                  <p>{tr('Return to the original tab or sign in with the same account to recover this file.')}</p>
                  <a className="inline-flex min-h-11 items-center font-semibold text-primary underline" href={localPath('/login?redirect='+encodeURIComponent(location.pathname+location.search))}>{tr('Sign In')}</a>
                </div>}
                {restoreFailed && !selectedFile && <p role="status" className="mb-3 text-sm text-amber-800 dark:text-amber-300">
                  {returnHint==='expired' ? tr('The recovery link has expired. Choose the file again.') : tr('This file is no longer available. Please select it again.')}
                </p>}
                {catalogContext && !selectedFile && <p className="mb-3 text-sm text-muted-foreground">
                  <strong>{catalogContext.title}</strong> · {tr('Choose the saved subtitles from your Downloads folder.')}
                </p>}
                <FileUpload mediaTarget={targetLanguage} mediaModel={translationModel} mediaVariant={targetVariant} fallbackEncoding={sourceLanguage === 'auto' ? undefined : EncodingUtils.ENCODING_BY_LANGUAGE[sourceLanguage]?.[1]}
                  locale={locale} title={catalogContext?.title} count={subtitleCount}
                  onFileSelect={handleFileSelect} onFileRemove={handleFileRemove} selectedFile={selectedFile} disabled={isTranslating || checkingFile} />
                {selectedFile && seriesRef(catalogContext?.title || selectedFile.name) && <div className="mt-3">
                  <SeriesMemoryOption enabled={seriesEnabled} onChange={setSeriesEnabled} disabled={isTranslating} />
                </div>}
                {(resumed || restoredAcrossTabs) && selectedFile && <p role="status" className="mt-3 text-sm font-medium text-emerald-700 dark:text-emerald-300">
                  {tr('Your file and settings are restored. Review the cost and start when ready.')}
                </p>}
                {draftUnavailable && !user && <p role="status" className="mt-3 text-sm text-amber-700 dark:text-amber-300">
                  {tr('After signing in, select your file again.')}
                </p>}
              </section>
              <section className="sb-step">
                <div className="sb-step-label">
                  <span className={targetLanguage && selectedFile ? 'is-ready' : ''}>{targetLanguage && selectedFile ? <Check size={16}/> : '2'}</span>
                  <h2>{tr('Languages')}</h2>
                </div>
                <div className="sb-lang-pair">
                  {(['source', 'target'] as const).map(kind => {
                    const input = kind === 'source'
                    const value = input ? sourceLanguage : targetLanguage
                    const label = input ? tr('From') : tr('Translate to')
                    return <div key={kind} className="min-w-0">
                      <div className="sb-language-caption">
                        <span>{label}</span>
                        {value && value !== 'auto' && <button type="button" aria-pressed={isFavorite(value)}
                          onClick={() => toggleFavorite(value)} aria-label={tr('Favorite ·') + ' ' + label}>
                          <Star size={16} className={isFavorite(value) ? 'fill-amber-400 text-amber-500' : ''} />
                        </button>}
                      </div>
                      <MobileLanguagePicker label={label} locale={locale} value={value}
                        onInteraction={trace.language(input ? 'source' : 'target')}
                        onChange={input ? setSourceLanguage : chooseTarget} favorites={favoriteLanguages}
                        automatic={input} exclude={input ? targetLanguage : sourceLanguage} />
                    </div>
                  })}
                  <ArrowRight className="sb-direction" size={19} />
                </div>
                <VariantPicker language={targetLanguage} value={targetVariant} onChange={value => { trace.variant(); setVariantChoice(value) }} />
              </section>
              {showSignup && <div className="mb-5 rounded-xl border bg-muted/40 p-3 sm:p-4">
                <p className="font-semibold">{trial ? tr('Try a free 5-minute sample') : tr('This short file is free')}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {trial ? tr('Download the sample for free. Finish the full file with credits.') : tr('No card needed. Review the settings before you start.')}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                  <Button ref={trace.cta} className="h-auto min-h-12 flex-auto whitespace-normal rounded-xl py-2 text-base" onClick={() => {
                    trace.click('signup_click')
                    window.location.href = localPath('/register?redirect=' + encodeURIComponent(window.location.pathname + window.location.search))
                  }}>{tr('Create a free account')} <ArrowRight className="ms-2 h-4 w-4 shrink-0" /></Button>
                  <a className="mx-auto inline-flex min-h-11 items-center px-3 text-sm font-semibold text-primary underline"
                    onClick={() => trace.click('signin_click')} href={localPath('/login?redirect=' + encodeURIComponent(window.location.pathname + window.location.search))}>{tr('Sign In')}</a>
                </div>
              </div>}
              <fieldset className="sb-step">
                <legend className="sb-step-label"><span>3</span>{tr('Translation quality')}</legend>
                {!showSignup && !authLoading && (freeTranslationAvailable || !user) && (
                  <p className="sb-trial-rate"><Check size={17} />{offered && !trial ? tr('This short file is free') : tr('5-minute sample · Standard or Premium · No card needed')}</p>
                )}
                {trial && <p className="mb-3 text-sm text-muted-foreground">{tr('Sample ends at %1. The prices below are for the full file.',trial.end.split(/[.,]/)[0])}</p>}
                <QualityChoice value={translationModel} onChange={model => { trace.quality(model); setTranslationModel(model) }} count={subtitleCount} />
              </fieldset>
              {creditError && <p role="alert" className="text-sm text-destructive">
                {tr('Could not check your balance.')} <button className="min-h-11 underline" onClick={() => setCreditRequest(n => n + 1)}>{tr('Try again')}</button>
              </p>}
              {user && !freeTranslationAvailable && !authLoading && !creditError && !insufficient && userCredits !== null &&
                <div className="sb-price-line" aria-live="polite">
                    <span>{tr('Balance')} · {creditText(userCredits, uiLocale, tr)}</span>
                    {estimatedCost !== null && <strong>{tr('Translation Cost')} · {creditText(estimatedCost, uiLocale, tr)}</strong>}
                    <CreditPicker source="translator" balance={userCredits} cost={estimatedCost || 0}
                      preserveTab={!selectedFile || draftUnavailable} className="min-h-11 bg-transparent px-1 text-primary underline hover:bg-transparent"/>
                </div>}
              {insufficient && userCredits !== null && estimatedCost !== null && (
                <FileOffer continuing={!!selectedFile && selectedFile===nextFile.current} source="translator" balance={userCredits} cost={estimatedCost} preserveTab={draftUnavailable}
                  episodes={EPISODE_FILE_PATTERN.test(catalogContext?.title || selectedFile?.name || '')} />
              )}
            </>}
            <div className="empty:hidden">
              {phone && isTranslating && <div className="space-y-3 py-2" role="status">
                <div className="flex items-center justify-between font-semibold">
                  <span>{translationProgress.stage === 'researching' ? tr('Reading dialogue and identifying speakers…') : tr('Translating…')}</span>
                  <span>{Math.round(translationProgress.progress)} %</span>
                </div>
                <Progress value={translationProgress.progress} className="h-2" aria-label={isCs ? 'Průběh překladu' : tr("Translation progress")} />
                {translationProgress.context?.style && <details className="rounded-lg border p-3 text-sm">
                  <summary className="cursor-pointer font-medium">{tr('Dialogue style')}</summary>
                  <bdi className="mt-1 block">{translationProgress.context.style}</bdi>
                </details>}
                <p className="text-sm text-muted-foreground">{isCs ? 'Nechte tuto stránku otevřenou. Pokud se připojení přeruší, zkontrolujte historii překladů.' : tr("Keep this tab open. If the connection drops, check your translation history.")}</p>
              </div>}
              {!completed && !phone && isTranslating && <ContextualTranslationProgress
                progress={translationProgress} model={translationModel}
              />}
            </div>

            {translationResult?.status === 'completed' ? (
              <div className="sb-ready space-y-3">
                <div role="status" className="space-y-1">
                  <h1 className="sb-subhead">{sample ? tr('Your free sample is ready') : tr('Your subtitles are ready')}</h1>
                  <p className="font-medium [overflow-wrap:anywhere]"><bdi>{catalogContext?.title || translationResult.originalFileName}</bdi></p>
                  <p className="text-sm text-muted-foreground">
                    {sourceLanguage === 'auto' ? tr('Detect automatically') : languageName(sourceLanguage, uiLocale)}
                    {' → '}{languageName(targetLanguage, uiLocale)} · {sample ? (translationModel==='premium'?'Premium':'Standard') : tr('Subtitles: %1', subtitleCount || 0)}
                    {!sample && <> · {tr('%1 seconds', seconds)}</>}
                  </p>
                </div>
                {sample && <>
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-1 text-sm font-medium">
                      <span>{tr('%1 of %2 subtitles translated',sample.count.toLocaleString(uiLocale),sample.total.toLocaleString(uiLocale))}</span>
                      <bdi dir="ltr" className="font-mono text-xs">{sample.end.split(/[.,]/)[0]}</bdi>
                    </div>
                    <Progress value={100*sample.count/sample.total} className="h-1.5 [&>div]:bg-primary" aria-label={tr('Translation progress')}/>
                  </div>
                  <SampleLines cursor={cursor} original={sourceCues.current} translated={previewCues} />
                </>}
                <Button
                  variant={sample?'outline':'default'}
                  onClick={handleDownload}
                  className="flex h-auto min-h-12 w-full items-center justify-center gap-2 whitespace-normal rounded-xl text-base"
                  size="lg"
                >
                  <Download className="h-5 w-5" />
                  {sample ? tr('Download sample SRT') : phone ? tr("Download SRT") : tr("Download Translated Subtitles")}
                </Button>
                {sample && <>
                  {!selectedFile ? <p role="status">{tr('This file is no longer available. Please select it again.')}</p>
                    : creditError ? <button className="min-h-11 underline" onClick={()=>setCreditRequest(n=>n+1)}>{tr('Could not check your balance.')} {tr('Try again')}</button>
                    : checking || userCredits===null ? <p role="status">{tr('Checking account…')}</p>
                    : userCredits<fullCost ? <FileOffer sample source="translator" cost={fullCost} balance={userCredits} preserveTab={draftUnavailable}/>
                    : <div className="space-y-2 rounded-xl border border-primary/25 bg-primary/5 p-4">
                      <p className="text-sm">{tr('Balance')} · {creditText(userCredits,uiLocale,tr)}</p>
                      <Button type="button" ref={trace.cta} className="h-auto min-h-12 w-full gap-2 whitespace-normal rounded-xl" onClick={()=>handleTranslate(true)}>
                        {tr('Finish translation · %1',creditText(fullCost,uiLocale,tr))}<ArrowRight size={18} className="shrink-0 rtl:rotate-180"/>
                      </Button>
                    </div>}
                </>}
                {!sample && downloaded && translationResult.paymentKind==='free' && <ContinueAfterFree
                  balance={checking ? null : userCredits} hideOffer={hideOffer} seriesId={catalogContext?.seriesId}
                  onFile={handleFileSelect} source={sourceLanguage} target={targetLanguage} variant={targetVariant}
                  model={translationModel} count={subtitleCount || 0} title={catalogContext?.title}
                  seriesEnabled={seriesEnabled} anime={catalogContext?.anime}
                  encoding={sourceLanguage==='auto'?undefined:EncodingUtils.ENCODING_BY_LANGUAGE[sourceLanguage]?.[1]} />}
                {phone && <MobileResult locale={locale} result={translationResult} outcome={() => ({ ...trace.outcome(), ...imported })} />}

                {phone && preview && <details className="sb-inline-preview">
                  <summary>{tr('Preview')}</summary>
                  {preview}
                </details>}
                <SeriesMemoryStatus status={translationResult.seriesContext} />
                {translationResult.contextFallback && <p role="status" className="text-sm text-amber-700 dark:text-amber-300">{tr('Scene analysis unavailable. Using nearby dialogue.')}</p>}
                {translationResult.review && translationResult.review.count > 0 && (
                  <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">
                    {tr('Check these subtitle numbers in the editor for unchanged text or timing issues: %1',
                      translationResult.review.indices.join(', ') + (translationResult.review.count > 10 ? '…' : ''))}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    onClick={openEditor}
                    variant="outline"
                    className="h-auto min-h-11 gap-2 whitespace-normal px-2"
                  >
                    <Eye className="h-4 w-4" />
                    {isCs ? 'Upravit' : tr("Edit & Preview")}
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
                          toast.error(tr("Failed to load subtitles for PiP overlay"))
                          return
                        }
                      }

                      if (subtitleContent) {
                        try {
                          sessionStorage.setItem('pipSubtitles', subtitleContent)
                          sessionStorage.setItem('pipSubtitleFileName', translationResult.translatedFileName || 'translated.srt')
                          router.push(localPath(langPrefix + '/video-tools'))
                        } catch {
                          toast.error(isCs ? 'Překryv není dostupný. Stáhněte SRT.' : tr("Overlay unavailable. Download your SRT instead."))
                        }
                      } else {
                        toast.error(tr("No subtitle content available for PiP overlay"))
                      }
                    }}
                    variant="outline"
                    className="h-auto min-h-11 gap-2 whitespace-normal px-2"
                  >
                    <PictureInPicture2 className="h-4 w-4" />
                    {isCs ? 'Překryv PiP' : tr("PiP Overlay")}
                  </Button>
                </div>

                <AfterTranslation sample={!!sample} hideOffer={hideOffer} onOfferHidden={setHideOffer} anime={catalogContext?.anime} seriesEnabled={seriesEnabled} seriesId={catalogContext?.seriesId} source={sourceLanguage} target={targetLanguage} variant={targetVariant}
                  model={translationModel} count={subtitleCount || 0} title={catalogContext?.title} job={translationResult.id}
                  filename={translationResult.originalFileName || ''} balance={checking ? null : userCredits} downloaded={downloaded}
                  free={translationResult.paymentKind === 'free'} onNew={handleFileRemove} onEdit={openEditor} />
              </div>
            ) : (
              !showSignup && !recovery && !insufficient && !isTranslating && selectedFile && <Button
                ref={trace.cta}
                onClick={async () => {
                  const returnTo = `${window.location.pathname}${window.location.search}`
                  if (!user) return
                  if (!user.emailVerified && !(await refreshEmailVerification())) {
                    trace.click('verify_click')
                    window.location.href = localPath(`/verify-email?redirect=${encodeURIComponent(returnTo)}`)
                    return
                  }
                  handleTranslate()
                }}
                disabled={!selectedFile || !targetLanguage || isTranslating || checking || insufficient}
                className="sb-next h-auto min-h-12 w-full whitespace-normal rounded-xl px-3 py-3 text-base"
                size="lg"
              >
                {isTranslating ? (isCs ? 'Překládám…' : tr("Translating…"))
                  : !selectedFile ? (isCs ? 'Vyberte soubor titulků' : tr("Choose a subtitle file"))
                  : !targetLanguage ? (isCs ? 'Vyberte cílový jazyk' : tr("Choose a target language"))
                  : creditError ? (isCs ? 'Zůstatek není k dispozici' : tr("Balance unavailable"))
                  : checking ? (isCs ? 'Ověřuji účet…' : tr("Checking account…"))
                  : !user ? (isCs ? 'Registrovat a přeložit' : tr("Sign up to translate"))
                  : !user.emailVerified ? (isCs ? 'Ověřit e-mail' : tr("Verify email to start"))
                  : insufficient ? (isCs ? 'Nedostatek kreditů' : tr("Insufficient Credits"))
                  : estimatedCost === 0 ? (trial ? tr('Translate free sample') : tr('Translate for free'))
                  : (isCs ? 'Spustit překlad' : tr("Start translation"))}
              </Button>
            )}

            {!completed && !recovery && !isTranslating && trial && user?.emailVerified && userCredits!==null && userCredits>=fullCost && targetLanguage &&
              <Button variant="outline" type="button" className="mt-2 h-auto min-h-11 w-full whitespace-normal" onClick={()=>handleTranslate(true)}>
                {tr('Finish translation · %1',creditText(fullCost,uiLocale,tr))}
              </Button>}
            {translationResult?.status === 'error' && (
              <div ref={errorRef} role="alert" className="scroll-mt-20 p-4 bg-destructive/10 border border-destructive/20 rounded-lg">
                <div className="flex items-center gap-2 text-destructive">
                  <AlertCircle className="h-4 w-4" />
                  <span className="font-medium">{isCs ? 'Překlad se nepodařilo dokončit' : tr("Translation interrupted")}</span>
                </div>
                <p className="mt-1 [overflow-wrap:anywhere]">{translationResult.error}</p>
                <a className="mt-2 inline-flex min-h-11 items-center font-medium text-primary underline" href={localPath(langPrefix + '/dashboard#translations')}>
                  {isCs ? 'Před dalším pokusem zkontrolovat historii' : tr("Check history before retrying")}
                </a>
              </div>
            )}

          </div>
        </div>
        {!recovery && !(phone && completed) && preview}
      </div>
    </ErrorBoundary>
  )
}
