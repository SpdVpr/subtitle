// Lazy-loaded only when a local file has been chosen. Explicit file formats
// keep external playlists and URLs outside this local-file workflow.
import { Input, BlobSource, MP4, MATROSKA, WEBM, WAVE, MP3, ADTS, OGG, FLAC,
  canEncodeAudio, Conversion, Output, WebMOutputFormat, BufferTarget, type InputAudioTrack } from 'mediabunny'
import { maxBytes, type Clip } from '@/lib/generation'

async function inspectTrack(track:InputAudioTrack) {
  const codec = await track.getCodec()
  let supported = await track.canDecode().catch(()=>false)
  // Only Dolby tracks need the local WASM worker. Registration is idempotent
  // and Mediabunny checks custom decoders on each canDecode() call.
  if (!supported && (codec === 'ac3' || codec === 'eac3')) {
    try {
      const { registerAc3Decoder } = await import('@mediabunny/ac3')
      registerAc3Decoder()
      supported = await track.canDecode()
    } catch {
      // Other audio tracks can still be usable if this chunk failed to load.
    }
  }
  return { id:track.id, language:await track.getLanguageCode(), codec, supported }
}

export async function inspectFile(file:File) {
  const input = new Input({ source:new BlobSource(file), formats:[MP4,WEBM,MATROSKA,WAVE,MP3,ADTS,OGG,FLAC] })
  try {
    const tracks = await input.getAudioTracks()
    if (!tracks.length) throw Error('track')
    const audio = await Promise.all(tracks.map(inspectTrack))
    if (!audio.some(t=>t.supported) || !await canEncodeAudio('opus',{numberOfChannels:1,sampleRate:16000,bitrate:48000}))
      throw Error('codec')
    return {
      audio,
      duration: async (id:number) => {
        const track = tracks.find(t=>t.id===id)!
        const duration = await track.computeDuration()
        if (!Number.isFinite(duration) || duration<.1 || duration>86400) throw Error('duration')
        return duration
      },
      async encode(id:number,clip:Clip,signal:AbortSignal,progress:(value:number)=>void) {
        const output = new Output({ format:new WebMOutputFormat(),target:new BufferTarget() })
        const conversion = await Conversion.init({
          input,output, tags:{}, copy:false,
          trim:{start:clip.from,end:clip.until},
          video:{discard:true},
          audio:track=>track.id===id
            ? {codec:'opus',sampleRate:16000,numberOfChannels:1,bitrate:48000}
            : {discard:true},
        })
        if (!conversion.isValid) throw Error('codec')
        conversion.onProgress = progress
        signal.throwIfAborted()
        const abort = ()=>{void conversion.cancel().catch(()=>{})}
        signal.addEventListener('abort',abort,{ once:true })
        try {
          await conversion.execute()
          signal.throwIfAborted()
          const bytes = output.target.buffer
          if (!bytes?.byteLength || bytes.byteLength>maxBytes) throw Error('audio')
          return bytes
        } finally { signal.removeEventListener('abort',abort) }
      },
      close:()=>input.dispose(),
    }
  } catch (e) { input.dispose(); throw e }
}

export type LocalMedia = Awaited<ReturnType<typeof inspectFile>>
