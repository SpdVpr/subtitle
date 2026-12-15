type Cue = { index: number; text: string; startTime: string; endTime: string }

const plain = (value: string) => value.replace(/<[^>]*>|\{\\[^}]*\}/g, '').normalize('NFC').replace(/\s+/g, ' ').trim()

/** The source timecodes stay untouched. Flag dense cues as an editing aid,
 * not a translation error or a reason to run another paid request. */
export function readingSpeed(cue: Omit<Cue, 'index'>) {
  const ms = (stamp: string) => stamp.split(/[:,.]/).reduce((n, v, i) => n * (i === 3 ? 1000 : 60) + Number(v), 0)
  const duration = ms(cue.endTime) - ms(cue.startTime)
  return duration > 0 ? Math.round([...plain(cue.text)].length * 10000 / duration) / 10 : 0
}

export function changedFormatting(original: string, translated: string) {
  const markers = (s: string) => (s.match(/<\/?(?:b|i|u|s|font)(?:\s[^<>]*)?>|\{\\[^}]+\}|♪/gi) || []).join(' ')
  return markers(original) !== markers(translated)
}

// A fluent translation may move a fact across a cut while all timestamps
// still match. Only flag digits that disappear here AND appear next door.
function quantities(text: string) {
  return new Set(plain(text).normalize('NFKC').replace(/[٠-٩۰-۹]/g,
    d => String(d.charCodeAt(0) % 16)).match(/\p{Nd}+/gu) ?? [])
}

export function shiftedNumbers(entries: Array<{ text: string; originalText?: string }>) {
  const sources = entries.map(e => quantities(e.originalText ?? ''))
  const targets = entries.map(e => quantities(e.text))
  const warnings = new Set<number>()
  sources.forEach((nums, i) => {
    for (const n of nums) {
      if (targets[i].has(n)) continue
      for (const j of [i - 1, i + 1]) {
        if (entries[j]?.originalText && !sources[j].has(n) && targets[j].has(n)) {
          warnings.add(i)
          warnings.add(j)
        }
      }
    }
  })
  return warnings
}

/** Advisory only. Names, songs and dialogue already in the target language can stay unchanged.
 * Report indices, never dialogue, and never issue another paid request for a warning. */
export function reviewTranslation(source: Cue[], output: Cue[]) {
  const flagged = new Set<number>()
  let previousUnchanged: number | undefined
  for (const [pos, original] of source.entries()) {
    const translated = output[pos]
    if (!translated || translated.index !== original.index || translated.startTime !== original.startTime ||
        translated.endTime !== original.endTime || !plain(translated.text)) {
      flagged.add(original.index)
      previousUnchanged = undefined
      continue
    }
    const input = plain(original.text)
    if (input === plain(translated.text) && (input.match(/\p{L}/gu)?.length ?? 0) >= 12) {
      if (previousUnchanged !== undefined) {
        flagged.add(previousUnchanged)
        flagged.add(original.index)
      }
      previousUnchanged = original.index
    } else {
      previousUnchanged = undefined
    }
  }
  return { count: flagged.size, indices: Array.from(flagged).slice(0, 10) }
}
