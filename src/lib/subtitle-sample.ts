import type { SubtitleEntry } from '@/types/subtitle'

export type SubtitleSample = { count: number; total: number; end: string }
const millis = (time:string) => {
  const match = /^(\d+):(\d{1,2}):(\d{1,2})(?:[,.](\d+))?/.exec(time)
  if(!match) return Infinity
  return (+match[1]*3600 + +match[2]*60 + +match[3])*1000 + Number((match[4]||'').padEnd(3,'0').slice(0,3))
}

// Keep cues intact, including a line that crosses the boundary. For offset
// tracks (e.g. timecode starts at 01:00:00) anchor to the first actual cue.
export function subtitleSample(entries:SubtitleEntry[]):SubtitleSample | null {
  if(!entries.length)return null
  const first=millis(entries[0].startTime)
  const origin=first>=600000 && Number.isFinite(first)?first:0
  let count=0
  for(const entry of entries){
    const t=millis(entry.startTime)-origin
    if(count && (t>=600000 || (t>=300000 && count>=20))) break
    count++
  }
  return count===entries.length ? null : {count,total:entries.length,end:entries[count-1].endTime}
}
