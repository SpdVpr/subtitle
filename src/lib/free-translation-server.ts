import 'server-only'

import { createHash, randomUUID } from 'crypto'
import { FieldValue } from 'firebase-admin/firestore'
import { getAdminDb } from '@/lib/firebase-admin'
import { serverTrialDecision } from '@/lib/registration-server'
import {
  TranslationModel,
  getTranslationCredits,
} from '@/lib/credit-policy'

export interface TranslationPaymentReservation {
  jobId?: string
  kind: 'free' | 'credits'
  claimId?: string
  creditsCharged: number
}

// Both entry points must test the same allowance against a fresh snapshot.
export function activeFreeClaim(user:FirebaseFirestore.DocumentData) {
  const at=user.freeTranslationClaimedAt?.toMillis?.() ?? user.freeTranslationClaimedAt?.getTime?.()
  return Boolean(user.freeTranslationClaimId && at && Date.now()-at < 15*60*1000)
}

export function firstFileAvailable(user:FirebaseFirestore.DocumentData) {
  return !user.freeTranslationUsed && !activeFreeClaim(user) &&
    Number(user.usage?.translationsUsed || 0)===0 &&
    Number(user.registrationTracking?.suspiciousScore || 0)<50
}

export const firstVideoRef = (uid:string)=>getAdminDb().collection('transcription_cache').doc('first-video-'+uid)
export const transcriptHash = (srt:string)=>createHash('sha256').update(srt).digest('hex')

// Kept server-only. A client-generated ID is scoped to the verified user and
// cannot be used to look up another user's file, even if copied between accounts.
export function attemptKey(uid: string, token: unknown) {
  if (typeof token !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(token)) return null
  return createHash('sha256').update(JSON.stringify([uid, token.toLowerCase()])).digest('hex')
}

export async function reserveTranslationPayment(options: {
  attempt?: FormDataEntryValue | null
  userId: string
  subtitleCount: number
  model: TranslationModel
  maxCredits?: number
  videoTranscript?: string
  paidFull?: boolean
  description: string
}): Promise<TranslationPaymentReservation> {
  const { userId, subtitleCount, model, description } = options
  const db = getAdminDb()
  const userRef = db.collection('users').doc(userId)
  const claimId = randomUUID()
  const creditsRequired = getTranslationCredits(subtitleCount, model)
  const key = attemptKey(userId, options.attempt)
  if (options.attempt != null && !key) throw new Error('INVALID_ATTEMPT')
  const attempt = key ? db.collection('translation_attempts').doc(key) : null
  const jobId = attempt ? db.collection('translation_jobs').doc().id : undefined
  const creditTransactionRef = db.collection('credit_transactions').doc()

  return db.runTransaction(async (tx) => {
    // The marker and the free claim or credit debit commit together. Replayed
    // POSTs, including concurrent ones, can only read the original result.
    if (attempt && (await tx.get(attempt)).exists) throw new Error('ATTEMPT_EXISTS')
    const userSnap = await tx.get(userRef)
    if (!userSnap.exists) throw new Error('USER_NOT_FOUND')

    const user = userSnap.data() || {}
    // A completed video consumes the shared allowance. Its *exact* transcript
    // may still be translated once. Never trust a client-supplied digest.
    const included = options.videoTranscript !== undefined
    if (included) {
      const grant = (await tx.get(firstVideoRef(userId))).data()
      if (!user.freeTranslationUsed || activeFreeClaim(user) || !grant?.complete || grant.translated ||
          !(grant.expires?.toMillis?.()>Date.now()) || grant.hash!==transcriptHash(options.videoTranscript!))
        throw Error('TRANSLATION_LIMIT')
    }
    const canUseFreeTranslation = !options.paidFull && subtitleCount>0 && (included ||
      (firstFileAvailable(user) && await serverTrialDecision(userId,tx)===true))

    if (attempt && jobId) tx.create(attempt, { jobId, createdAt: FieldValue.serverTimestamp() })
    if (canUseFreeTranslation) {
      const claim = included ? 'video:'+claimId : claimId
      tx.update(userRef, {
        freeTranslationClaimId: claim,
        freeTranslationClaimedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      })
      return { kind: 'free', jobId, claimId:claim, creditsCharged: 0 }
    }

    // An automatic follow-up must never exceed the quote, including when a
    // second tab has consumed a previously free translation in the meantime.
    if ((options.paidFull && options.maxCredits === undefined) ||
        (options.maxCredits !== undefined && creditsRequired > options.maxCredits))
      throw new Error('TRANSLATION_LIMIT')

    const currentBalance = Number(user.creditsBalance || 0)
    if (currentBalance < creditsRequired) {
      throw new Error(`INSUFFICIENT_CREDITS:${creditsRequired}:${currentBalance}`)
    }

    tx.update(userRef, {
      creditsBalance: currentBalance - creditsRequired,
      updatedAt: FieldValue.serverTimestamp(),
    })
    tx.set(creditTransactionRef, {
      userId,
      type: 'debit',
      credits: creditsRequired,
      description,
      createdAt: FieldValue.serverTimestamp(),
    })

    return { kind: 'credits', jobId, creditsCharged: creditsRequired }
  })
}

export async function completeFreeTranslation(userId: string, claimId: string, preview = false): Promise<void> {
  const db = getAdminDb()
  const userRef = db.collection('users').doc(userId)
  await db.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef)
    if (!userSnap.exists || userSnap.get('freeTranslationClaimId') !== claimId) return
    if (claimId.startsWith('video:')) {
      tx.set(firstVideoRef(userId),{translated:true},{merge:true})
    }
    tx.update(userRef, {
      freeTranslationUsed: true,
      ...(!claimId.startsWith('video:') && {freeTranslationCompletedAt: FieldValue.serverTimestamp()}),
      freeTranslationClaimId: FieldValue.delete(),
      freeTranslationClaimedAt: FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    })
  })

  try {
    await db.collection('notifications').doc(`free_translation_complete_${userId}`).set({
      userId,
      type: 'first_translation_completed',
      title: preview ? 'Your subtitle preview is ready' : 'Your first translation is ready',
      message: preview ? 'Download the free sample or finish the full file with credits.' : 'Keep your result. If SubtitleBot worked for you, continue with pay-as-you-go credits that never expire.',
      url: '/buy-credits',
      read: false,
      createdAt: new Date().toISOString(),
    }, { merge: true })
  } catch (error) {
    console.warn('Failed to create free-translation lifecycle notification:', error)
  }
}

export async function releaseFreeTranslation(userId: string, claimId: string): Promise<void> {
  const db = getAdminDb()
  const userRef = db.collection('users').doc(userId)
  await db.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef)
    if (!userSnap.exists || userSnap.get('freeTranslationClaimId') !== claimId) return
    tx.update(userRef, {
      freeTranslationClaimId: FieldValue.delete(),
      freeTranslationClaimedAt: FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    })
  })
}
