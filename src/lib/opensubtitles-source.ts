import {removedRelease, unavailableSourcePage} from './subtitle-availability.mjs'
/** A provider page, never a temporary file URL. Old search responses can contain literal "null". */
export function sourcePage(attributes: { download_url?: unknown; url?: unknown; slug?: unknown }): string | null {
  if (removedRelease(attributes) || unavailableSourcePage(attributes)) return null
  for (const raw of [attributes.download_url, attributes.url]) {
    if (typeof raw !== 'string') continue
    try {
      const url = new URL(raw)
      if (url.protocol !== 'https:' || !/^(www\.)?opensubtitles\.com$/.test(url.host) || url.username || url.password) continue
      const match = url.pathname.match(/^\/[a-z-]+\/subtitles\/([^/]+)\/?$/i)
      if (match && validSlug(decodeURIComponent(match[1]))) return url.href
    } catch { /* try the slug below */ }
  }
  const slug = typeof attributes.slug === 'string' ? attributes.slug.trim() : ''
  return validSlug(slug) ? 'https://www.opensubtitles.com/en/subtitles/' + encodeURIComponent(slug) : null
}

function validSlug(slug: string): boolean {
  return /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(slug) && !/^(null|undefined)$/i.test(slug)
}

type ReleasePage = Parameters<typeof sourcePage>[0] & {
  language: string
  feature_details?: { feature_id?: number }
  legacy_subtitle_id?: string | number
}

/** Only suggest another release of the very same film or episode and language. */
export function anotherSource(current: ReleasePage, releases: {attributes: ReleasePage}[]) {
  const feature = current.feature_details?.feature_id
  if (!feature) return
  const currentPage = sourcePage(current)
  for (const { attributes } of releases) {
    if (attributes === current || attributes.language !== current.language ||
        (current.legacy_subtitle_id && String(current.legacy_subtitle_id) === String(attributes.legacy_subtitle_id)) ||
        attributes.feature_details?.feature_id !== feature) continue
    const url = sourcePage(attributes)
    if (url && url !== currentPage) return { url, id: attributes.legacy_subtitle_id }
  }
}

/** Reuse only the current tab's unfinished, matching OpenSubtitles selection. */
export function resumeSource(raw: string | null, fileId: number, now = Date.now()): { name: string; content: string } | null {
  if (!raw) return null
  try {
    const draft = JSON.parse(raw)
    if (draft?.sourceFileId !== fileId || !Number.isSafeInteger(fileId) || !Number.isFinite(draft.importedAt) ||
        draft.importedAt > now || now - draft.importedAt > 2 * 60 * 60 * 1000 ||
        typeof draft.name !== 'string' || typeof draft.content !== 'string' || !draft.content) return null
    return { name: draft.name, content: draft.content }
  } catch { return null }
}

// Equivalent digits and optional vocalization are common in Arabic searches.
// Ignore Spanish stress accents, while keeping ñ and n distinct.
function digits(text: string) {
  return text.replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) & 15))
}
export function normalizedTitle(value: string) {
  return digits(value.normalize('NFKC').toLowerCase()).replace(/[ـً-ْٰ]/gu, '')
    .replace(/[áéíóú]/g, c => c.normalize('NFD')[0]).replace(/[^\p{L}\p{N}]/gu, '')
}

const numerals = ['','I','II','III','IV','V','VI','VII','VIII','IX','X']
const names = ['', 'One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten']

// Only reinterpret a separate suffix. Keep "1917", "Se7en" and "District 9" literal
// during lookup unless the provider actually has a corresponding alternate title.
export function sequel(value: string) {
  const match = digits(value.trim()).match(/^(.+?)[\s.:_-]+(?:(part|chapter|vol(?:ume)?)[\s.:_-]+)?(10|[1-9]|ii|iii|iv|vi{0,3}|ix|x|one|two|three|four|five|six|seven|eight|nine|ten)$/i)
  if (!match) return
  const token = match[3].toUpperCase()
  const number = Math.max(Number(token) || 0, numerals.indexOf(token), names.findIndex(n => n.toUpperCase() === token))
  if (!number || (!match[2] && (number === 1 || names.some(n => n.toUpperCase() === token) || ['X','V'].includes(token)))) return
  const base = match[1].trim()
  const kind = match[2]?.toLowerCase().replace(/^vol(?:ume)?$/, 'vol') || 'part'
  const prefix = kind === 'vol' ? 'Vol' : kind === 'chapter' ? 'Chapter' : 'Part'
  return { key: normalizedTitle(base) + '/' + kind + '/' + number,
    alternatives: [base + ' ' + prefix + ' ' + names[number], base + ' ' + numerals[number], base + ' ' + number] }
}

export function exactTitle(title: string, query: string, releaseYear?: number): boolean {
  const name = normalizedTitle(title)
  const requested = normalizedTitle(query)
  if (!name || !requested) return false
  if (name === requested || (!!releaseYear && name + releaseYear === requested)) return true
  const suffix = sequel(query)
  return !!suffix && suffix.key === sequel(title)?.key
}

export const titleMatchesQuery = (title: string, searchQuery: string, releases: string[] = []) => {
  if (exactTitle(title, searchQuery) || releases.some(release => !!release && exactTitle(release, searchQuery))) return true
  const suffix = sequel(searchQuery)
  if (suffix) {
    // A continuation can also have a subtitle, e.g. Home Alone 2: Lost in New York.
    if (title.includes(':') && sequel(title.split(':')[0])?.key === suffix.key) return true
    return false
  }
  const words = searchQuery.split(/\s+/).map(normalizedTitle).filter(Boolean)
  const normalized = normalizedTitle(title)
  return words.length > 0 && words.every(word => normalized.includes(word))
}

// Search engines send phrases like "wkrp in cincinnati show subtitles english".
// Only words that describe the request are removed. A word that can also end a
// real title (Best in Show, Johnny English, Scary Movie) stays in an alternate
// reading; the search route uses the longest reading the provider confirms.
const fold = (word: string) => word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const signals = new Set(('subtitle subtitles subs srt vtt caption captions titulky titulkami untertitel sottotitoli legendas legenda napisy ' +
  'subtitulos subtitulado subtitrare altyazi ondertitels ondertiteling undertekster undertexter tekstitys felirat feliratok').split(' '))
const plainWords = new Set('download downloads online file files'.split(' '))
const languageWords = new Set(('english eng czech cesky cestina ceske slovak slovensky german deutsch ger french francais fre fra spanish espanol ' +
  'spa castellano latino italian italiano ita portuguese portugues por brazilian polish polski pol russian rus ukrainian dutch nederlands swedish ' +
  'norwegian danish finnish hungarian magyar romanian turkish turkce greek arabic hebrew hindi japanese jpn korean chinese chs cht mandarin ' +
  'cantonese vietnamese thai indonesian malay persian farsi bulgarian croatian serbian slovenian estonian latvian lithuanian catalan').split(' '))
const mediaWords = new Set('show shows series tv movie movies film films episodes sitcom anime miniseries documentary'.split(' '))
const looseWords = new Set('free full hd complete all'.split(' '))
const joiners = new Set('for of in with to en and auf na w'.split(' '))
const articles = new Set('the a an el la le les der die das il lo'.split(' '))
const separators = /([\s._\-–—:|,/()[\]]+)/

type Filler = { title: string; alternates: string[] }
export function withoutFiller(text: string): Filler {
  const parts = text.replace(/closed[\s._-]+captions?/gi, 'captions').split(separators)
  const words: { text: string; key: string; at: number }[] = []
  parts.forEach((part, at) => { if (at % 2 === 0 && part) words.push({ text: part, key: fold(part), at }) })
  const ambiguous = (key: string) => languageWords.has(key) || mediaWords.has(key) || looseWords.has(key)
  const lead = (key: string) => signals.has(key) || languageWords.has(key)
  // Something other than an article has to remain as the title.
  const meaningful = (list: typeof words) => list.some(w => !articles.has(w.key) && normalizedTitle(w.text).length > 0) &&
    normalizedTitle(list.map(w => w.text).join(' ')).length >= 2
  // Original text of words[from..to-1], keeping a closing bracket after the last one.
  const span = (from: number, to: number) => {
    const last = words[to - 1]
    return parts.slice(words[from].at, last.at + 1).join('') + ((parts[last.at + 1] || '').match(/^[)\]]+/)?.[0] || '')
  }
  let first = 0
  // Prefix: "english subtitles for The Office", "download subtitles of Friends".
  let prefix = 0
  while (prefix < words.length) {
    const key = words[prefix].key
    // An explicit "for/of" marks the start of the title, even when it begins
    // with a language word ("subtitles for English Patient").
    if ((key === 'for' || key === 'of') && words.slice(0, prefix).some(w => signals.has(w.key))) {
      prefix++
      break
    }
    if (signals.has(key) || plainWords.has(key) || languageWords.has(key) || looseWords.has(key) ||
      (joiners.has(key) && prefix > 0 && lead(words[prefix - 1].key))) prefix++
    else break
  }
  if (prefix && words.slice(0, prefix).some(w => signals.has(w.key)) && meaningful(words.slice(prefix))) first = prefix
  // Tail: walk back over describing words, then give back any word the title needs.
  let tail = words.length
  while (tail > first) {
    const key = words[tail - 1].key
    if (signals.has(key) || plainWords.has(key) || ambiguous(key) ||
      (joiners.has(key) && tail < words.length && lead(words[tail].key))) tail--
    else break
  }
  while (tail < words.length && !meaningful(words.slice(first, tail))) tail++
  const chain = words.slice(tail)
  const requested = chain.some(w => signals.has(w.key))
  // Without "subtitles" only a media word ("tv show", "movie") marks a request.
  if (!requested && !chain.some(w => mediaWords.has(w.key))) tail = words.length
  if (first === 0 && tail === words.length) return { title: text, alternates: [] }
  // Readings that keep words which could end a title. Skip a split media phrase ("The Office (TV").
  const readings: string[] = []
  for (let end = tail; end < words.length && ambiguous(words[end].key); end++) {
    // A spaced dash ends the title: "WKRP in Cincinnati - English subtitles".
    if (/\s[-–—|]/.test(parts[words[end].at - 1] || '')) break
    // "english and spanish" is a list of languages, not part of a title.
    const next = words[end + 1]?.key || ''
    if (languageWords.has(words[end].key) && (joiners.has(next) || languageWords.has(next))) break
    if (!(mediaWords.has(words[end].key) && mediaWords.has(words[end + 1]?.key || ''))) readings.push(span(first, end + 1))
  }
  const short = span(first, tail)
  // "subtitles" makes the short reading the search; otherwise the text stays as typed
  // and the short one ("inception" for "inception movie") is only an alternate.
  if (requested) return { title: short, alternates: readings.reverse().slice(0, 2) }
  const whole = span(first, words.length)
  return { title: whole, alternates: [short, ...readings.filter(r => r !== whole)].slice(0, 2) }
}

function structure(query: string, params: URLSearchParams) {
  const episode = query.match(/^(.+?)[\s._-]+(?:(?:season|s)[ ._-]*(\d{1,2})(?:[\s._-]*(?:episode|ep|e)[ ._-]*(\d{1,3}))?|(\d{1,2})x(\d{1,3}))\s*$/i)
  if (episode && params.get('type') !== 'movie') {
    query = episode[1].replace(/[._]+/g, ' ').trim()
    params.set('type', 'episode')
    if (!params.has('season_number')) params.set('season_number', String(Number(episode[2] ?? episode[4])))
    if (!params.has('episode_number') && (episode[3] || episode[5])) params.set('episode_number', String(Number(episode[3] ?? episode[5])))
  }
  const dated = query.match(/^(.+?)[\s._-]+(?:\(((?:19|20)\d{2})\)|\[((?:19|20)\d{2})\]|((?:19|20)\d{2}))$/)
  if (dated) {
    const year = dated[2] || dated[3] || dated[4]
    const literal = dated[4] && (Number(year) > new Date().getFullYear() + 2 ||
      /^(?:wonder woman 1984|blade runner 2049|class of \d{4}|death race 2000|dracula 2000|godzilla 2000|fantasia 2000|dune 2000|in the year \d{4})$/i.test(query))
    if (!literal && (!params.has('year') || params.get('year') === year)) {
      query = dated[1].replace(/[._]+/g,' ').trim()
      params.set('year', year)
    }
  }
  return query
}

export function sourceSearchParams(search: string) {
  const params = new URLSearchParams(search)
  const original = digits(params.get('query') || '').trim()
  let query = original
  // Remove technical tails only after a title. Do not treat arbitrary digits as resolution.
  const release = query.match(/^(.+?)[\s._\-[\(]+(?:2160p|1080[pi]|720p|480p|web[ ._-]?(?:dl|rip)|blu[ ._-]?ray|b[dr]rip|x26[45]|hdtv)(?:\b|_)/i)
  if (release) query = release[1].replace(/[._]+/g, ' ').trim()
  const before = withoutFiller(query)
  query = before.title
  const structured = structure(query, params)
  // Describing words before a year or episode number are not part of the title.
  let alternates = structured === query ? before.alternates : []
  query = structured
  const after = withoutFiller(query)
  if (after.title !== query || after.alternates.length) { query = after.title; alternates = after.alternates }
  if (query && params.has('query')) {
    params.set('query', query)
    const given = params.getAll('alternate')
    params.delete('alternate')
    const unique = [...given, ...alternates].filter((alt, i, all) => alt.length <= 240 &&
      normalizedTitle(alt) !== normalizedTitle(query) && all.findIndex(a => normalizedTitle(a) === normalizedTitle(alt)) === i)
    for (const alt of unique.slice(0, 2)) params.append('alternate', alt)
  }
  params.set('page', '1')
  return params
}

/** Preserve the title confirmed by the search for later pages and source searches. */
export function retainResolvedTitle(params: URLSearchParams, resolved: unknown): string {
  const query = params.get('query') || ''
  if (typeof resolved !== 'string' || !resolved.trim() || resolved === query) return query
  params.set('query', resolved)
  params.delete('alternate')
  return resolved
}

// Bounded Levenshtein with adjacent transpositions. Only suggest a correction,
// never silently send a fuzzy match to the translator.
export function closestTitle(query: string, candidates: string[]) {
  const a = normalizedTitle(query.replace(/^the\s+/i,''))
  if (a.length < 5 || a.length > 85) return
  let best = a.length >= 11 ? 2 : 1
  let value: string | undefined
  for (const candidate of candidates) {
    const b = normalizedTitle(candidate.replace(/^the\s+/i,''))
    if (!b || b === a || Math.abs(a.length - b.length) > best ||
      a.replace(/\D/g,'') !== b.replace(/\D/g,'') || exactTitle(candidate, query)) continue
    let row = Array.from({ length: b.length + 1 }, (_,i) => i), prev = row
    for (let i=1;i<=a.length;i++) {
      const current = [i]
      for (let j=1;j<=b.length;j++) {
        current[j] = Math.min(row[j] + 1, current[j-1] + 1, row[j-1] + Number(a[i-1] !== b[j-1]))
        if (i>1 && j>1 && a[i-1] === b[j-2] && a[i-2] === b[j-1]) current[j] = Math.min(current[j],prev[j-2]+1)
      }
      prev = row
      row = current
    }
    const distance = row[b.length]
    if (distance <= best) { value = candidate; best = distance - 1 }
    if (!best) break
  }
  return value
}

export type SourceResult = {
  id: string
  attributes: {
    language: string
    release: string
    from_trusted: boolean
    download_count: number
    foreign_parts_only?: boolean
    files?: Array<{ ticket?: string; file_id: number; file_name: string | null }>
    url?: string | null
    slug?: string
    download_url?: string | null
    feature_details: {
      feature_type: string; year: number; title: string; parent_title?: string
      season_number?: number; episode_number?: number; imdb_id?: string | number; parent_imdb_id?: string | number
    }
  }
}

export function sourceTitle(item: SourceResult): string {
  const d = item.attributes.feature_details
  if (d.feature_type === 'Episode') {
    const pad = (n: number) => String(n).padStart(2, '0')
    return (d.parent_title || d.title) + ' S' + pad(d.season_number!) + 'E' + pad(d.episode_number!)
  }
  return d.year ? d.title + ' (' + d.year + ')' : d.title
}

// Constrain a fallback to the confirmed work even when the file uses an
// original-language title. Keep all explicit filters and episode numbers.
export function sourceIdentity(search:string, title?:{imdbId:string; type:'movie'|'episode';year:number}) {
  const params=sourceSearchParams(search)
  if (title && /^[1-9]\d{0,10}$/.test(title.imdbId) && !params.has('imdb_id') && !params.has('parent_imdb_id') &&
      (!params.has('type') || params.get('type')===title.type) &&
      (!params.has('year') || Number(params.get('year'))===title.year)) {
    params.set(title.type==='movie'?'imdb_id':'parent_imdb_id',title.imdbId)
    params.set('type',title.type)
    if (title.type==='movie' && title.year) params.set('year',String(title.year))
  }
  return params
}

export function sourceLanguages(excluded:string[], hints:string[] = []) {
  const alternatives = [...new Set(hints)].filter(l=>l!=='en' && !excluded.includes(l) && /^[a-z]{2,3}(?:-[a-z]{2,4})?$/.test(l)).slice(0,4)
  return [...(!excluded.includes('en') ? ['en'] : []),'all',...(alternatives.length?[alternatives.join(',')]:[])]
}

/** A fuzzy hit can be a different film. Never suggest an unrelated release or guess an episode. */
export function matchingSources(items: SourceResult[], params: URLSearchParams, excluded: string[]) {
  const query = params.get('query') || ''
  const type = params.get('type')
  const year = params.get('year')
  return items.filter(({ attributes: a }) => {
    const d = a?.feature_details
    if (params.get('imdb_id') && String(d?.imdb_id) !== params.get('imdb_id')) return false
    if (params.get('parent_imdb_id') && String(d?.parent_imdb_id) !== params.get('parent_imdb_id')) return false
    if (!d || removedRelease(a) || excluded.includes(a.language) || a.foreign_parts_only) return false
    if (!a.files?.some(file => file.ticket) && !sourcePage(a)) return false
    if (d.feature_type === 'Episode') {
      return type !== 'movie' && Number.isInteger(d.season_number) && Number.isInteger(d.episode_number)
        && (!params.has('season_number') || d.season_number === Number(params.get('season_number')))
        && (!params.has('episode_number') || d.episode_number === Number(params.get('episode_number')))
        && !!d.parent_title && (params.has('parent_imdb_id') || exactTitle(d.parent_title, query))
    }
    return d.feature_type === 'Movie' && type !== 'episode' && (!year || Number(year) === Number(d.year))
      && !!d.title && (params.has('imdb_id') || exactTitle(d.title, query, d.year))
  }).sort(({ attributes: a }, { attributes: b }) =>
    Number(!!b.files?.some(f => f.ticket)) - Number(!!a.files?.some(f => f.ticket)) ||
    Number(b.from_trusted) - Number(a.from_trusted) || b.download_count - a.download_count)
}
