import 'server-only'
import { createHash, randomUUID } from 'node:crypto'
import { BufferSource, EncodedPacketSink, Input, WEBM, MP3 } from 'mediabunny'
import { getAdminDb } from '@/lib/firebase-admin'
import { captions, creditsPerMinute, maxBytes, type Clip, type Transcript } from '@/lib/generation'

const day = 86400000
const model = 'openai/whisper-large-v3-turbo'

// Ignore random WebM container IDs for retries. Validate the actual Opus
// timeline before trusting the cost of the clip requested by the client.
export async function inspectAudio(bytes: ArrayBuffer, clip: Clip, mime='audio/webm') {
  if (!bytes.byteLength || bytes.byteLength > maxBytes) throw Error('audio')
  const mp3=mime==='audio/mpeg'
  const media = new Input({ source:new BufferSource(bytes), formats:[mp3?MP3:WEBM] })
  try {
    const [track] = await media.getAudioTracks()
    if (!track || (await media.getTracks()).length !== 1 || await track.getCodec() !== (mp3?'mp3':'opus') ||
        await track.getNumberOfChannels() !== 1) throw Error('audio')
    const hash = createHash('sha256')
    let end = 0, decoded = 0, count = 0, size=0
    for await (const packet of new EncodedPacketSink(track).packets()) {
      if(mp3){
        // Only accept contiguous mono MPEG-2 Layer III frames at 16 kHz.
        // Derive duration from frame headers, never a caller's duration tag.
        const b=packet.data
        const rate=[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160,0][b[2]>>>4]
        if(b[0]!==255||(b[1]&254)!==242||(b[2]&12)!==8||(b[3]&192)!==192||!rate||
          b.length!==Math.floor(72000*rate/16000)+((b[2]>>1)&1)||++count>9000||
          !Number.isFinite(packet.timestamp)||Math.abs(packet.timestamp-end)>.15)throw Error('audio')
        decoded+=576/16000
        end=packet.timestamp+576/16000
        size+=b.length
        hash.update(b)
        continue
      }
      // RFC 6716 section 3.1. Reject sparse or misleading packet timelines.
      const bytes = packet.data, config = bytes[0] >> 3, code = bytes[0] & 3
      const frame = config < 12 ? [10,20,40,60][config%4] : config < 16 ? [10,20][config%2] : [2.5,5,10,20][config%4]
      const frames = code === 0 ? 1 : code === 3 ? bytes[1] & 63 : 2
      if (!bytes.length || !frames || frame*frames > 120 || ++count > 32000 ||
          !Number.isFinite(packet.timestamp) || Math.abs(packet.timestamp-end) > .15) throw Error('audio')
      decoded += frame*frames/1000
      end = packet.timestamp + frame*frames/1000
      hash.update(bytes)
    }
    const expected = clip.until - clip.from
    if(mp3&&size!==bytes.byteLength)throw Error('audio')
    if (!count || Math.abs(end-expected) > .15 || Math.abs(decoded-expected) > .15) throw Error('audio')
    return hash.digest('hex')
  } finally { media.dispose() }
}

export async function recognize(bytes:ArrayBuffer, clip:Clip, language='',mime='audio/webm'):Promise<Transcript> {
  const key = process.env.DEEPINFRA_API_KEY?.trim()
  if (!key) throw Error('offline')
  const body = new FormData()
  body.set('file', new Blob([bytes],{type:mime}), mime==='audio/mpeg'?'speech.mp3':'speech.webm')
  body.set('model',model)
  if (language) body.set('language',language)
  body.set('response_format','verbose_json')
  body.append('timestamp_granularities[]','word')
  body.append('timestamp_granularities[]','segment')
  body.set('temperature','0')
  const response = await fetch('https://api.deepinfra.com/v1/openai/audio/transcriptions',{
    method:'POST', headers:{ Authorization:'Bearer '+key }, body, signal:AbortSignal.timeout(90000), cache:'no-store',
  })
  // Provider billing is separate from the visitor's SubtitleBot wallet.
  if ([401,402,403].includes(response.status)) {
    console.error('DeepInfra transcription unavailable',response.status)
    throw Error('offline')
  }
  if (!response.ok) throw Error(response.status === 429 ? 'busy' : 'provider')
  const data = await response.json()
  const cues = captions(data,clip)
  if (cues.length > 3000 || JSON.stringify(cues).length > 180000) throw Error('provider')
  const detected = typeof data.language==='string' && /^[a-z]{2,3}$/.test(data.language) ? data.language : ''
  return { cues, language:language || (cues.length ? detected : '') }
}

export function partReceiptId(uid:string,digest:string,start:number,minutes:number) {
  return createHash('sha256').update(JSON.stringify([uid,digest,start,minutes])).digest('hex')
}

// One in-flight part per account. A crashed worker loses its lease without
// touching credits. The receipt and successful debit commit together.
export async function runPart(uid:string, digest:string, clip:Clip, transcribe:()=>Promise<Transcript>) {
  const db = getAdminDb()
  const user = db.collection('users').doc(uid)
  const lock = db.collection('transcription_cache').doc('lock-' + uid)
  // Receipt identity must survive a price change.
  const minutes=clip.cost/creditsPerMinute
  const id = partReceiptId(uid,digest,clip.start,minutes)
  const receipt = db.collection('transcription_cache').doc(id)
  const lease = randomUUID()
  const expires = new Date(Date.now()+day)
  const cached = await db.runTransaction(async tx=>{
    const found = (await tx.get(receipt)).data()
    if (found && found.expires.toMillis()>Date.now()) return {cues:found.cues,language:found.language ?? ''} as Transcript
    const account = (await tx.get(user)).data()
    if (!account) throw Error('account')
    const state = (await tx.get(lock)).data()
    if (state?.until > Date.now()) throw Error('busy')
    if (!clip.cost && state?.previewAt > Date.now()-day) throw Error('preview')
    if (clip.cost && !(Number(account.creditsBalance) >= clip.cost)) throw Error('credits')
    tx.set(lock,{ lease, until:Date.now()+120000, expires, previewAt:state?.previewAt || 0 })
    return null
  })
  if (cached) return {...cached, charged:0, recovered:true}
  try {
    const {cues,language} = await transcribe()
    const charged = cues.length ? clip.cost : 0
    const debit = db.collection('credit_transactions').doc()
    await db.runTransaction(async tx=>{
      const state = (await tx.get(lock)).data()
      if (state?.lease !== lease) throw Error('busy')
      if (charged) {
        const balance = Number((await tx.get(user)).get('creditsBalance'))
        if (!(balance >= charged)) throw Error('credits')
        tx.update(user,{ creditsBalance:balance-charged, updatedAt:new Date() })
        tx.create(debit,{ userId:uid,type:'debit',credits:charged,description:'Audio transcription · '+ minutes +' min',createdAt:new Date() })
      }
      tx.set(receipt,{ cues, language, expires })
      tx.update(lock,{ until:0, lease:null, previewAt:clip.cost ? state.previewAt : Date.now(), expires:new Date(Date.now()+day) })
    })
    return { cues,language,charged,recovered:false }
  } catch (error) {
    await db.runTransaction(async tx=>{
      if ((await tx.get(lock)).get('lease') === lease) tx.update(lock,{ until:0,lease:null })
    }).catch(()=>{})
    throw error
  }
}
