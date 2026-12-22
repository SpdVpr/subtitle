import 'server-only'
import { after } from 'next/server'
import { getAdminDb } from '@/lib/firebase-admin'
import { newMeter } from '@/lib/ai-usage'

// Request-local. One small record after the response, even for retries,
// regeneration in the editor and partially failed jobs. No text, names or UID.
export function measureTranslation(quality: 'standard' | 'premium' | 'editor') {
  const meter = newMeter()
  const operation: {
    job?:string; meter:typeof meter; quality:typeof quality; provider:string
    kind:'free'|'credits'|'unknown'; completed:boolean
    file?:{language:string;config:string;imported:boolean;reused:boolean;stage:'sample'|'short'|'full';total:number;count:number}
  } = { meter, quality, provider: process.env.TRANSLATION_PROVIDER==='gemini'?'gemini':'gateway', kind: 'unknown' as 'free' | 'credits' | 'unknown', completed: false }
  after(async () => {
    if (!meter.calls) return
    try {
      await getAdminDb().collection('translation_ai_usage').add({ ...operation, createdAt: new Date() })
    } catch {
      console.warn('AI usage summary could not be saved')
    }
  })
  return operation
}
