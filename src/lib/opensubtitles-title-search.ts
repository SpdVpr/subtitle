import { closestTitle, exactTitle, normalizedTitle, sequel } from './opensubtitles-source'
import { catalogSeeds } from './subtitle-catalog'

export type SearchChoice = { imdbId: string; type: 'movie' | 'episode'; title: string; year: number }
type Feature = { attributes?: { title?: string; year?: string; imdb_id?: number; subtitles_count?: number; tmdb_id?: number | null } }
const display = (s: string) => s === s.toLowerCase() ? s.replace(/(^|[\s:-])(\p{L})/gu,
  (_,space,c) => space + c.toUpperCase()).replace(/ (And|Of|The|In|At|On|To|For)(?= )/g, w=>w.toLowerCase()) : s

// Keep title choices independent of whether the current language has releases.
// Provider order is useful for ranking, but does not disambiguate remakes.
export async function resolveSubtitleTitles(query: string, type: string | null, year: string | null,
  request: (url: URL) => Promise<Response>) {
  const noMovieRecord = new Set<string>()
  async function lookup(q: string, media: SearchChoice['type']): Promise<SearchChoice[]> {
    const url = new URL('https://api.opensubtitles.com/api/v1/features')
    url.searchParams.set('query', q)
    url.searchParams.set('type', media === 'movie' ? 'movie' : 'tvshow')
    if (year) url.searchParams.set('year', year)
    try {
      const response = await request(url)
      if (!response.ok) return []
      const body = await response.json()
      return (body.data as Feature[] || []).flatMap(({ attributes: a }) => {
        if (!a?.imdb_id || !a.title || a.subtitles_count === 0 || !Number.isSafeInteger(a.imdb_id) ||
          a.title.length > 150 || (year && Number(a.year) !== Number(year))) return []
        if (media === 'movie' && a.tmdb_id === null) noMovieRecord.add(String(a.imdb_id))
        return [{ title: display(a.title.trim()), year: Number(a.year) || 0, imdbId: String(a.imdb_id), type: media }]
      })
    } catch { return [] }
  }
  const [movies, series] = await Promise.all([
    type === 'episode' ? [] : lookup(query, 'movie'),
    type === 'movie' ? [] : lookup(query, 'episode'),
  ])
  const seeds: SearchChoice[] = catalogSeeds.filter(s => (!year || Number(year) === s.year) &&
    (!type || type === (s.type === 'movie' ? 'movie' : 'episode'))).map(s =>
    ({ imdbId: String(s.imdbId), title: s.title, year: s.year, type: s.type === 'movie' ? 'movie' : 'episode' }))
  const exact = (s: SearchChoice) => exactTitle(s.title, query)
  const part = sequel(query)
  const choices = [...movies, ...series, ...seeds.filter(exact)]
  if (part && type !== 'episode' && !choices.some(exact)) {
    for (const q of part.alternatives.filter(q=>normalizedTitle(q)!==normalizedTitle(query)).slice(0,2)) {
      choices.push(...await lookup(q, 'movie'))
      if (choices.some(exact)) break
    }
  }
  const found = choices.filter((v,i) => choices.findIndex(x=>x.type===v.type && x.imdbId===v.imdbId) === i)
  const literal = (s:SearchChoice) => s.title.toLowerCase()===query.trim().toLowerCase()
  const matches = found.filter(exact).sort((a,b) =>
    Number(literal(b))-Number(literal(a)) ||
    Number(normalizedTitle(b.title) === normalizedTitle(query)) - Number(normalizedTitle(a.title) === normalizedTitle(query)) ||
    Number(a.type === 'episode') - Number(b.type === 'episode') || b.year - a.year)
  const prefix = query.replace(/^the\s+/i,'').toLowerCase().trim()
  const related = (s:string) => {
    const title = s.replace(/^the\s+/i,'').toLowerCase()
    return title.startsWith(prefix) && /^[\s:.-]/.test(title.slice(prefix.length))
  }
  const family = found.filter(c => !part && !(year && matches.length) && c.type === 'movie' && !noMovieRecord.has(c.imdbId) && c.year && !exact(c) && prefix.length >= 4 &&
    related(c.title) && !/\b(?:making of|fanedit|trailer|behind the scenes)\b/i.test(c.title))
    .filter((c,i,all) => all.findIndex(x=>normalizedTitle(x.title)===normalizedTitle(c.title))===i).slice(0,9)
  const picker = [...matches.filter(c=>c.year), ...family].slice(0,12)
  const suggestion = matches.length ? undefined : closestTitle(query, [...found,...seeds].map(c=>c.title))
  return { matches, choices: picker.length > 1 ? picker.sort((a,b)=>a.year-b.year) : [], suggestion }
}
