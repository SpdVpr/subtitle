export type SearchEntry = {
  title: string; language: string; target?: string; type?: string; year?: string
  trusted?: boolean; includeAI?: boolean
}
export type Watch = {
  title: string; language: string; type: 'tv' | 'movie'; slug: string
  seen: number; total: number; checked: number
}
export type Library = { remember: boolean; recent: SearchEntry[]; saved: SearchEntry[]; watches: Watch[] }
export const watchLimit = 5
export const checkInterval = 6 * 60 * 60 * 1000
const code = (v: unknown) => typeof v === 'string' && /^[a-z]{2,3}(-[a-zA-Z]{2,8})?$/.test(v)
const valid = (item: SearchEntry) => typeof item?.title === 'string' && item.title.trim().length > 0 &&
  item.title.length <= 160 && code(item.language)
const validSearch = (item: SearchEntry) => valid(item) && (!item.target || code(item.target)) &&
  (!item.type || ['episode', 'movie'].includes(item.type)) && (!item.year || /^\d{4}$/.test(item.year))

export function readLibrary(raw: string | null): Library {
  const empty = { remember: false, recent: [], saved: [], watches: [] }
  try {
    const data = JSON.parse(raw || 'null')
    if (!data || ![data.recent, data.saved, data.watches].every(Array.isArray)) return empty
    const remember = data.remember === true
    return {
      remember,
      recent: remember ? data.recent.filter(validSearch).slice(0, 6) : [],
      saved: data.saved.filter(validSearch).slice(0, 12),
      watches: data.watches.filter((item: Watch) => valid(item) && ['tv', 'movie'].includes(item.type) &&
        typeof item.slug === 'string' && /^[a-z0-9-]{1,200}(?:\/season-[1-9]\d*(?:\/episode-[1-9]\d*)?)?$/i.test(item.slug) &&
        [item.seen, item.total, item.checked].every(v => Number.isSafeInteger(v) && v >= 0)).slice(0, watchLimit),
    }
  } catch { return empty }
}

export function searchUrl(item: SearchEntry) {
  const params = new URLSearchParams({ q: item.title, searchLanguage: item.language })
  if (item.target) params.set('targetLanguage', item.target)
  if (item.type) params.set('type', item.type)
  if (item.year) params.set('year', item.year)
  if (item.includeAI) params.set('includeAI', '1')
  if (item.trusted) params.set('trusted', '1')
  return '/subtitles-search?' + params
}

export function rememberSearch(data: Library, item: SearchEntry) {
  if (!data.remember || !validSearch(item)) return data
  return { ...data, recent: [item, ...data.recent.filter(old => searchUrl(old) !== searchUrl(item))].slice(0, 6) }
}

export function watchUrl(item: Pick<Watch, 'slug' | 'type' | 'language'>) {
  return '/subtitles/' + item.type + '/' + item.slug.split('/').map(encodeURIComponent).join('/') + '?targetLanguage=' + encodeURIComponent(item.language)
}

export function updateWatch(item: Watch, response: { fetched?: boolean; listed?: boolean; total?: number }, now: number): Watch {
  const total = response?.total
  if (!response?.fetched || !response.listed || typeof total !== 'number' || !Number.isSafeInteger(total) || total < 0) return item
  return { ...item, seen: Math.min(item.seen, total), total, checked: now }
}
