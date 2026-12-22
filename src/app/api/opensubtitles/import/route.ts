import {obsoleteImport, removedFile} from '@/lib/subtitle-availability.mjs'
import { after } from 'next/server'
import { getAdminDb } from '@/lib/firebase-admin'
import { createImportGate, readFileTicket, type ImportProbe } from '@/lib/opensubtitles-import-server'
import rateLimiter from '@/lib/rate-limiter'
import { catalogFileAllowed, fetchCatalogResult, getCatalogSeed } from '@/lib/subtitle-catalog'

export const maxDuration = 20
const importFile = createImportGate()

export async function POST(request: Request) {
  const probe: ImportProbe = {}
  const reply = (data: unknown, status: number) => {
    const headers = new Headers({ 'Cache-Control': 'private, no-store' })
    if (probe.limit) headers.set('X-Import-Limit', probe.limit)
    if ((probe.limit === 'daily' || probe.limit === 'reset') && probe.reset && probe.reset > Date.now() && probe.reset-Date.now() <= 86400000) {
      headers.set('X-Import-Reset', String(probe.reset))
      headers.set('Retry-After', String(Math.max(1,Math.ceil((probe.reset-Date.now())/1000))))
    }
    const attempt = request.headers.get('x-import-attempt')
    const tagged = attempt && /^[a-f0-9]{16}\.[1-9]\d{0,3}$/.test(attempt) ? attempt : null
    if (process.env.VERCEL_ENV === 'production' && (probe.provider || probe.shared || probe.cooldown || probe.limit || (tagged && status >= 500))) {
      // Operational sample only. No raw IP, API keys, subtitle URLs or content.
      // Sparse field on the TTL-managed collection avoids touching live presence.
      const osAt = new Date()
      after(async () => {
        try {
          await getAdminDb().collection('traffic_events').add({
            osAt, osHealth: { ...probe, status, attempt: tagged },
            expireAt: new Date(+osAt + 14 * 86400000),
          })
        } catch { console.warn('Import telemetry unavailable') }
      })
    }
    return Response.json(data, { status, headers })
  }
  const key = process.env.OPENSUBTITLES_API_KEY
  if (!key) return reply({ error: 'unavailable' }, 503)
  if (!request.headers.get('content-type')?.startsWith('application/json') ||
      request.headers.get('sec-fetch-site') === 'cross-site' || Number(request.headers.get('content-length')) > 512) {
    return reply({ error: 'invalid' }, 400)
  }
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || request.headers.get('x-real-ip') || 'local'
  if (rateLimiter.isRateLimited('os-import:' + ip, 8, 60000)) {
    probe.limit = 'local'
    return reply({ error: 'quota' }, 429)
  }
  const body = await request.json().catch(() => null)
  let id = readFileTicket(body?.ticket, key)
  // ISR pages can outlive a short-lived search ticket. Check the exact file
  // against the server's cached catalog sample before spending a download.
  if (!id && body?.catalog && Number.isSafeInteger(body.fileId)) {
    const { type, slug } = body.catalog
    const media = (type === 'movie' || type === 'tv') && getCatalogSeed(type, slug)
    if (media && catalogFileAllowed(await fetchCatalogResult(media), body.fileId)) id = body.fileId
  }
  if (id && removedFile(id))return reply({error:'removed'},410)
  if (id && obsoleteImport(id)) return reply({error:'refused'},406)
  if (!id) return reply({ error: 'expired' }, 400)
  try {
    const result = await importFile(id, key, probe)
    if('error' in result){
      if(result.error==='removed')return reply(result,410)
      if(result.error==='refused')return reply(result,406)
      return reply(result,429)
    }
    return reply(result,200)
  } catch {
    return reply({ error: 'unavailable' }, 502)
  }
}
