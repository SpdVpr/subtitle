export type AnimeEntry = {
  id: number
  name: string
  flags: { anime: boolean; unverified: boolean; external: boolean; movie: boolean; adult: boolean }
  anilist_id?: number
  english_name?: string
  japanese_name?: string
  notes?: string
}

export type AnimeFile = { name: string; url: string; size: number }
const maxBytes = 2 * 1024 * 1024

// Downloads stay at Jimaku. Only a text file explicitly selected for translation
// is fetched in the browser, without cookies, a referrer or the server API key.
export function jimakuFile(file: AnimeFile, entry: number) {
  if (!file || typeof file.name !== 'string' || typeof file.url !== 'string' ||
      !Number.isSafeInteger(file.size) || file.size <= 0 || !Number.isSafeInteger(entry) || entry < 1) return false
  try {
    const url = new URL(file.url)
    const prefix = '/entry/' + entry + '/download/'
    if (url.origin !== 'https://jimaku.cc' || url.username || url.password ||
        !url.pathname.startsWith(prefix) || url.search || url.hash) return false
    const name = decodeURIComponent(url.pathname.slice(prefix.length))
    return name === file.name && !/[\\/\x00-\x1f]/.test(name) && name !== '..' && name !== '.'
  } catch { return false }
}

export function canImportAnime(file: AnimeFile) {
  return file.size > 0 && file.size <= maxBytes && /\.(?:srt|vtt|ass|ssa)$/i.test(file.name)
}

export async function readAnimeFile(file: AnimeFile, entry: number, signal: AbortSignal) {
  if (!jimakuFile(file, entry) || !canImportAnime(file)) throw Error('Unsupported file')
  const response = await fetch(file.url, {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store', signal,
  })
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > maxBytes) throw Error('File unavailable')
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let text = ''
  let bytes = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maxBytes) throw Error('File too large')
      text += decoder.decode(value, { stream: true })
    }
    text += decoder.decode()
  } finally { await reader.cancel().catch(() => undefined) }
  if (!text.trim() || /\0|<!doctype|<html\b/i.test(text)) throw Error('Invalid text')
  return text
}

const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/×/gu,'x').replace(/[^\p{L}\p{N}]+/gu, '')
export function rankAnime(entries: AnimeEntry[], query: string) {
  const match = normalize(query)
  const score = (entry: AnimeEntry) => Math.min(...[entry.name, entry.english_name, entry.japanese_name]
    .filter(Boolean).map(name => {
      const title = normalize(name!)
      return title === match ? 0 : title.startsWith(match) ? 1 : title.includes(match) ? 2 : 3
    }))
  return entries.filter(entry => entry.flags?.anime && entry.name && Number.isSafeInteger(entry.id))
    .sort((a,b) => score(a) - score(b))
}
