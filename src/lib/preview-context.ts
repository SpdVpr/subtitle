import type { SubtitleEntry } from '@/types/subtitle'

// Never use a translated cue, a newly inserted line or the footer as
// the source for regeneration. Timestamps remain stable across reindexing.
export function pairOriginals(translated: SubtitleEntry[], originals: SubtitleEntry[]) {
  const sources = new Map<string, string[]>()
  const key = (cue: SubtitleEntry) => cue.startTime + '|' + cue.endTime
  for (const original of originals) {
    const group = sources.get(key(original)) ?? []
    group.push(original.text)
    sources.set(key(original), group)
  }
  return translated.map(cue => ({ ...cue, originalText: sources.get(key(cue))?.shift() }))
}

export function editorContext(entries: SubtitleEntry[], index: number) {
  const pair = (entry: SubtitleEntry) => ({
    source: entry.originalText?.slice(0, 120), translation: entry.text.slice(0, 120),
  })
  return JSON.stringify({
    // Include a longer strip of source-only dialogue for earlier names and
    // forms of address, plus bilingual immediate neighbours for terminology.
    earlier: entries.slice(Math.max(0, index - 17), Math.max(0, index - 2))
      .map(e => e.originalText?.replace(/\s+/g, ' ')).filter(Boolean).join(' | ').slice(-630),
    before: entries.slice(Math.max(0, index - 2), index).filter(e => e.originalText).map(pair),
    after: entries.slice(index + 1, index + 3).filter(e => e.originalText).map(pair),
  }).slice(0, 2000)
}
