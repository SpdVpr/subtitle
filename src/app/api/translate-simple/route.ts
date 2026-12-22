import { translateFile } from '@/lib/subtitle-sample-server'
import { openSeries } from '@/lib/series-store'
import { measureTranslation } from '@/lib/ai-usage-server'
import { targetVariantFor, translatedName } from '@/lib/translation-variants'
import { reviewTranslation } from '@/lib/translation-review'
import { NextRequest, NextResponse } from 'next/server'
import { SubtitleProcessor } from '@/lib/subtitle-processor'
import { PremiumTranslationService } from '@/lib/premium-translation-service'
import { verifyUser } from '@/lib/user-auth-server'
import { isLlmConfigured } from '@/lib/llm'
import {
  completeFreeTranslation,
  releaseFreeTranslation,
  reserveTranslationPayment,
  type TranslationPaymentReservation,
} from '@/lib/free-translation-server'
import type { TranslationModel } from '@/lib/credit-policy'

export async function GET() {
  return NextResponse.json({ message: 'Simple translate endpoint is working' })
}

export async function POST(request: NextRequest) {
  let reservation: TranslationPaymentReservation | null = null
  let userId = ''
  let fileName = 'subtitle file'

  try {
    const authUser = await verifyUser(request)
    if (!authUser) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
    if (!authUser.emailVerified) {
      return NextResponse.json({ error: 'Email verification required.', code: 'EMAIL_NOT_VERIFIED' }, { status: 403 })
    }
    userId = authUser.uid

    const formData = await request.formData()
    const limit=formData.get('maxCredits')
    if(limit!==null && (typeof limit!=='string'||!/^\d{1,5}(\.5)?$/.test(limit)))return NextResponse.json({error:'Invalid translation limit.'},{status:400})
    const title = formData.get('publicTitle')
    const publicTitle = typeof title === 'string' ? title.trim().slice(0, 120) : ''
    const file = formData.get('file') as File | null
    const targetLanguage = (formData.get('targetLanguage') as string) || 'cs'
    const sourceLanguage = (formData.get('sourceLanguage') as string) || 'auto'
    const requestedVariant = formData.get('targetVariant')
    const targetVariant = targetVariantFor(targetLanguage, requestedVariant)
    if (requestedVariant && !targetVariant) {
      return NextResponse.json({ error: 'Invalid language variant.' }, { status: 400 })
    }
    const model: TranslationModel = formData.get('translationModel') === 'premium' ? 'premium' : 'standard'
    if (!file) return NextResponse.json({ error: 'No file uploaded' }, { status: 400 })
    fileName = file.name

    if (!isLlmConfigured()) return NextResponse.json({ error: 'Translation service is not configured.' }, { status: 500 })

    const entries = SubtitleProcessor.parseSubtitleFile(await file.text(), file.name)
    if (!entries.length) return NextResponse.json({ error: 'No valid subtitles found in file' }, { status: 400 })

    try {
      reservation = await reserveTranslationPayment({
        attempt: formData.get('attempt'),
        paidFull: formData.get('full')==='1',
        maxCredits: limit===null?undefined:Number(limit),
        userId,
        subtitleCount: entries.length,
        model,
        description: `${model} translation: ${entries.length} subtitles`,
      })
    } catch (error) {
      const [code, required = '0', available = '0'] = (error instanceof Error ? error.message : '').split(':')
      const message = code === 'INSUFFICIENT_CREDITS'
          ? `Insufficient credits. Required: ${Number(required).toFixed(1)}, available: ${Number(available).toFixed(1)}.`
          : 'Failed to reserve translation payment.'
      return NextResponse.json({ error: message, code }, { status: 402 })
    }

    const startTime = Date.now()
    const operation = measureTranslation(model)
    operation.kind = reservation.kind
    const translator = new PremiumTranslationService(model, operation.meter)
    const series = await openSeries(userId, publicTitle || file.name, targetVariant || targetLanguage,
      formData.get('seriesId'), formData.get('seriesContext') !== 'off', entries)
    const {sample,translated:translatedEntries}=await translateFile({
      uid:userId,source:sourceLanguage||'en',target:targetVariant||targetLanguage,title:publicTitle||file.name,
      series,seriesId:formData.get('seriesId'),entries,operation,imported:formData.get('imported')==='1',
      video:false, translator:translator
    })
    if(reservation.jobId)operation.job=reservation.jobId
    operation.completed = true
    const translatedContent = SubtitleProcessor.generateSRT(translatedEntries, sample ? undefined : targetVariant || targetLanguage)
    const outputName = translatedName(file.name, targetLanguage, targetVariant)
    const translatedFileName = sample ? outputName.replace(/\.srt$/i,'.preview.srt') : outputName

    const { TranslationJobService, UserService } = await import('@/lib/database-admin')
    const jobId = await TranslationJobService.createJob({
      userId,
      type: 'single',
      status: 'completed',
      ...(publicTitle ? { publicTitle } : {}),
      ...(sample ? { sample } : {}),
      translationModel: model,
      paymentKind: reservation.kind,
      creditsCharged: reservation.creditsCharged,
      originalFileName: file.name,
      originalFileSize: file.size,
      sourceLanguage: sourceLanguage || undefined,
      targetLanguage,
      ...(targetVariant ? { targetVariant } : {}),
      aiService: 'google',
      translatedFileName,
      translatedContent,
      subtitleCount: translatedEntries.length,
      characterCount: translatedContent.length,
      processingTimeMs: Date.now() - startTime,
      completedAt: new Date() as any,
    }, reservation.jobId)
    await UserService.updateUsage(userId, { translationsUsed: 1, lastActive: new Date() })
    if (reservation.kind === 'free' && reservation.claimId) {
      await completeFreeTranslation(userId, reservation.claimId, !!sample)
    }

    const seriesContext = sample ? undefined : await series?.save(translator.contribution)
    return NextResponse.json({
      type: 'result', sample, seriesContext,
      status: 'completed',
      translatedContent,
      translatedFileName,
      targetLanguage, targetVariant,
      contextFallback: translator.contextFallback,
      review: reviewTranslation(entries.slice(0,translatedEntries.length), translatedEntries),
      subtitleCount: translatedEntries.length,
      creditsUsed: reservation.creditsCharged,
      paymentKind: reservation.kind,
      jobId,
      processingTimeMs: Date.now() - startTime,
    })
  } catch (error) {
    try {
      if (reservation?.kind === 'free' && reservation.claimId) {
        await releaseFreeTranslation(userId, reservation.claimId)
      } else if (reservation?.creditsCharged) {
        const { UserService } = await import('@/lib/database-admin')
        await UserService.adjustCredits(userId, reservation.creditsCharged, `Full refund for failed translation: ${fileName}`)
      }
    } catch (refundError) {
      console.error('Failed to release/refund fallback translation:', refundError)
    }
    if (reservation?.jobId) {
      // A reconnect must learn that the fallback ended, even when it failed.
      const { getAdminDb } = await import('@/lib/firebase-admin')
      await getAdminDb().collection('translation_jobs').doc(reservation.jobId).create({
        userId, status: 'failed', type: 'single', originalFileName: fileName, createdAt: new Date(),
      }).catch(() => undefined)
    }
    console.error('Simple translation failed:', error)
    return NextResponse.json({ error: 'Translation failed. Your payment reservation was released.' }, { status: 500 })
  }
}
