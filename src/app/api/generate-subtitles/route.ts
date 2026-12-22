import { NextRequest, NextResponse } from 'next/server'
import { verifyUser } from '@/lib/user-auth-server'
import { maxBytes, plan } from '@/lib/generation'
import { inspectAudio, recognize, runPart } from '@/lib/generation-server'
import { firstVideoPart } from '@/lib/first-video-server'
import { previewGuest, runGuestPreview } from '@/lib/guest-preview-server'

export const runtime = 'nodejs'
export const maxDuration = 120
const available = () => Boolean(process.env.DEEPINFRA_API_KEY?.trim())
const json = (body:unknown,status=200) => NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}})

export function GET() { return json({available:available()}) }

export async function POST(request:NextRequest) {
  if (!available()) return json({error:'offline'},503)
  const mode=request.headers.get('x-mode')
  const preview = mode === 'preview'
  const trial = mode === 'trial'
  const user = await verifyUser(request)
  const guest=preview && !user?.emailVerified ? previewGuest(request.headers) : null
  if (!user?.emailVerified && !guest) return json({error:'account'},user ? 403 : 401)
  const mime=request.headers.get('content-type')
  const size = Number(request.headers.get('content-length'))
  if (!Number.isSafeInteger(size) || size <= 0 || size > maxBytes ||
      (mime!=='audio/webm' && mime!=='audio/mpeg')) return json({error:'audio'},400)
  const duration = Number(request.headers.get('x-duration'))
  const part = Number(request.headers.get('x-part'))
  const previous = request.headers.get('x-video') || ''
  if(trial && part>0 && !/^[a-f0-9]{64}$/.test(previous)) return json({error:'restart'},409)
  const language = request.headers.get('x-audio-language') || ''
  if (language && !/^[a-z]{2,3}$/.test(language)) return json({error:'audio'},400)
  if (!(duration>0 && duration<=86400) || !Number.isInteger(part) || !['preview','full','trial'].includes(mode || ''))
    return json({error:'audio'},400)
  const clip = plan(duration,preview)[part]
  if (!clip || !request.headers.has('x-part') || !request.headers.has('x-credits') ||
      Number(request.headers.get('x-credits')) !== (trial ? 0 : clip.cost)) return json({error:'audio'},400)
  try {
    const bytes = await request.arrayBuffer()
    const digest = await inspectAudio(bytes,clip,mime).catch(()=>null)
    if (!digest || size !== bytes.byteLength) return json({error:'audio'},400)
    const transcribe=()=>recognize(bytes,clip,preview?'':language,mime)
    if (guest && preview && part===0 && clip.cost===0 && clip.until<=60) {
      const result=await runGuestPreview(guest,digest,transcribe)
      return json({...result,previewKey:digest,guest:true})
    }
    if (!user?.emailVerified) return json({error:'account'},401)
    if (trial) {
      const result=await firstVideoPart(user.uid,digest,clip,part,duration,previous,transcribe)
      // Completed free files can be much larger than an individual part.
      if (result.cues.length) {
        return new Response(new Blob([JSON.stringify(result)]).stream(),{
          headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'},
        })
      }
      return json(result)
    }
    const result=await runPart(user.uid,digest,clip,transcribe)
    return json(preview ? {...result,previewKey:digest} : result)
  } catch(error) {
    const message = error instanceof Error ? error.message : ''
    const codes:Record<string,number> = { offline:503,busy:429,preview:429,credits:402,account:403,trial:409,restart:409 }
    return Object.hasOwn(codes,message) ? json({error:message},codes[message]) : json({error:'provider'},502)
  }
}
