// Lazy-loaded only when a local file has been chosen. Explicit file formats
// keep external playlists and URLs outside this local-file workflow.
import { checksum } from '@/lib/video-recovery'
import { BufferSource, EncodedPacketSink, Input, BlobSource, MP4, QTFF, MATROSKA, WEBM, WAVE, MP3, ADTS, OGG, FLAC,
  canEncodeAudio, Conversion, Output, Mp3OutputFormat, WebMOutputFormat, BufferTarget, type InputAudioTrack } from 'mediabunny'
import { maxBytes, type Clip } from '@/lib/generation'

// Same packet digest as inspectAudio. Container metadata can differ on retries.
export async function encodedDigest(buffer:ArrayBuffer){
  const media=new Input({source:new BufferSource(buffer),formats:[WEBM,MP3]})
  try {
    const [track]=await media.getAudioTracks()
    const bytes=new Uint8Array(buffer.byteLength)
    let offset=0
    for await(const packet of new EncodedPacketSink(track).packets()){
      bytes.set(packet.data,offset)
      offset+=packet.data.length
    }
    return await checksum(bytes.subarray(0,offset))
  } finally {media.dispose()}
}

async function inspectTrack(track:InputAudioTrack) {
  const codec = await track.getCodec().catch(()=>null)
  let supported = await track.canDecode().catch(()=>false)
  // Dolby and DTS decoders are lazy-loaded locally. Registration is idempotent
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
  if(!supported && codec==='dts'){
    try {
      const {registerDtsDecoder}=await import('@mediabunny/dts')
      registerDtsDecoder()
      supported=await track.canDecode()
    } catch { /* Leave other tracks selectable. */ }
  }
  return { id:track.id, language:await track.getLanguageCode().catch(()=>'und'), codec, supported }
}

export async function inspectFile(file:File,phone=false) {
  // Avoid format guessing by extension. MOV recordings can require the
  // separate QuickTime parser, even when they carry an ordinary AAC track.
  if(file.size===0)throw Error('empty')
  try {
    return await inspectLocal(file,phone,false)
  }catch(e){
    if(e instanceof Error&&['track','encode','decode','duration'].includes(e.message))throw e
    // A mobile file picker can return a Blob whose streaming reader fails.
    // Retry local random-access reads only. Never upload the original file.
    if(!phone)throw e
    try{return await inspectLocal(file,true,true)}catch(second){
      if(second instanceof Error&&['track','encode','decode','duration'].includes(second.message))throw second
      throw Error(second instanceof Error && ['NotReadableError','NotFoundError','SecurityError'].includes(second.name)?'access':'format')
    }
  }
}

async function inspectLocal(file:File,phone:boolean,safe:boolean) {
  const input = new Input({source:new BlobSource(file,{maxCacheSize:phone?2*1024*1024:8*1024*1024,useStreamReader:!safe}),
    formats:[MP4,QTFF,WEBM,MATROSKA,WAVE,MP3,ADTS,OGG,FLAC]})
  try {
    const tracks = await input.getAudioTracks()
    if (!tracks.length) throw Error('track')
    const audio = await Promise.all(tracks.map(inspectTrack))
    if(!audio.some(t=>t.supported))throw Error('decode')
    const settings={numberOfChannels:1,sampleRate:16000,bitrate:48000}
    let outputCodec:'mp3'|'opus'='opus'
    async function mp3(){
      try {
        const {registerMp3Encoder}=await import('@mediabunny/mp3-encoder')
        registerMp3Encoder()
        if(await canEncodeAudio('mp3',settings)){outputCodec='mp3';return}
      }catch{ /* Worker/wasm may be disabled. */ }
      throw Error('encode')
    }
    if(!await canEncodeAudio('opus',settings).catch(()=>false))await mp3()
    return {
      audio,safeReader:safe,
      get mime(){return outputCodec==='mp3'?'audio/mpeg':'audio/webm'},
      duration: async (id:number) => {
        const track = tracks.find(t=>t.id===id)!
        const duration = await track.computeDuration().catch(()=>{throw Error('duration')})
        if (!Number.isFinite(duration) || duration<.1 || duration>86400) throw Error('duration')
        return duration
      },
      async encode(id:number,clip:Clip,signal:AbortSignal,progress:(value:number)=>void) {
        const convert=async()=>{
          signal.throwIfAborted()
          const format=outputCodec==='mp3'?new Mp3OutputFormat({xingHeader:false}):new WebMOutputFormat()
          const output = new Output({format,target:new BufferTarget()})
          const conversion = await Conversion.init({
            input,output, tags:{}, copy:false,
            trim:{start:clip.from,end:clip.until},
            video:{discard:true},
            audio:track=>track.id===id
              ? {codec:outputCodec,...settings,forceTranscode:true}
              : {discard:true},
          })
          if (!conversion.isValid) throw Error('encode')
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
        }
        try{return await convert()}catch(e){
          signal.throwIfAborted()
          // Some mobile implementations pass the feature check but reject
          // conversion. Retry locally only. Never change codec on a later part.
          if(outputCodec!=='opus' || clip.start>0)throw e
          await mp3()
          return await convert()
        }
      },
      close:()=>input.dispose(),
    }
  } catch (e) { input.dispose(); throw e }
}

export type LocalMedia = Awaited<ReturnType<typeof inspectFile>>
