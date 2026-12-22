import { closestTitle, exactTitle, normalizedTitle, sequel } from './opensubtitles-source'
import { catalogSeeds } from './subtitle-catalog'

export type SearchChoice = { imdbId: string; type: 'movie' | 'episode'; title: string; year: number; original?:string; sources?:string[] }
type Feature = { attributes?: { title?: string; original_title?:string; title_aka?:string[]; subtitles_counts?:Record<string,number>; year?: string; imdb_id?: number; subtitles_count?: number; tmdb_id?: number | null } }
const display = (s: string) => s === s.toLowerCase() ? s.replace(/(^|[\s:-])(\p{L})/gu,
  (_,space,c) => space + c.toUpperCase()).replace(/ (And|Of|The|In|At|On|To|For)(?= )/g, w=>w.toLowerCase()) : s

// Keep title choices independent of whether the current language has releases.
// Provider order is useful for ranking, but does not disambiguate remakes.
export async function resolveSubtitleTitles(query: string, type: string | null, year: string | null,
  request: (url: URL) => Promise<Response>) {
  // Match translations only when the provider ties both names to the same ID.
  const aliases = new Set<string>()
  const keyOf = (item: SearchChoice) => item.type+'-'+item.imdbId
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
        if (!a?.imdb_id || !a.title || !Number.isSafeInteger(a.imdb_id) ||
          a.title.length > 150 || (year && Number(a.year) !== Number(year))) return []
        if (media === 'movie' && a.tmdb_id === null) noMovieRecord.add(String(a.imdb_id))
        const original = a.original_title?.trim()
        const localized = [original, ...(Array.isArray(a.title_aka)?a.title_aka:[])].some(n=>
          typeof n==='string' && normalizedTitle(n)===normalizedTitle(query))
        const sources=Object.entries(a.subtitles_counts || {}).filter(([code,n])=>n>0 && /^[a-z]{2,3}(-[a-z]{2,4})?$/i.test(code))
          .sort((a,b)=>b[1]-a[1]).slice(0,8).map(([code])=>code.toLowerCase())
        const item:SearchChoice = {title:display(a.title.trim()), year:Number(a.year)||0, imdbId:String(a.imdb_id), type:media,
          ...(original && original.length<=150 && normalizedTitle(original)!==normalizedTitle(a.title) ? {original} : {}),
          ...(sources.length?{sources}:{})}
        if(localized) aliases.add(keyOf(item))
        return [item]
      })
    } catch { return [] }
  }
  const [movies, series] = await Promise.all([
    type === 'episode' ? [] as SearchChoice[] : lookup(query, 'movie'),
    type === 'movie' ? [] : lookup(query, 'episode'),
  ])
  const seeds: SearchChoice[] = catalogSeeds.filter(s => (!year || Number(year) === s.year) &&
    (!type || type === (s.type === 'movie' ? 'movie' : 'episode'))).map(s =>
    ({ imdbId: String(s.imdbId), title: s.title, year: s.year, type: s.type === 'movie' ? 'movie' : 'episode' }))
  const exact = (s: SearchChoice) => exactTitle(s.title, query) || aliases.has(keyOf(s))
  // Titles absent from the provider's text index. Verify the alternate against
  // live metadata, respecting explicit years. Never infer an ID from a partial hit.
  const originalIndex = new Map([['labolanegra','The Black Ball'],['samdoma','Home Alone']])
  const alternate = originalIndex.get(normalizedTitle(query))
  if (alternate && type!=='episode' && !movies.some(exact)) {
    movies.push(...(await lookup(alternate,'movie')).filter(exact))
  }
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
    if(title.startsWith(prefix) && /^[\s:.-]/.test(title.slice(prefix.length))) return true
    return prefix.length>=5 && title.split(/\s*[:–-]\s*/).includes(prefix)
  }
  const family = found.filter(c => !part && !(year && matches.length) && c.type === 'movie' && !noMovieRecord.has(c.imdbId) && c.year && !exact(c) && prefix.length >= 4 &&
    related(c.title) && !/\b(?:making of|fanedit|trailer|behind the scenes)\b/i.test(c.title))
    .filter((c,i,all) => all.findIndex(x=>normalizedTitle(x.title)===normalizedTitle(c.title))===i).slice(0,9)
  const picker = [...matches.filter(c=>c.year), ...family].slice(0,12)
  const identity=matches.length===1 ? matches[0] : undefined
  const suggestion = matches.length ? undefined : closestTitle(query, [...found,...seeds].map(c=>c.title))
  // A suffix shared by unrelated films (e.g. Doomsday) is different from
  // a franchise prefix. Surface the newest possibilities before older remakes.
  const newestFirst=family.some(c=>c.title.toLowerCase().endsWith(': '+prefix))
  return { matches, identity, choices: picker.length > 1 ? picker.sort((a,b)=>newestFirst ? b.year-a.year : a.year-b.year) : [], suggestion }
}
