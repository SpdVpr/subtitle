import { jimaku } from '@/lib/jimaku-server'

export async function GET(request: Request) {
  const input = new URL(request.url).searchParams
  const params = new URLSearchParams()
  for (const key of ['query', 'anilist_id', 'tmdb_id', 'mal_id', 'imdb_id', 'anime', 'manga', 'page', 'limit']) {
    const value = input.get(key)?.trim()
    if (value) params.set(key, value)
  }
  if (!['query', 'anilist_id', 'tmdb_id', 'mal_id', 'imdb_id'].some(key => params.has(key)) ||
      (params.get('query')?.length || 0) > 160) return Response.json({ error: 'invalid' }, { status: 400 })
  return jimaku(request, 'search?' + params)
}
