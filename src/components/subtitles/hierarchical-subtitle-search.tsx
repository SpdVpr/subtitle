'use client'
import {identifyPremiere} from '@/lib/premieres'
import { languageName } from '@/i18n/site'
import { SavedTitles } from './saved-titles'
import { useSite } from '@/i18n/client'

import { useState, useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Languages, SlidersHorizontal, ArrowRight, Loader2, Search, Download, Calendar, Star, Users, Clock, ChevronRight, ChevronDown, Film, Tv, Image } from 'lucide-react'
import { toast } from 'sonner'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { usePhoneLayout } from '@/hooks/use-phone-layout'
import { MobileLanguagePicker } from '@/components/translation/mobile-language-picker'
import { SourceActions } from './source-actions'
import { GenerationLink } from '@/components/generation/generation-link'
import { ResultRating } from '@/components/feedback/result-rating'
import { MissingSubtitles } from './missing-subtitles'
import { TitleChoices } from './title-choices'
import type { SearchChoice } from '@/lib/opensubtitles-title-search'
import { recordSearch, searchStep, type Origin } from '@/lib/traffic/finder-client'
import { exactTitle, titleMatchesQuery, sourceSearchParams, retainResolvedTitle } from '@/lib/opensubtitles-source'
import { analytics } from '@/lib/analytics'
import { SUPPORTED_LANGUAGES } from '@/types/subtitle'
import {
  detectPreferredLanguage,
  fromOpenSubtitlesLanguageCode,
  toOpenSubtitlesLanguageCodes,
} from '@/lib/subtitle-catalog-languages'

interface SubtitleFile {
  ticket?: string
  file_id: number
  cd_number: number
  file_name: string | null
}

interface SubtitleResult {
  id: string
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
    comments: string
    uploader: {
      uploader_id: number
      name: string
      rank: string
    }
    feature_details: {
      feature_id: number
      feature_type: string
      year: number
      title: string
      movie_name: string
      imdb_id: string
      tmdb_id: number
    }
    url: string | null
    download_url: string | null
    slug?: string
    related_links?: Array<{
      label: string
      url: string
      img_url: string
    }>
    files: SubtitleFile[]
  }
}

interface SearchResponse {
  identity?: SearchChoice
  choices?: SearchChoice[]
  suggestion?: string
  scope?: Record<string,string>
  incomplete?: boolean
  /** The title reading the server searched, without words like "subtitles". */
  query?: string
  total_pages: number
  total_count: number
  per_page: number
  page: number
  data: SubtitleResult[]
}

// Grouped data structures
interface GroupedSubtitle extends SubtitleResult {
  season_number?: number
  episode_number?: number
}

// Keep import-only releases available, after releases with a public download.
function downloadsFirst(a: GroupedSubtitle, b: GroupedSubtitle) {
  return Number(!!b.attributes.download_url) - Number(!!a.attributes.download_url)
}

interface Episode {
  episode_number: number
  subtitles: GroupedSubtitle[]
}

interface Season {
  season_number: number
  episodes: Episode[]
}

interface Show {
  title: string
  year: number
  imdb_id: string
  tmdb_id: number
  feature_type: string
  seasons: Season[]
  movie_subtitles?: GroupedSubtitle[] // For movies
  subtitles?: GroupedSubtitle[] // Flat TV list after episode details load
  total_subtitles?: number
}

// Enhanced TMDB image component with real API integration
const TMDBImage = ({ tmdbId, type, className, openSubtitlesImageUrl }: {
  tmdbId: number,
  type: 'movie' | 'tv',
  className?: string,
  openSubtitlesImageUrl?: string
}) => {
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    const loadImage = async () => {
      // First, try to use OpenSubtitles image if available
      if (openSubtitlesImageUrl) {
        console.log('Using OpenSubtitles image:', openSubtitlesImageUrl)
        setImageUrl(openSubtitlesImageUrl)
        setLoading(false)
        return
      }

      // Fallback to TMDB if no OpenSubtitles image and tmdbId is available
      if (!tmdbId) {
        setLoading(false)
        setError(true)
        return
      }

      try {
        // Use TMDB API to get poster image
        const response = await fetch(`/api/tmdb/${type}/${tmdbId}`)
        if (response.ok) {
          const data = await response.json()
          if (data.poster_path) {
            setImageUrl(`https://image.tmdb.org/t/p/w300${data.poster_path}`)
          } else {
            setError(true)
          }
        } else {
          console.warn('TMDB API failed:', response.status, response.statusText)
          setError(true)
        }
      } catch (err) {
        console.warn('Failed to fetch TMDB image:', err)
        setError(true)
      } finally {
        setLoading(false)
      }
    }

    loadImage()
  }, [tmdbId, type, openSubtitlesImageUrl])

  if (loading) {
    return (
      <div className={`bg-gray-200 dark:bg-muted rounded-lg flex items-center justify-center animate-pulse ${className}`}>
        <div className="text-center p-2">
          <div className="h-8 w-8 bg-gray-300 dark:bg-muted-foreground/20 rounded mx-auto mb-1"></div>
          <div className="h-2 w-12 bg-gray-300 dark:bg-muted-foreground/20 rounded mb-1"></div>
          <div className="h-2 w-16 bg-gray-300 dark:bg-muted-foreground/20 rounded"></div>
        </div>
      </div>
    )
  }

  if (imageUrl && !error) {
    return (
      <div className={`rounded-lg overflow-hidden shadow-md ${className}`}>
        <img
          src={imageUrl}
          alt="" referrerPolicy="no-referrer" loading="lazy"
          className="w-full h-full object-cover"
          onError={() => setError(true)}
        />
      </div>
    )
  }

  // The adjacent label already includes the title, year and type.
  return (
    <div aria-hidden="true" className={`flex items-center justify-center bg-muted text-muted-foreground ${className}`}>
      {type === 'movie' ? <Film /> : <Tv />}
    </div>
  )
}

// Shared with the catalog language finder: "the language I watch in".
const LANGUAGE_STORAGE_KEY = 'subtitlebot.catalog.language'

// All targets are selectable, including languages that require translation.
const SEARCHABLE_LANGUAGES = SUPPORTED_LANGUAGES
const SEARCHABLE_CODES = new Set(SEARCHABLE_LANGUAGES.map((lang) => lang.code))
const LANGUAGE_BY_CODE = new Map(SEARCHABLE_LANGUAGES.map((lang) => [lang.code, lang]))
const osLanguages = (code: string) => toOpenSubtitlesLanguageCodes(code).join(',') || code

const TEXTS = {
  en: {
    enterQuery: 'Please enter a movie or TV series name',
    searchError: 'Search error',
    noResults: 'No subtitles found',
    found: (n: number) => `Found ${n} ${n === 1 ? 'show/movie' : 'shows/movies'}`,
    subtitleCount: (n: number) => `${n} ${n === 1 ? 'subtitle' : 'subtitles'}`,
    season: (n: number) => `Season ${n}`,
    episodeCount: (n: number) => `${n} ${n === 1 ? 'episode' : 'episodes'}`,
    episode: (n: number) => `Episode ${n}`,
    loadingEpisodes: 'Loading episodes...',
    needLanguage: (lang: string) => `Choose an English release below to translate to ${lang}. Try 5 minutes free.`,
    title: 'Search Subtitles',
    description: 'Search subtitles grouped by TV series and movies for better organization',
    queryPlaceholder: 'Movie or TV series name...',
    typeAll: 'All',
    typeMovie: 'Movie',
    typeSeries: 'TV Series',
    yearPlaceholder: 'Year (optional)',
    includeAI: 'Include AI/Machine translated',
    trustedOnly: 'Trusted sources only',
    search: 'Search',
    searching: 'Searching...',
    movieLabel: '🎬 Movie',
    seriesLabel: '📺 TV Series',
    trusted: 'Trusted',
    hearingImpaired: 'Hearing Impaired',
    aiTranslation: 'AI Translation',
    release: 'Release',
    downloads: (n: number) => `${n.toLocaleString('en-US')} downloads`,
  },
  cs: {
    enterQuery: 'Zadejte název filmu nebo seriálu',
    searchError: 'Chyba při vyhledávání',
    noResults: 'Žádné titulky nenalezeny',
    found: (n: number) => `Nalezeno ${n} ${n === 1 ? 'seriál/film' : 'seriálů/filmů'}`,
    subtitleCount: (n: number) => `${n} ${n === 1 ? 'titulek' : n >= 2 && n <= 4 ? 'titulky' : 'titulků'}`,
    season: (n: number) => `Série ${n}`,
    episodeCount: (n: number) => `${n} ${n === 1 ? 'díl' : n >= 2 && n <= 4 ? 'díly' : 'dílů'}`,
    episode: (n: number) => `Díl ${n}`,
    loadingEpisodes: 'Načítání epizod...',
    needLanguage: (lang: string) => `Vyberte anglické titulky. Cílový jazyk je ${lang}. Prvních 5 minut zdarma.`,
    title: 'Hledat titulky',
    description: 'Výsledky seskupené podle seriálů a filmů',
    queryPlaceholder: 'Název filmu nebo seriálu...',
    typeAll: 'Vše',
    typeMovie: 'Film',
    typeSeries: 'Seriál',
    yearPlaceholder: 'Rok (nepovinné)',
    includeAI: 'Včetně AI/strojových překladů',
    trustedOnly: 'Jen důvěryhodné zdroje',
    search: 'Hledat',
    searching: 'Hledám...',
    movieLabel: '🎬 Film',
    seriesLabel: '📺 Seriál',
    trusted: 'Ověřené',
    hearingImpaired: 'Pro neslyšící',
    aiTranslation: 'AI překlad',
    release: 'Verze',
    downloads: (n: number) => `${n.toLocaleString('cs-CZ')} stažení`,
  },
}

export function HierarchicalSubtitleSearch({ locale = 'en', children, transfer }: {
  locale?: 'en' | 'cs'; children: React.ReactNode; transfer?: {query:string;language:string}
}) {
  const { tr, uiLocale } = useSite()

  const isCs = locale === 'cs'
  const t = locale === 'cs' ? TEXTS.cs : {
    ...TEXTS.en,
    ...Object.fromEntries(Object.entries(TEXTS.en).filter(([, value]) => typeof value === 'string').map(([key, text]) => [key, tr(String(text))])),
    found: (n: number) => tr('Results: %1', n),
    subtitleCount: (n: number) => tr('Subtitles: %1', n),
    season: (n: number) => tr('Season %1', n),
    episode: (n: number) => tr('Episode %1', n),
    episodeCount: (n: number) => tr('Episodes: %1', n),
    downloads: (n: number) => tr('Downloads: %1', n.toLocaleString(uiLocale)),
    needLanguage: (lang: string) => tr('Choose an English release below to translate to %1. Try 5 minutes free.', lang),
  }
  const phone = usePhoneLayout()
  const [filters, setFilters] = useState(false)
  const titleField = useRef<HTMLInputElement>(null)
  const resultsStart = useRef<HTMLDivElement>(null)
  const scrollAfterSearch = useRef(false)

  const [query, setQuery] = useState('')
  const [language, setLanguage] = useState('en')
  // The language the visitor actually wants; stays set while they browse English files to translate.
  const [wantedLanguage, setWantedLanguage] = useState<string | null>(null)
  const [lastSearch, setLastSearch] = useState<{ query: string; language: string; found: number; search: string; target?: string; finder?: string; choices?: SearchChoice[]
    suggestion?: string; selected?: string; identity?:SearchChoice; incomplete?: boolean; scope?: Record<string,string> } | null>(null)
  const [type, setType] = useState<'movie' | 'episode' | 'all'>('all')
  const [year, setYear] = useState('')
  const [shows, setShows] = useState<Show[]>([])
  const [openedSource,setOpenedSource] = useState<string>()
  const [loading, setLoading] = useState(false)
  const [totalCount, setTotalCount] = useState(0)
  const [expandedShows, setExpandedShows] = useState<Set<string>>(new Set())
  const [expandedSeasons, setExpandedSeasons] = useState<Set<string>>(new Set())
  const [showEpisodes, setShowEpisodes] = useState<Map<string, Show>>(new Map()) // Store detailed episode data
  const [includeAI, setIncludeAI] = useState(false)
  const [trustedOnly, setTrustedOnly] = useState(false)
  const filterCount = [type !== 'all', !!year, includeAI, trustedOnly].filter(Boolean).length
  const [currentPage, setCurrentPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const searchResults = useRef<SubtitleResult[]>([])
  const seriesScope = useRef(new URLSearchParams())
  const autoSearchDone = useRef(false)
  const nextSearch = useRef(false)
  const [episodePages, setEpisodePages] = useState<Map<string, { page: number; total: number }>>(new Map())
  const [episodeLoading, setEpisodeLoading] = useState(false)

  useEffect(() => {
    if (loading || !lastSearch || !scrollAfterSearch.current) return
    scrollAfterSearch.current = false
    resultsStart.current?.scrollIntoView({ block: 'start' })
  }, [loading, lastSearch])

  console.log('🔧 Component state:', { query, loading, shows: shows.length, totalCount })

  // Helper function to extract season/episode from release string
  const extractSeasonEpisode = (release: string): { season?: number, episode?: number } => {
    // Try to match patterns like S01E01, s1e1, Season.1.Episode.1, etc.
    const patterns = [
      /[Ss](\d+)[Ee](\d+)/,
      /Season\.?(\d+)\.?Episode\.?(\d+)/i,
      /(\d+)x(\d+)/
    ]

    for (const pattern of patterns) {
      const match = release.match(pattern)
      if (match) {
        return {
          season: parseInt(match[1]),
          episode: parseInt(match[2])
        }
      }
    }
    return {}
  }

  // Helper function to detect if a subtitle is actually a TV series episode
  const isActuallyTVSeries = (subtitle: SubtitleResult): boolean => {
    const release = subtitle.attributes.release
    const title = subtitle.attributes.feature_details.title || ''
    const movieName = subtitle.attributes.feature_details.movie_name || ''

    // Check for season/episode patterns in release name
    const hasSeasonEpisode = /S\d+E\d+/i.test(release) || /Season\s+\d+/i.test(release) || /Episode\s+\d+/i.test(release)

    // Check for TV series indicators in title or movie_name
    const hasTVIndicators = /\s(S\d+E\d+|\d+x\d+)\s/i.test(title) ||
                           /\s(S\d+E\d+|\d+x\d+)\s/i.test(movieName) ||
                           title.includes('"') || movieName.includes('"') // Quotes often indicate TV episodes

    const result = hasSeasonEpisode || hasTVIndicators

    // Debug logging
    if (result) {
      console.log('🔍 TV Series detected:', {
        title,
        movieName,
        release,
        hasSeasonEpisode,
        hasTVIndicators,
        result
      })
    }

    return result
  }

  // Extract base series name (remove episode info)
  const extractSeriesName = (title: string, movieName: string): string => {
    console.log('🔍 Extracting series name from:', { title, movieName })

    // Try to extract series name from movie_name first (often more accurate)
    if (movieName.includes('"')) {
      // Pattern: "2025 - \"Dexter: Original Sin\" Blood Drive"
      const match = movieName.match(/^(\d+\s*-\s*)?[""]([^"""]+)[""]/)
      if (match && match[2]) {
        const seriesName = match[2].trim()
        console.log('✅ Extracted from movie_name:', seriesName)
        return seriesName
      }
    }

    // Fallback to title processing
    const processed = title
      .replace(/^"([^"]+)".*/, '$1') // Remove quotes and episode title
      .replace(/\s+S\d+E\d+.*$/i, '') // Remove "S01E01" and everything after
      .replace(/\s+Season\s+\d+.*$/i, '') // Remove "Season 1" and everything after
      .replace(/\s+Episode\s+\d+.*$/i, '') // Remove "Episode 1" and everything after
      .replace(/\s+\d+x\d+.*$/i, '') // Remove "1x01" and everything after
      .replace(/\s+\(\d{4}\)$/, '') // Remove year in parentheses at the end
      .trim()

    console.log('⚠️ Fallback to title processing:', processed)
    return processed
  }

  // Group subtitles by show only (don't group by episodes yet)
  const groupSubtitles = (subtitles: SubtitleResult[], searchQuery: string = ''): Show[] => {
    console.log('🔍 Grouping subtitles:', subtitles.length, 'items')
    const showsMap = new Map<string, Show>()

    subtitles.forEach(subtitle => {
      const { feature_details } = subtitle.attributes

      // Determine if this is actually a TV series episode despite being marked as "Movie"
      const isActuallyTV = feature_details.feature_type === 'Episode' || isActuallyTVSeries(subtitle)

      // For TV series, extract base series name
      let displayTitle = feature_details.title
      let showKey = `${feature_details.imdb_id}-${feature_details.title}-${feature_details.year}`

      if (isActuallyTV) {
        // Use parent_title if available (for proper series grouping), otherwise extract from title
        displayTitle = (feature_details as any).parent_title || extractSeriesName(feature_details.title, feature_details.movie_name || '')
        // Use parent_imdb_id if available for better grouping
        const parentId = (feature_details as any).parent_imdb_id || feature_details.imdb_id
        showKey = `series-${parentId}-${displayTitle}`
        console.log('📺 TV Series detected:', feature_details.title, '→', displayTitle, 'key:', showKey)
      }

      if (!showsMap.has(showKey)) {
        // For episodes, prefer parent IDs so that follow-up fetches cover the whole series
        const seriesImdbId: string = String((feature_details as any).parent_imdb_id || feature_details.imdb_id)
        const seriesTmdbId: number = (feature_details as any).parent_tmdb_id || feature_details.tmdb_id

        showsMap.set(showKey, {
          title: displayTitle,
          year: feature_details.year,
          imdb_id: isActuallyTV ? seriesImdbId : String(feature_details.imdb_id),
          tmdb_id: isActuallyTV ? seriesTmdbId : feature_details.tmdb_id,
          feature_type: isActuallyTV ? 'Episode' : feature_details.feature_type,
          seasons: [],
          movie_subtitles: !isActuallyTV ? [] : undefined,
          total_subtitles: 0 // Add counter for total subtitles
        })
      }

      const show = showsMap.get(showKey)!
      show.total_subtitles = (show.total_subtitles || 0) + 1

      if (!isActuallyTV) {
        // For movies, store the subtitles
        if (!show.movie_subtitles) show.movie_subtitles = []
        show.movie_subtitles.push(subtitle as GroupedSubtitle)
      }
      // For TV series, we'll load episodes on demand when user clicks on the show
    })

    // Sort shows by relevance and popularity
    const shows = Array.from(showsMap.values())
    for (const show of shows) show.movie_subtitles?.sort(downloadsFirst)
    console.log('📊 Before sorting:', shows.map(s => `${s.title} (${s.feature_type}, ${s.total_subtitles} subs)`))

    const sorted = shows.sort((a, b) => {
      const rank = (s: Show) => exactTitle(s.title,searchQuery,s.year) ? 0
        : titleMatchesQuery(s.title,searchQuery,s.movie_subtitles?.map(item=>item.attributes.release)) ? 1 : 2
      const diff = rank(a)-rank(b)
      if (diff) return diff

      // 2. Prioritize TV series over movies when searching for series
      if (a.feature_type === 'Episode' && b.feature_type === 'Movie') return -1
      if (a.feature_type === 'Movie' && b.feature_type === 'Episode') return 1

      // 3. Sort by total number of subtitles (more popular shows first)
      const subtitleDiff = (b.total_subtitles || 0) - (a.total_subtitles || 0)
      if (subtitleDiff !== 0) return subtitleDiff

      // 4. Sort by year (newer first)
      return (b.year || 0) - (a.year || 0)
    })

    console.log('📊 After sorting:', sorted.map(s => `${s.title} (${s.feature_type}, ${s.total_subtitles} subs)`))
    return sorted
  }

  // Load detailed episodes for a specific show
  const loadShowEpisodes = async (show: Show, searchLanguage = lastSearch?.language || language, page = 1, force = false) => {
    // Use the same key format as in groupSubtitles
    const showKey = show.feature_type === 'Episode'
      ? `series-${show.imdb_id}-${show.title}`
      : `${show.imdb_id}-${show.title}-${show.year}`

    // If already loaded, don't reload
    if (!force && page === 1 && showEpisodes.has(showKey)) {
      return
    }

    setEpisodeLoading(true)
    try {
      // Search for all episodes of this specific show
      const params = new URLSearchParams({
        languages: osLanguages(searchLanguage),
        per_page: '100',
        type: 'episode',
        page: String(page),
        parent_imdb_id: show.imdb_id?.toString() || ''
      })
      seriesScope.current.forEach((value, key) => params.set(key, value))

      if (trustedOnly) params.set('trusted_sources', 'only')
      if (!includeAI) {
        params.set('ai_translated', 'exclude')
        params.set('machine_translated', 'exclude')
      }
      const response = await fetch(`/api/opensubtitles/search?${params}`)
      if (!response.ok) throw new Error('Failed to fetch episodes')

      const data = await response.json()

      // Group the detailed results by season/episode
      const previous = page > 1 ? showEpisodes.get(showKey)?.subtitles || [] : []
      const combined: SubtitleResult[] = Array.from(new Map<string, SubtitleResult>([...previous, ...data.data].map(item => [item.id, item])).values())
      const detailedShow = groupDetailedSubtitles(combined, show)
      setEpisodePages(prev => new Map(prev).set(showKey, { page, total: data.total_pages }))

      setShowEpisodes(prev => new Map(prev).set(showKey, detailedShow))
    } catch (error) {
      console.error('Error loading show episodes:', error)
      toast.error(t.searchError)
    } finally {
      setEpisodeLoading(false)
    }
  }

  // Group subtitles with full season/episode structure
  const groupDetailedSubtitles = (subtitles: SubtitleResult[], show: Show): Show => {
    const seasonsMap = new Map<number, Season>()

    subtitles.forEach(subtitle => {
      const fd = subtitle.attributes.feature_details as any
      // Prefer explicit season/episode from feature_details, fallback to parsing the release name
      const parsed = extractSeasonEpisode(subtitle.attributes.release)
      const seasonFromApi = fd?.season_number as number | undefined
      const episodeFromApi = fd?.episode_number as number | undefined
      const season = seasonFromApi ?? parsed.season
      const episode = episodeFromApi ?? parsed.episode

      const groupedSubtitle: GroupedSubtitle = {
        ...subtitle,
        season_number: season,
        episode_number: episode
      }

      const seasonNumber = season ?? 1
      const episodeNumber = episode ?? 1

      if (!seasonsMap.has(seasonNumber)) {
        seasonsMap.set(seasonNumber, { season_number: seasonNumber, episodes: [] })
      }

      const seasonObj = seasonsMap.get(seasonNumber)!
      let episodeObj = seasonObj.episodes.find(e => e.episode_number === episodeNumber)

      if (!episodeObj) {
        episodeObj = { episode_number: episodeNumber, subtitles: [] }
        seasonObj.episodes.push(episodeObj)
      }

      episodeObj.subtitles.push(groupedSubtitle)
    })

    // Sort seasons and episodes
    const seasons = Array.from(seasonsMap.values())
    seasons.sort((a, b) => a.season_number - b.season_number)
    seasons.forEach(season => {
      season.episodes.sort((a, b) => a.episode_number - b.episode_number)
      for (const episode of season.episodes) episode.subtitles.sort(downloadsFirst)
    })

    return {
      ...show,
      seasons,
      subtitles: subtitles as GroupedSubtitle[],
    }
  }

  const handleSearch = async (queryOverride?: string, languageOverride?: string, page = 1, initial?: URLSearchParams, origin: Origin = 'typed', picked?: SearchChoice) => {
    const requestedType = picked?.type || initial?.get('type') || (origin==='anime' ? 'all' : null)
    const onlyTrusted = origin==='anime' ? false : initial ? initial.get('trusted') === '1' : trustedOnly
    const withAI = origin==='anime' ? false : initial ? initial.get('includeAI') === '1' : includeAI
    const requestedTarget = origin==='anime' ? languageOverride : initial?.get('targetLanguage') || wantedLanguage
    const target = requestedTarget && SEARCHABLE_CODES.has(requestedTarget) && requestedTarget !== (languageOverride || language) ? requestedTarget : undefined
    let typeFilter = requestedType === 'episode' || requestedType === 'movie' || requestedType === 'all' ? requestedType : type
    const yearFilter = origin==='anime' ? '' : picked ? (picked.type === 'movie' ? String(picked.year) : '') : initial?.get('year')?.match(/^\d{4}$/)?.[0] || year
    if (loading) return
    const effectiveQuery = typeof queryOverride === 'string' ? queryOverride.trim() : query.trim()
    const searchLanguage = languageOverride || language
    if (!effectiveQuery) {
      toast.error(t.enterQuery)
      return
    }

    if (origin === 'typed' && nextSearch.current && page===1) {
      origin = 'next_search'
      nextSearch.current = false
    }
    scrollAfterSearch.current = phone && page === 1
    if (phone) {
      titleField.current?.blur()
      setFilters(false)
    }
    console.log('🎯 Current type value:', type)
    setLoading(true)
    if (page === 1) {
      searchResults.current = []
      setShows([])
      setOpenedSource(undefined)
      setHasMore(false)
      setLastSearch(null)
      setShowEpisodes(new Map())
      setEpisodePages(new Map())
      setExpandedShows(new Set())
      setExpandedSeasons(new Set())
    }

    try {
      const params = (page > 1 || origin==='english') && lastSearch ? new URLSearchParams(lastSearch.search) : sourceSearchParams(new URLSearchParams({
        query: effectiveQuery,
        languages: osLanguages(searchLanguage),
        per_page: '200', // Get more results for better coverage
        ...(yearFilter ? {year:yearFilter} : {}),
        ...(typeFilter === 'movie' ? { type: 'movie' } : {}),
      }).toString())
      const series = initial?.get('seriesId')
      if (origin==='next_episode' && series && /^[1-9]\d{0,10}$/.test(series) && params.has('episode_number')) {
        params.set('parent_imdb_id',series)
      }
      if (origin === 'english') params.set('languages', 'en')
      if (picked) {
        params.set(picked.type === 'movie' ? 'imdb_id' : 'parent_imdb_id', picked.imdbId)
        params.set('query',picked.title)
        if (picked.type === 'episode') for (const key of ['season_number','episode_number']) {
          const number = new URLSearchParams(lastSearch?.search).get(key)
          if (number) params.set(key,number)
        }
      }
      const requestedTitle = params.get('query') || effectiveQuery
      seriesScope.current = new URLSearchParams()
      if (params.get('type') === 'episode') {
        typeFilter = 'episode'
        for (const key of ['season_number', 'episode_number']) {
          const value = params.get(key)
          if (value) seriesScope.current.set(key, value)
        }
      }

      if (page === 1 && origin !== 'english') {
        if (typeFilter !== 'all') params.set('type', typeFilter)
        if (onlyTrusted) params.set('trusted_sources', 'only')
        if (!withAI) {
          params.set('ai_translated', 'exclude')
          params.set('machine_translated', 'exclude')
        }
      } else if (page>1 && lastSearch?.scope) {
        for (const [k,v] of Object.entries(lastSearch.scope)) params.set(k,v)
      }
      params.set('page',String(page))
      if (!toOpenSubtitlesLanguageCodes(searchLanguage).length) {
        const finder = recordSearch({query:effectiveQuery,origin,language:searchLanguage,matched:0,displayed:0})
        setLastSearch({ query: effectiveQuery, target, identity:picked, language: searchLanguage, found: 0, search: params.toString(),finder })
        return
      }
      const response = await fetch(`/api/opensubtitles/search?${params}`)

      if (!response.ok) {
        const error = await response.json()
        const errorMessage = error.details || error.error || t.searchError
        throw new Error(errorMessage)
      }

      const data: SearchResponse = await response.json()
      const titleQuery = retainResolvedTitle(params, data.query) || requestedTitle
      console.log('📊 Raw API data:', data.data.length, 'subtitles')
      searchResults.current = Array.from(new Map([...searchResults.current, ...data.data].map(item => [item.id, item])).values())
      setCurrentPage(page)
      setHasMore(page < data.total_pages)
      const groupedShows = groupSubtitles(searchResults.current, titleQuery)
      console.log('🎭 Grouped shows:', groupedShows.length, 'shows')

      const identity = picked || data.identity || (page>1 || origin==='english' ? lastSearch?.identity : undefined)
      const matching = groupedShows.filter(show => (identity && identity.imdbId===String(show.imdb_id) &&
        (identity.type==='episode')===(show.feature_type==='Episode')) || titleMatchesQuery(show.title, titleQuery, show.movie_subtitles?.map(item => item.attributes.release)))
      const matched = matching.length
      const exact = matching.filter(s=>exactTitle(s.title,titleQuery,s.year))
      const single = exact.length===1 ? exact[0] : matched === 1 && !data.choices?.length ? matching[0] : undefined
      const finder = page > 1 ? lastSearch?.finder : recordSearch({
        query:effectiveQuery,origin,language:searchLanguage,matched,displayed:groupedShows.length,
        suggestion:!matched ? data.suggestion : undefined,year:params.get('year') || undefined,episode:params.has('episode_number'),
        title:single ? single.title + (single.feature_type==='Movie' && single.year ? ' ('+single.year+')' : '') : undefined,medium:single ? single.feature_type==='Movie' ? 'movie' : 'tv' : undefined,
      })
      analytics.subtitleSearchCompleted('opensubtitles', searchLanguage, data.total_count, { displayed: groupedShows.length, matched })
      setShows(groupedShows)
      setTotalCount(data.total_count)
      const choices = page > 1 || picked || origin==='english' ? lastSearch?.choices : data.choices
      setLastSearch({
        query: effectiveQuery, target, finder, choices, identity, selected: picked?.imdbId || data.scope?.imdb_id || data.scope?.parent_imdb_id,
        suggestion: !matched ? data.suggestion : undefined, scope:data.scope, incomplete:data.incomplete,
        search: page > 1 && lastSearch ? lastSearch.search : params.toString(), language: searchLanguage, found: matched,
      })

      // Auto-expand first show if there's only one
      if (page === 1 && groupedShows.length === 1 && matched>0 && !data.suggestion) {
        const firstShow = groupedShows[0]
        const showKey = firstShow.feature_type === 'Episode'
          ? `series-${firstShow.imdb_id}-${firstShow.title}`
          : `${firstShow.imdb_id}-${firstShow.title}-${firstShow.year}`

        setExpandedShows(prev => new Set(prev).add(showKey))
        if (params.has('season_number')) {
          setExpandedSeasons(new Set([showKey + '-season-' + params.get('season_number')]))
        }
        // Load episodes for the first show
        if (firstShow.feature_type === 'Episode') void loadShowEpisodes(firstShow, searchLanguage, 1, true)
      }

      if (matched > 0) toast.success(t.found(groupedShows.length))
    } catch (error) {
      console.error('Search error:', error)
      toast.error(error instanceof Error ? error.message : t.searchError)
    } finally {
      setLoading(false)
    }
  }

  // Preselect the visitor's language: last choice, then the page locale, then the browser.
  useEffect(() => {
    let initial = ''
    try {
      initial = window.localStorage.getItem(LANGUAGE_STORAGE_KEY) || ''
    } catch {}
    if (!SEARCHABLE_CODES.has(initial)) {
      initial = (isCs ? 'cs' : '') || detectPreferredLanguage(navigator.languages || [navigator.language], SEARCHABLE_CODES) || 'en'
    }
    if (initial !== 'en') setWantedLanguage(initial)
    // A ?q= link (e.g. "Get English .srt" from the catalog) searches in English on mount.
    if (!new URLSearchParams(window.location.search).get('q')?.trim()) setLanguage(initial)
  }, [isCs])

  const handleLanguageChange = (code: string) => {
    setLanguage(code)
    setWantedLanguage(code === 'en' ? null : code)
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, code)
    } catch {}
  }

  const showEnglishInstead = () => {
    if (!lastSearch) return
    setWantedLanguage(lastSearch.language)
    setLanguage('en')
    void handleSearch(lastSearch.query, 'en', 1, undefined, 'english')
  }

  useEffect(() => {
    if (autoSearchDone.current) return
    const initial = new URLSearchParams(window.location.search)
    const initialQuery = initial.get('q')?.trim()
    if (!initialQuery) {
      const language = initial.get('targetLanguage')
      if (initial.get('follow')==='more') nextSearch.current = true
      const requested = nextSearch.current && initial.get('searchLanguage')
      if (language && SEARCHABLE_CODES.has(language)) {
        const useSource = requested && SEARCHABLE_CODES.has(requested) && requested!==language
        setLanguage(useSource ? requested : language)
        setWantedLanguage(useSource || language!=='en' ? language : null)
      }
      return
    }
    autoSearchDone.current = true
    const premiere=identifyPremiere(initial)
    setQuery(initialQuery)
    const target = initial.get('targetLanguage')
    if (target && SEARCHABLE_CODES.has(target)) setWantedLanguage(target)
    const mediaType = initial.get('type')
    if (mediaType === 'episode' || mediaType === 'movie') setType(mediaType)
    if (/^\d{4}$/.test(initial.get('year') || '')) setYear(initial.get('year')!)
    const requested = initial.get('searchLanguage')
    let preferred=''
    if(premiere){
      try{preferred=localStorage.getItem(LANGUAGE_STORAGE_KEY)||''}catch{}
      if(!SEARCHABLE_CODES.has(preferred))preferred=isCs?'cs':detectPreferredLanguage(navigator.languages||[navigator.language],SEARCHABLE_CODES)||'en'
    }
    const source = requested && SEARCHABLE_CODES.has(requested) ? requested : preferred||'en'
    setLanguage(source)
    if ((requested||premiere) && !target) setWantedLanguage(source === 'en' ? null : source)
    setTrustedOnly(initial.get('trusted') === '1')
    setIncludeAI(initial.get('includeAI') === '1')
    void handleSearch(initialQuery, source, 1, initial, premiere?'premiere':initial.get('follow')==='episode' && mediaType==='episode'?'next_episode':'link',premiere)
  }, [])

  const consumed = useRef<typeof transfer>(undefined)
  useEffect(()=>{
    if (!transfer || transfer === consumed.current || loading) return
    consumed.current = transfer
    setType('all')
    setYear('')
    setTrustedOnly(false)
    setIncludeAI(false)
    setQuery(transfer.query)
    setLanguage(transfer.language)
    setWantedLanguage(transfer.language==='en'?null:transfer.language)
    void handleSearch(transfer.query,transfer.language,1,undefined,'anime')
  },[transfer,loading])

  const toggleShow = async (showKey: string, show: Show) => {
    const newExpanded = new Set(expandedShows)
    if (newExpanded.has(showKey)) {
      newExpanded.delete(showKey)
    } else {
      newExpanded.add(showKey)
      // Load episodes when expanding a show
      if (show.feature_type !== 'Movie') {
        await loadShowEpisodes(show)
      }
    }
    setExpandedShows(newExpanded)
  }

  const toggleSeason = (seasonKey: string) => {
    const newExpanded = new Set(expandedSeasons)
    if (newExpanded.has(seasonKey)) {
      newExpanded.delete(seasonKey)
    } else {
      newExpanded.add(seasonKey)
    }
    setExpandedSeasons(newExpanded)
  }

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString(uiLocale)
  }

  // Accepts SubtitleBot codes and OpenSubtitles codes (pt-br, zh-cn, ...).
  const getLanguageLabel = (code: string) => {
    const entry = LANGUAGE_BY_CODE.get(fromOpenSubtitlesLanguageCode(code).code)
    if (!entry) return code.toUpperCase()
    return languageName(entry.code, uiLocale, entry.name)
  }

  // Helper function to get OpenSubtitles image URL from a group of subtitles
  const getOpenSubtitlesImageUrl = (subtitles: GroupedSubtitle[]): string | undefined => {
    for (const subtitle of subtitles) {
      if (subtitle.attributes.related_links && subtitle.attributes.related_links.length > 0) {
        const imgUrl = subtitle.attributes.related_links[0].img_url
        if (imgUrl) {
          return imgUrl
        }
      }
    }
    return undefined
  }

  return (
    <div className="sb-find-content">
      <form className="sb-search" onSubmit={event => { event.preventDefault(); if (!loading) void handleSearch() }}>
        <div className="sb-search-line">
          <label className="sb-query">
            <Search aria-hidden="true" size={22} />
            <input ref={titleField} type="search" enterKeyHint="search" aria-label={t.queryPlaceholder}
              disabled={loading} maxLength={160} placeholder={t.queryPlaceholder} value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          <div className="sb-chooser">
            <Languages size={19} aria-hidden="true" />
            <MobileLanguagePicker label={tr('Subtitle language')} locale={locale}
              value={language} onChange={handleLanguageChange} disabled={loading} />
          </div>
          <button type="button" className="sb-filters" aria-expanded={filters} aria-label={tr('Filters')}
            aria-controls="finder-filters" onClick={() => setFilters(!filters)}>
            <SlidersHorizontal size={18}/><span>{tr('Filters')}</span>{filterCount ? ' (' + filterCount + ')' : ''}
          </button>
          <button type="submit" className="sb-submit" disabled={loading}>
            {loading ? <Loader2 className="animate-spin" size={18} /> : null}{loading ? t.searching : t.search}
            {!loading && <ArrowRight size={18}/>}
          </button>
        </div>
      </form>
      <div className="sb-search-below">
        <div id="finder-filters" hidden={!filters}>
          <div className="sb-filter-grid">
            <select className="h-11 min-w-0 rounded-lg border bg-card px-3" aria-label={tr('Movie or TV show')} value={type}
              onChange={e => setType(e.target.value as 'movie' | 'episode' | 'all')}>
              <option value="all">{t.typeAll}</option>
              <option value="movie">{t.typeMovie}</option>
              <option value="episode">{t.typeSeries}</option>
            </select>
            <Input placeholder={t.yearPlaceholder} value={year} onChange={e => setYear(e.target.value)}
              className="h-11 bg-card text-base" inputMode="numeric" aria-label={t.yearPlaceholder} />
            <label><input type="checkbox" checked={includeAI} onChange={e => setIncludeAI(e.target.checked)} />{t.includeAI}</label>
            <label><input type="checkbox" checked={trustedOnly} onChange={e => setTrustedOnly(e.target.checked)} />{t.trustedOnly}</label>
          </div>
        </div>
        <SavedTitles result={lastSearch} settings={filters} />
      </div>
      {phone && lastSearch && <div ref={resultsStart} className="scroll-mt-20" />}
      {!loading && lastSearch && <>
        <TitleChoices choices={lastSearch.choices || []} suggestion={lastSearch.suggestion} selected={lastSearch.selected}
          correct={word=>{
            const params = new URLSearchParams(lastSearch.search)
            const season = params.get('season_number'), episode = params.get('episode_number')
            const corrected = word + (season ? ' S'+season+(episode?'E'+episode:'') : '') + (params.has('year') ? ' ('+params.get('year')+')' : '')
            searchStep(lastSearch.finder,'accepted')
            setQuery(corrected)
            void handleSearch(corrected, lastSearch.language, 1, undefined, 'suggestion')
          }}
          pick={item=>{
            setQuery(item.title)
            void handleSearch(item.title, lastSearch.language, 1, undefined, 'choice', item)
          }}/>
        {lastSearch.found === 0 && !lastSearch.suggestion && (lastSearch.incomplete
          ? <p role="status" className="my-4 text-sm">{tr('Could not check other releases right now.')}</p>
          : <MissingSubtitles identity={lastSearch.identity} key={lastSearch.search} locale={locale} language={lastSearch.language === 'en' && wantedLanguage ? wantedLanguage : lastSearch.language}
            finder={lastSearch.finder} search={lastSearch.search} showEnglish={showEnglishInstead} />)}
        {lastSearch.found===0 && !lastSearch.suggestion && <GenerationLink finder={lastSearch.finder} key={'video-'+(lastSearch.finder || lastSearch.search)}
          from="search" target={lastSearch.target || lastSearch.language}/>}
        {lastSearch.found===0 && !lastSearch.suggestion && <ResultRating key={'rating-'+(lastSearch.finder || lastSearch.search)}
          source="missing" attempt={lastSearch.finder} details={{step:'search',found:0}} target={lastSearch.target || lastSearch.language}/>}
      </>}

      {/* Results */}
      {shows.length > 0 && (
        <div className="sb-results space-y-4" onClickCapture={event=>{
          if(event.target instanceof Element){
            const link=event.target.closest('a[data-release]')
            if(link)setOpenedSource(link.getAttribute('data-release')||'unknown')
          }
        }}>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <h3 className="text-lg font-semibold">
              {lastSearch?.found===0 ? tr('Other results') : t.found(shows.length)}
            </h3>
            {!loading && lastSearch && lastSearch.found > 0 &&
              <GenerationLink finder={lastSearch.finder} key={'video-'+(lastSearch.finder || lastSearch.search)} from="results"
                series={shows.some(show=>show.feature_type==='Episode')}
                target={lastSearch.target || lastSearch.language}/>}
          </div>
          {lastSearch && lastSearch.found>0 && openedSource &&
            <ResultRating key={'rating-'+(lastSearch.finder || lastSearch.search)+openedSource}
              attempt={lastSearch.finder} details={{step:'external',release:openedSource,found:lastSearch.found}} source="search" target={lastSearch.target || lastSearch.language}/>}
          {lastSearch?.language === 'en' && wantedLanguage && (
            <p className="rounded-xl border bg-card px-4 py-3 text-sm font-medium">
              {tr('Choose an English release below to translate to %1.',getLanguageLabel(wantedLanguage))}
            </p>
          )}

          {hasMore && lastSearch && (
            <Button disabled={loading} variant="outline" onClick={() => handleSearch(lastSearch.query, lastSearch.language, currentPage + 1)}>
              {isCs ? 'Načíst další výsledky' : tr("Load more results")}
            </Button>
          )}
          <div className="space-y-4">
            {shows.map((show) => {
              // Use the same key format as in groupSubtitles
              const showKey = show.feature_type === 'Episode'
                ? `series-${show.imdb_id}-${show.title}`
                : `${show.imdb_id}-${show.title}-${show.year}`
              const isExpanded = expandedShows.has(showKey)

              return (
                <Card key={showKey} className="sb-found overflow-hidden rounded-xl shadow-none">
                  <Collapsible open={isExpanded} onOpenChange={() => toggleShow(showKey, show)}>
                    <CollapsibleTrigger asChild>
                      <button type="button" className="flex w-full items-center gap-4 p-4 text-start transition-colors hover:bg-muted/70 sm:px-5">
                        <TMDBImage tmdbId={show.tmdb_id}
                          type={show.feature_type === 'Movie' ? 'movie' : 'tv'}
                          className="w-12 shrink-0 rounded-lg sm:w-16"
                          openSubtitlesImageUrl={getOpenSubtitlesImageUrl((show.feature_type === 'Movie' ? show.movie_subtitles : show.subtitles) || [])} />
                        <span className="min-w-0 flex-1 space-y-1">
                          <strong className="block text-lg leading-tight tracking-tight [overflow-wrap:anywhere]">{show.title}</strong>
                          <span className="block text-sm text-muted-foreground">
                            {show.year || ''} · {show.feature_type === 'Movie' ? tr('Movie') : tr('TV series')} · {t.subtitleCount(show.feature_type === 'Movie' ? (show.movie_subtitles?.length || 0) : (show.total_subtitles || 0))}
                          </span>
                        </span>
                        <ChevronDown size={20} className={isExpanded ? 'rotate-180' : ''} />
                      </button>
                    </CollapsibleTrigger>

                    <CollapsibleContent>
                      <CardContent className="px-2 pt-0 sm:px-6">
                        {show.feature_type === 'Movie' && show.movie_subtitles ? (
                          // Movie subtitles
                          <div className="space-y-3">
                            {(show.movie_subtitles || []).map((subtitle) => (
                              <div key={subtitle.id} className="border-t py-4 px-2 sm:px-0">
                                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                                  <div className="min-w-0 flex-1 space-y-2 [overflow-wrap:anywhere]">
                                    <div className="flex flex-wrap gap-2">
                                      <Badge variant="secondary">
                                        {getLanguageLabel(subtitle.attributes.language)}
                                      </Badge>
                                      {subtitle.attributes.hd && (
                                        <Badge variant="outline" className="text-green-600">HD</Badge>
                                      )}
                                      {subtitle.attributes.hearing_impaired && (
                                        <Badge variant="outline" className="text-foreground">{t.hearingImpaired}</Badge>
                                      )}
                                      {subtitle.attributes.from_trusted && (
                                        <Badge variant="outline" className="text-muted-foreground">{t.trusted}</Badge>
                                      )}
                                      {subtitle.attributes.ai_translated && (
                                        <Badge variant="outline" className="text-orange-600 dark:text-orange-400">{t.aiTranslation}</Badge>
                                      )}
                                    </div>

                                    <p className="text-sm text-muted-foreground">
                                      {t.release}: {subtitle.attributes.release}
                                    </p>

                                    <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                                      <div className="flex items-center space-x-1">
                                        <Download className="h-4 w-4" />
                                        <span>{subtitle.attributes.download_count.toLocaleString()}</span>
                                      </div>
                                      {subtitle.attributes.votes > 0 && (
                                        <div className="flex items-center space-x-1">
                                          <Star className="h-4 w-4" />
                                          <span>{subtitle.attributes.ratings}/10</span>
                                        </div>
                                      )}
                                      <div className="flex items-center space-x-1">
                                        <Calendar className="h-4 w-4" />
                                        <span>{formatDate(subtitle.attributes.upload_date)}</span>
                                      </div>
                                      <div className="flex items-center space-x-1">
                                        <Users className="h-4 w-4" />
                                        <span>{subtitle.attributes.uploader.name}</span>
                                      </div>
                                    </div>

                                    {subtitle.attributes.comments && (
                                      <p className="text-sm text-muted-foreground italic">
                                        {subtitle.attributes.comments}
                                      </p>
                                    )}
                                  </div>

                                  <SourceActions finder={lastSearch?.finder} attributes={subtitle.attributes} releases={show.movie_subtitles} title={show.title + ' (' + show.year + ')'}
                                    locale={locale} target={wantedLanguage} />
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          // TV Series seasons and episodes
                          <div className="space-y-4">
                            {(episodePages.get(showKey)?.page || 0) < (episodePages.get(showKey)?.total || 0) && (
                              <Button disabled={episodeLoading} variant="outline" onClick={() => loadShowEpisodes(show, lastSearch?.language || language, (episodePages.get(showKey)?.page || 1) + 1)}>
                                {isCs ? 'Načíst další titulky / díly' : tr("Load more subtitles / episodes")}
                              </Button>
                            )}
                            {(() => {
                              const detailedShow = showEpisodes.get(showKey)
                              if (!detailedShow || !detailedShow.seasons?.length) {
                                return (
                                  <div className="p-4 text-center text-muted-foreground">
                                    {episodeLoading ? t.loadingEpisodes : (
                                      <Button variant="outline" onClick={() => loadShowEpisodes(show)}>{isCs ? 'Zkusit znovu' : tr("Retry")}</Button>
                                    )}
                                  </div>
                                )
                              }

                              return (detailedShow.seasons || []).map((season) => {
                              const seasonKey = `${showKey}-season-${season.season_number}`
                              const isSeasonExpanded = expandedSeasons.has(seasonKey)

                              return (
                                <div key={seasonKey} className="border rounded-lg">
                                  <Collapsible open={isSeasonExpanded} onOpenChange={() => toggleSeason(seasonKey)}>
                                    <CollapsibleTrigger asChild>
                                      <div className="flex items-center justify-between p-4 cursor-pointer hover:bg-gray-50 dark:hover:bg-card transition-colors">
                                        <div className="flex items-center space-x-2">
                                          <h4 className="font-semibold">{t.season(season.season_number)}</h4>
                                          <Badge variant="outline">
                                            {t.episodeCount(season.episodes?.length || 0)}
                                          </Badge>
                                        </div>
                                        {isSeasonExpanded ? (
                                          <ChevronDown className="h-4 w-4" />
                                        ) : (
                                          <ChevronRight className="h-4 w-4" />
                                        )}
                                      </div>
                                    </CollapsibleTrigger>

                                    <CollapsibleContent>
                                      <div className="px-1 pb-2 sm:px-4 sm:pb-4 space-y-3">
                                        {(season.episodes || []).map((episode) => (
                                          <div key={`${seasonKey}-episode-${episode.episode_number}`} className="border rounded-lg p-3 bg-gray-50 dark:bg-card dark:border-border">
                                            <div className="mb-3">
                                              <h5 className="font-medium">
                                                {t.episode(episode.episode_number)}
                                                <Badge variant="outline" className="ml-2">
                                                  {t.subtitleCount(episode.subtitles?.length || 0)}
                                                </Badge>
                                              </h5>
                                            </div>

                                            <div className="space-y-2">
                                              {(episode.subtitles || []).map((subtitle) => (
                                                <div key={subtitle.id} className="flex flex-col gap-2 p-2 md:flex-row md:items-center md:justify-between bg-white dark:bg-background rounded border dark:border-border">
                                                  <div className="min-w-0 flex-1">
                                                    <div className="flex flex-wrap gap-1 mb-1">
                                                      <Badge variant="secondary" className="text-xs">
                                                        {getLanguageLabel(subtitle.attributes.language)}
                                                      </Badge>
                                                      {subtitle.attributes.hd && (
                                                        <Badge variant="outline" className="text-xs text-green-600 dark:text-green-400">HD</Badge>
                                                      )}
                                                      {subtitle.attributes.hearing_impaired && (
                                                        <Badge variant="outline" className="text-xs text-foreground dark:text-blue-400">{tr("HI")}</Badge>
                                                      )}
                                                      {subtitle.attributes.from_trusted && (
                                                        <Badge variant="outline" className="text-xs text-muted-foreground">✓</Badge>
                                                      )}
                                                    </div>
                                                    <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                                                      {subtitle.attributes.release}
                                                    </p>
                                                    <div className="flex items-center space-x-3 text-xs text-muted-foreground mt-1">
                                                      <span>{t.downloads(subtitle.attributes.download_count)}</span>
                                                      {subtitle.attributes.votes > 0 && (
                                                        <span>⭐ {subtitle.attributes.ratings}/10</span>
                                                      )}
                                                    </div>
                                                  </div>
                                                  <SourceActions finder={lastSearch?.finder} attributes={subtitle.attributes} releases={episode.subtitles} locale={locale} target={wantedLanguage}
                                                    title={show.title + ' S' + String(season.season_number).padStart(2, '0') + 'E' + String(episode.episode_number).padStart(2, '0')} />
                                                </div>
                                              ))}
                                            </div>
                                          </div>
                                        ))}
                                        <GenerationLink from="season-results" series
                                          target={lastSearch?.target || lastSearch?.language || language}/>
                                      </div>
                                    </CollapsibleContent>
                                  </Collapsible>
                                </div>
                              )
                            })
                            })()}
                          </div>
                        )}
                      </CardContent>
                    </CollapsibleContent>
                  </Collapsible>
                </Card>
              )
            })}
          </div>
        </div>
      )}

      {children}
    </div>
  )
}
