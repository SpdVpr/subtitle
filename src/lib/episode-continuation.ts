// Public names come from a catalog result. A local file is only a suggestion
// in the browser until its owner confirms the series name.
export function episodeInfo(title: string, local = false) {
  const part = local
    ? title.match(/^(.*?)[\s._-]+(?:s(\d{1,2})[\s._-]*e(\d{1,3})|(\d{1,2})x(\d{1,3}))(?!\d)/i)
    : title.trim().match(/^(.+?)\s+(?:S(\d{1,2})\s*E(\d{1,3})|(\d{1,2})x(\d{1,3}))$/i)
  if (!part) return null
  const name = (local ? part[1].replace(/[._]+/g, ' ') : part[1]).trim()
  const series = name.replace(/\s+\(\d{4}\)$/, '')
  const season = Number(part[2] ?? part[4])
  const episode = Number(part[3] ?? part[5])
  return { series, season, episode, local, year: name.match(/\((\d{4})\)$/)?.[1] }
}

export const episodeCode = (season: number, episode: number) =>
  'S' + String(season).padStart(2, '0') + 'E' + String(episode).padStart(2, '0')

export type EpisodeInfo = NonNullable<ReturnType<typeof episodeInfo>>
export type EpisodeChoice = { number: number; ticket: string; release: string; code: string }
export function episodeChoices(matches: Array<{ attributes: {
  language: string; release?: string; feature_details: { episode_number?: number; season_number?: number }
  files?: Array<{ ticket?: string }>
} }>, current: EpisodeInfo, sources: string[]) {
  const choices = new Map<number, EpisodeChoice>()
  for (const { attributes: a } of matches) {
    const n = a.feature_details.episode_number
    if (!n || !Number.isInteger(n) || n <= current.episode || n > 999 ||
        current.season !== a.feature_details.season_number || !sources.includes(a.language) || choices.has(n)) continue
    // Do not silently select one disc of a multi-part release.
    if (a.files?.length !== 1 || !a.files[0].ticket) continue
    choices.set(n, { number: n, ticket: a.files[0].ticket, release: a.release || '', code: episodeCode(current.season, n) })
  }
  return [...choices.values()].sort((a, b) => a.number - b.number)
}
