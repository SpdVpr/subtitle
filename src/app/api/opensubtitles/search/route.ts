import {obsoleteImport, removedRelease, unavailableSourcePage} from '@/lib/subtitle-availability.mjs'
import { NextRequest, NextResponse } from 'next/server'
import { resolveSubtitleTitles, type SearchChoice } from '@/lib/opensubtitles-title-search'
import { issueFileTicket } from '@/lib/opensubtitles-import-server'
import { sourcePage, sourceSearchParams, closestTitle, titleMatchesQuery } from '@/lib/opensubtitles-source'

// OpenSubtitles API configuration
const OPENSUBTITLES_API_URL = 'https://api.opensubtitles.com/api/v1'
const API_KEY = process.env.OPENSUBTITLES_API_KEY

interface OpenSubtitlesFile {
  file_id: number
  cd_number: number
  file_name: string | null
}

interface OpenSubtitlesFeatureDetails {
  feature_id: number
  feature_type: string
  year: number
  title: string
  movie_name: string
    season_number?: number
    episode_number?: number
    parent_title?: string
    parent_imdb_id?: number
  imdb_id: string
  tmdb_id: number
}

interface OpenSubtitlesUploader {
  uploader_id: number
  name: string
  rank: string
}

interface OpenSubtitlesSubtitle {
  id: string
  type: string
  attributes: {
    subtitle_id: string
    language: string
    download_count: number
    new_download_count: number
    hearing_impaired: boolean
    hd: boolean
    fps: number
    votes: number
    ratings: number
    from_trusted: boolean
    foreign_parts_only: boolean
    upload_date: string
    ai_translated: boolean
    machine_translated: boolean
    release: string
    comments: string | null
    legacy_subtitle_id: number
    uploader: OpenSubtitlesUploader
    feature_details: OpenSubtitlesFeatureDetails
    url: string | null
    slug?: string
    download_url?: string
    files: OpenSubtitlesFile[]
    moviehash_match: boolean
  }
}

export async function GET(request: NextRequest) {
  try {
    // Check if API key is configured
    if (!API_KEY) {
      return NextResponse.json(
        { error: 'OpenSubtitles API key not configured' },
        { status: 500 }
      )
    }

    const incoming = new URL(request.url).searchParams
    const searchParams = sourceSearchParams(incoming.toString())
    searchParams.set('page', incoming.get('page') || '1')
    if (searchParams.get('type') === 'all') searchParams.delete('type')

    // Extract search parameters
    const query = searchParams.get('query')
    const languages = searchParams.get('languages') === 'all' ? '' : searchParams.get('languages') || 'en'
    const imdb_id = searchParams.get('imdb_id')
    const parent_imdb_id = searchParams.get('parent_imdb_id')
    const tmdb_id = searchParams.get('tmdb_id')
    const parent_tmdb_id = searchParams.get('parent_tmdb_id')
    const type = searchParams.get('type') as 'movie' | 'episode' | null
    const season_number = searchParams.get('season_number')
    const episode_number = searchParams.get('episode_number')
    const year = searchParams.get('year')
    const page = searchParams.get('page') || '1'
    const per_page = searchParams.get('per_page') || '20'

    if ((query && query.length > 240) || (year && !/^\d{4}$/.test(year))) {
      return NextResponse.json({error:'Invalid title or year'}, { status: 400 })
    }
    if (!query && !imdb_id && !tmdb_id && !parent_imdb_id && !parent_tmdb_id) {
      return NextResponse.json(
        { error: 'At least one search parameter (query, imdb_id, parent_imdb_id, tmdb_id, or parent_tmdb_id) is required' },
        { status: 400 }
      )
    }

    // Build OpenSubtitles API URL
    const apiUrl = new URL(`${OPENSUBTITLES_API_URL}/subtitles`)

    if (query && !imdb_id && !parent_imdb_id && !tmdb_id && !parent_tmdb_id) apiUrl.searchParams.set('query', query)
    if (languages) apiUrl.searchParams.set('languages', languages)
    if (imdb_id) apiUrl.searchParams.set('imdb_id', imdb_id)
    if (parent_imdb_id) apiUrl.searchParams.set('parent_imdb_id', parent_imdb_id)
    if (tmdb_id) apiUrl.searchParams.set('tmdb_id', tmdb_id)
    if (parent_tmdb_id) apiUrl.searchParams.set('parent_tmdb_id', parent_tmdb_id)
    if (type) apiUrl.searchParams.set('type', type)
    if (season_number) apiUrl.searchParams.set('season_number', season_number)
    if (episode_number) apiUrl.searchParams.set('episode_number', episode_number)
    if (year) apiUrl.searchParams.set('year', year)
    apiUrl.searchParams.set('page', page)
    apiUrl.searchParams.set('per_page', per_page)

    for (const key of ['trusted_sources', 'ai_translated', 'machine_translated']) {
      const value = searchParams.get(key)
      if (value && ['only', 'include', 'exclude'].includes(value)) apiUrl.searchParams.set(key, value)
    }

    const byId = !!(imdb_id || parent_imdb_id || tmdb_id || parent_tmdb_id)
    // "best in show subtitles" searches "Best in" with "Best in Show" as an alternate reading,
    // "inception movie" the reverse. Try the longest reading first and stop at the first one the
    // provider confirms as an exact title, one reading at a time: the provider limits requests per
    // IP per second, so this never sends more parallel requests than a plain search does.
    // Without a confirmation the query goes out as sent.
    const readings = query && !byId ? [query, ...searchParams.getAll('alternate').slice(0, 2)]
      .map((text, order) => ({ text, order })).sort((a, b) => b.text.length - a.text.length || a.order - b.order).map(r => r.text) : []
    let resolved: Awaited<ReturnType<typeof resolveSubtitleTitles>> = { matches: [], choices: [], suggestion: undefined, identity: undefined }
    let title = query
    const resolving = Date.now()
    for (const reading of readings) {
      const result = await resolveSubtitleTitles(reading, type, year, url => fetch(url, {
        headers: { 'Api-Key': API_KEY!, 'User-Agent': 'SubtitleBot v1.0' },
        signal: AbortSignal.timeout(4500), next: { revalidate: 3600 },
      }))
      if (result.matches.length) { resolved = result; title = reading; break }
      if (reading === query) resolved = result
      // A slow provider must not stack several title lookups before the actual search.
      if (Date.now() - resolving > 3000) break
    }
    if (title && apiUrl.searchParams.has('query')) apiUrl.searchParams.set('query', title)

    async function lookup(apiUrl: URL) {
      // Make request to OpenSubtitles API with retry logic
      let response: Response
      let retries = 0
      const maxRetries = 2

      do {
        response = await fetch(apiUrl.toString(), {
          method: 'GET',
          signal: AbortSignal.timeout(15000),
          headers: {
            'Api-Key': API_KEY!,
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'User-Agent': 'SubtitleBot v1.0 (https://www.subtitlebot.com)',
          },
        })

        console.log('OpenSubtitles API response status:', response.status)

        // Retry a short provider throttle once. Never retry file downloads here.
        if (response.status === 429 && retries === 0) {
          const after = Number(response.headers.get('retry-after'))
          if (after > 0 && after <= 2) {
            retries++
            await new Promise(resolve => setTimeout(resolve, after * 1000 + 100 + Math.random() * 150))
            continue
          }
        }

        // Other client errors must go back to the caller.
        if (response.ok || (response.status >= 400 && response.status < 500)) {
          break
        }

        // For server errors (5xx), wait and retry
        if (retries < maxRetries && response.status >= 500) {
          console.log(`Retrying API call (attempt ${retries + 1}/${maxRetries})`)
          await new Promise(resolve => setTimeout(resolve, 1000 * (retries + 1)))
          retries++
        } else {
          break
        }
      } while (retries <= maxRetries)

      if (!response.ok) {
        await response.body?.cancel()
        console.error('OpenSubtitles API error:', response.status)

        let errorMessage = 'Failed to search subtitles'
        let details = 'API request failed'

        if (response.status === 429) {
          details = 'Rate limit exceeded. Please try again later.'
        } else if (response.status === 502 || response.status === 503) {
          details = 'OpenSubtitles service is temporarily unavailable. Please try again in a few minutes.'
        } else if (response.status === 401) {
          details = 'API authentication failed'
        } else if (response.status >= 500) {
          details = 'OpenSubtitles server error. Please try again later.'
        }

        return { error: NextResponse.json(
          {
            error: errorMessage,
            details: details,
            status: response.status
          },
          { status: response.status >= 500 ? 503 : response.status }
        ) }
      }

      const data = await response.json()

      const parent = apiUrl.searchParams.get('parent_imdb_id')
      const movie = apiUrl.searchParams.get('imdb_id')
      const kind = apiUrl.searchParams.get('type')
      let hidden=0
      const entries: OpenSubtitlesSubtitle[] = (data.data || []).filter((item: OpenSubtitlesSubtitle) => {
        const attrs = item.attributes
        if (removedRelease(attrs) || (unavailableSourcePage(attrs) &&
          !attrs.files?.some(file => file.file_id > 0 && !obsoleteImport(file.file_id)))) {
          hidden++
          return false
        }
        const d = item.attributes?.feature_details
        if (!d || (kind === 'movie' && d.feature_type !== 'Movie') ||
            (kind === 'episode' && d.feature_type !== 'Episode')) return false
        if (d.feature_type === 'Movie') return (!year || Number(d.year) === Number(year)) &&
          (!movie || Number(d.imdb_id) === Number(movie)) && !season_number && !episode_number
        return (!parent || Number(d.parent_imdb_id) === Number(parent)) &&
          (!season_number || Number(d.season_number) === Number(season_number)) &&
          (!episode_number || Number(d.episode_number) === Number(episode_number))
      })
      return { data: { ...data, ...(hidden?{total_count:Math.max(entries.length,data.total_count-hidden)}:{}), data: entries } as {data: OpenSubtitlesSubtitle[]; total_count: number; total_pages: number} }
    }

    // One result set owns pagination. Try the other media type on an empty
    // or unrelated match, without replacing an explicit film, episode or ID.
    const probes: URL[] = []
    function add(choice?: SearchChoice, kind?: string) {
      const url = new URL(apiUrl)
      if (choice) {
        url.searchParams.delete('query')
        url.searchParams.set(choice.type === 'movie' ? 'imdb_id' : 'parent_imdb_id', choice.imdbId)
        url.searchParams.set('type', choice.type)
      } else if (kind) url.searchParams.set('type', kind)
      if (!probes.some(p => p.href === url.href)) probes.push(url)
    }
    const first = resolved.matches[0]
    if (first) {
      add(first)
      const next = resolved.matches.find(c=>c.type === first.type && c.imdbId !== first.imdbId)
      const other = resolved.matches.find(c => c.type !== first.type)
      if (next) add(next)
      if (other) add(other)
      else if (!type) add(undefined, first.type === 'movie' ? 'episode' : 'movie')
      if (probes.length<3) add()
    } else {
      add()
      if (query && !type && !byId) { add(undefined, 'movie'); add(undefined, 'episode') }
    }
    const getTitle = (r: OpenSubtitlesSubtitle) => {
      const detail = r.attributes.feature_details
      return detail.parent_title || detail.title || ''
    }
    let chosen: { data: OpenSubtitlesSubtitle[]; total_count: number; total_pages: number } | undefined
    let selectedUrl = apiUrl
    let confirmed:SearchChoice|undefined
    let incomplete = false
    const possible: string[] = []
    for (const url of probes.slice(0,3)) {
      const result = await lookup(url).catch((err:unknown)=>{
        if (chosen) return { error:NextResponse.json({error:'incomplete'},{status:503}),data:undefined }
        throw err
      })
      if (result.error) {
        if (!chosen || (!chosen.data.length && result.error.status===429)) return result.error
        incomplete = true
        break
      }
      const data = result.data!
      const sameWork=resolved.matches.find(item=>item.imdbId===url.searchParams.get(item.type==='episode'?'parent_imdb_id':'imdb_id'))
      const relevant = !title || byId || !!sameWork && data.data.length>0 || data.data.some(r=>titleMatchesQuery(getTitle(r),title,[r.attributes.release]))
      possible.push(...data.data.map(getTitle))
      if (!chosen?.data.length || relevant) { chosen = data; selectedUrl = url; confirmed=sameWork }
      if (data.data.length && relevant || byId) break
    }
    if (!chosen) throw Error('Search unavailable')
    const data = chosen
    // A provider can return an unrelated film for a missing title. Keep its
    // name visible as an alternate result but don't associate a different ID.
    if (!data.data.length) confirmed=undefined
    const suggestion = title && !byId && !resolved.matches.length && !data.data.some(r=>titleMatchesQuery(getTitle(r),title,[r.attributes.release]))
      ? closestTitle(title, possible) || resolved.suggestion : undefined
    const scope = Object.fromEntries(['imdb_id','parent_imdb_id','type'].flatMap(key => {
      const value = selectedUrl.searchParams.get(key)
      return value ? [[key, value]] : []
    }))
    // Transform the response to include download URLs
    const transformedData = {
      ...data,
      choices: resolved.choices, identity:confirmed || resolved.identity, suggestion, scope, incomplete, ...(title ? { query: title } : {}),
      data: data.data.map((subtitle: OpenSubtitlesSubtitle) => ({
        ...subtitle,
        attributes: {
          ...subtitle.attributes,
          download_url: sourcePage(subtitle.attributes),
          files: (subtitle.attributes.files || []).filter(file => !obsoleteImport(file.file_id)).map(file => ({
            ...file,
            ticket: issueFileTicket(file.file_id, API_KEY),
          })),
        }
      }))
    }

    return NextResponse.json(transformedData, {
      headers: { 'Cache-Control': 'public, max-age=60, s-maxage=900, stale-while-revalidate=900' },
    })

  } catch (error) {
    console.error('OpenSubtitles search error:', error)

    return NextResponse.json(
      {
        error: 'Internal server error',
        details: 'Unable to connect to OpenSubtitles service. Please try again later.'
      },
      { status: 500 }
    )
  }
}
