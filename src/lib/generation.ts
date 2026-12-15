// All offsets in seconds. Adjacent clips have speech context on both sides,
// but each word belongs to one billing interval only.
export const chunkSeconds = 300
export const overlap = 1
export const maxBytes = 3_900_000
export const creditsPerMinute = 1.5
export const exampleFilmMinutes = 120
export const exampleEpisodeMinutes = 45

export function transcriptionRate(locale:string,tr:(key:string,...args:unknown[])=>string) {
  return tr('%1 credits per started minute',creditsPerMinute.toLocaleString(locale))
}
export function transcriptionExamples(locale:string,tr:(key:string,...args:unknown[])=>string) {
  const n=(v:number)=>v.toLocaleString(locale)
  return transcriptionRate(locale,tr)+'. '+tr('A 45-minute episode costs up to %1 credits and a two-hour film up to %2. Translation is separate.',
    n(creditsPerMinute*exampleEpisodeMinutes),n(creditsPerMinute*exampleFilmMinutes))
}

export function generationCapacity(credits:number) {
  const minutes = Math.floor(credits / creditsPerMinute)
  return { minutes, movies:Math.floor(minutes / exampleFilmMinutes), episodes:Math.floor(minutes / exampleEpisodeMinutes) }
}

// Only pass the requested language to the optional translator, never the film
// name, filename or search phrase. Transcription itself follows the audio.
export function generationPath(target?:string | null) {
  const path = '/generate-subtitles'
  return target && /^[a-z]{2,3}(-[a-zA-Z]{2,4})?$/.test(target) ? path+'?targetLanguage='+target : path
}
export type Clip = { start: number; end: number; from: number; until: number; cost: number }
export type Cue = { start: number; end: number; text: string }
export type Transcript = { cues: Cue[]; language: string }

export function plan(duration: number, preview = false): Clip[] {
  if (!Number.isFinite(duration) || duration <= 0 || duration > 86400) throw Error('duration')
  // Ignore codec padding (e.g. 3600.018 s) at a whole-minute boundary.
  const length = preview ? Math.min(60, duration) : duration
  const clips: Clip[] = []
  for (let start = 0; start < length; start += chunkSeconds) {
    const end = length - start <= chunkSeconds + 0.05 ? length : start + chunkSeconds
    clips.push({
      start, end, from: Math.max(0, start - overlap), until: Math.min(end + overlap, length),
      cost: preview ? 0 : creditsPerMinute * Math.max(1, Math.ceil((end - start - 0.05) / 60)),
    })
    if (end === length) break
  }
  return clips
}

export function timecode(seconds: number) {
  const ms = Math.max(0, Math.round(seconds * 1000))
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0')
  return two(ms / 3600000) + ':' + two(ms / 60000 % 60) + ':' + two(ms / 1000 % 60) +
    ',' + String(ms % 1000).padStart(3, '0')
}

export function toSrt(cues: Cue[]) {
  return cues.map((c,i) => [i+1, timecode(c.start) + ' --> ' + timecode(c.end), c.text].join('\n')).join('\n\n') + '\n'
}

type Speech = {
  words?: {word?:string; text?:string; start:number; end:number}[]
  segments?: {text:string; start:number; end:number; no_speech_prob?:number; avg_logprob?:number}[]
  text?:string
}

function wrap(text: string) {
  if (text.length <= 42) return text
  const spaces = [...text.matchAll(/ /g)].map(m=>m.index)
  const half = text.length/2
  const pos = spaces.sort((a,b)=>Math.abs(a-half)-Math.abs(b-half))[0]
  return pos ? text.slice(0,pos) + '\n' + text.slice(pos+1) : text
}

// A fast interjection can be shorter than a blink. Share its neighbours'
// existing display time without moving subsequent dialogue or crossing a cut.
function joinShortCues(cues: Cue[]) {
  const joined: Cue[] = []
  for (const cue of cues) {
    const last = joined.at(-1)
    if (last && (last.end-last.start < .5 || cue.end-cue.start < .5) &&
        cue.start-last.end <= .15 && cue.end-last.start <= 6) {
      const combined = last.text.length <= 42 && cue.text.length <= 42 && !last.text.includes('\n')
        ? last.text+'\n'+cue.text : wrap((last.text+' '+cue.text).replace(/\n/g,' '))
      if (combined.split('\n').every(line=>line.length<=42)) {
        last.text = combined
        last.end = cue.end
        continue
      }
    }
    joined.push(cue)
  }
  return joined
}

export function captions(result: Speech, clip: Clip): Cue[] {
  if (!Array.isArray(result?.words) && !Array.isArray(result?.segments)) throw Error('provider')
  const cues: Cue[] = []
  const silent = (result.segments || []).filter(s=>(s.no_speech_prob ?? 0) > .75 && (s.avg_logprob ?? 0) < -1)
  const words = !!result.words?.length
  const entries = words ? result.words!.map(w=>({ ...w, text:w.word ?? w.text })) : result.segments || []
  if (!entries.length && result.text?.trim()) throw Error('provider')
  for (const item of entries) {
    const text = item.text?.replace(/\s+/g,' ').trim()
    const mid = (item.start + item.end)/2
    if (!text || !Number.isFinite(mid) || item.end < item.start || mid < 0 ||
        silent.some(s=>mid>=s.start && mid<s.end)) continue
    if (clip.from + mid < clip.start || clip.from + mid >= clip.end) continue
    const start = Math.max(clip.start, clip.from + item.start)
    const end = Math.min(clip.end, Math.max(start + .15, clip.from + item.end))
    const last = cues.at(-1)
    // At fast speaker changes Whisper can attach several words to a single
    // timestamp, even across a full stop. Keep them on the same cue.
    const sameStart = last && Math.round(start*1000) <= Math.round(last.start*1000)
    if (last && (sameStart || (words && start - last.end < .75 && end - last.start < 6 &&
        last.text.length + text.length < 78 && !/[.!?。？！]["”']?$/.test(last.text)))) {
      last.text += (/^[,.:;!?，。？！]/.test(text) || /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]$/u.test(last.text) ? '' : ' ') + text
      last.end = Math.max(last.end,end)
    } else {
      if (last && last.end > start) last.end = start
      cues.push({ start,end,text })
    }
  }
  const timed = cues.filter(c=>c.end > c.start).map((c,i,valid)=>({
    start:c.start, text:c.text,
    end:Math.min(clip.end, valid[i+1]?.start ?? clip.end, Math.max(c.end,c.start+.8)),
  })).filter(c=>Math.round(c.end*1000)>Math.round(c.start*1000))
  return joinShortCues(timed).map(c=>({...c,text:c.text.includes('\n') ? c.text : wrap(c.text)}))
}
