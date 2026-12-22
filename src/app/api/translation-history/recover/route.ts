import { NextRequest } from 'next/server'
import { verifyUser } from '@/lib/user-auth-server'
import { getAdminDb } from '@/lib/firebase-admin'
import { attemptKey } from '@/lib/free-translation-server'
import { TranslationJobService } from '@/lib/database-admin'

const reply = (data: unknown, status: number) => Response.json(data, {
  status, headers: { 'Cache-Control': 'private, no-store' },
})

// A probe never starts the model or changes a reservation. The client cannot
// supply a user ID, filename or arbitrary path to recover somebody else's job.
export async function POST(request: NextRequest) {
  const user = await verifyUser(request)
  if (!user) return reply({ status: 'unauthorized' }, 401)
  const body = await request.json().catch(() => null)
  const key = attemptKey(user.uid, body?.attempt)
  if (!key) return reply({ status: 'invalid' }, 400)
  try {
    const db = getAdminDb()
    const attempt = await db.collection('translation_attempts').doc(key).get()
    const id = attempt.get('jobId')
    if (!id) return reply({ status: 'missing' }, 404)
    const job = (await db.collection('translation_jobs').doc(id).get()).data()
    if (job && job.userId !== user.uid) return reply({ status: 'missing' }, 404)
    if (job?.status === 'failed') return reply({ status: 'failed' }, 200)
    if (job?.status !== 'completed') return reply({ status: 'processing' }, 202)
    // The job metadata can precede the Storage upload by a few seconds.
    const translatedContent = await TranslationJobService.getTranslatedContent(id)
    if (!translatedContent) return reply({ status: 'processing' }, 202)
    return reply({
      status: 'completed', jobId: id, translatedContent,
      translatedFileName: job.translatedFileName, originalFileName: job.originalFileName,
      targetLanguage: job.targetLanguage, targetVariant: job.targetVariant || '',
      sourceLanguage: job.sourceLanguage || 'auto', translationModel: job.translationModel,
      sample: job.sample, paymentKind: job.paymentKind, creditsCharged: job.creditsCharged,
      subtitleCount: job.subtitleCount, processingTimeMs: job.processingTimeMs,
    }, 200)
  } catch {
    return reply({ status: 'unavailable' }, 503)
  }
}
