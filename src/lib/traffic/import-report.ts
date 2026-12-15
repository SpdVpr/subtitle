import type { ImportLimit, ImportProbe } from '../opensubtitles-import-server'

export type ImportRow = {
  at: number
  visitor?: string
  type?: string
  props?: Record<string, unknown>
  health?: ImportProbe & { attempt: string | null }
}

const limits: ImportLimit[] = ['daily', 'rate', 'local', 'unknown']
const origins = new Set(['subtitle-search', 'subtitle-search-missing', 'subtitle-catalog', 'subtitle-catalog-table', 'episode'])

// A single click can request several episodes. Link a translation to the
// specific part, not just to the visitor who happened to open the translator.
// Beacons from the source and destination may arrive in the opposite order.
export function importReport(rows: ImportRow[], now: number) {
  const searchers = new Set(rows.filter(r => r.visitor && r.type === 'search' &&
    r.props?.source === 'opensubtitles' && Number(r.props.displayed ?? r.props.results) > 0).map(r => r.visitor!))
  const searchClicks = new Set<string>()
  const clicks = new Map<string,string>()
  const visitors = new Set<string>()
  const prompted = new Set<string>(), chosen = new Set<string>()
  const ready = new Set<string>(), started = new Set<string>(), done = new Set<string>()
  const blocked = new Set<string>(), failed = new Set<string>()
  const affected = { daily: new Set<string>(), rate: new Set<string>(), local: new Set<string>(), unknown: new Set<string>() }
  const rejected = new Set<string>(), reused = new Set<string>()
  const readyFiles = new Set<string>(), startedFiles = new Set<string>(), doneFiles = new Set<string>()
  let latest: { at: number; remaining: number; reset: number | null } | null = null
  let providerCalls = 0, grants = 0, shared = 0, cooldown = 0
  for (const row of rows) {
    const id = row.props?.os
    if (!row.visitor || typeof id !== 'string' ||
      !/^[a-f0-9]{16}$/.test(id) || !origins.has(String(row.props?.from))) continue
    if (row.type === 'os_target_open') prompted.add(id)
    if (row.type === 'os_target_pick') chosen.add(id)
    if (row.type !== 'os_target_open' && row.type !== 'source_import') continue
    if (clicks.has(id) && row.type !== 'os_target_open') continue
    if (String(row.props?.from).startsWith('subtitle-search')) searchClicks.add(id)
    clicks.set(id, row.visitor)
  }
  for (const visitor of clicks.values()) visitors.add(visitor)

  function reject(key: string, visitor: string, cause: unknown) {
    if (rejected.has(key)) return
    const limit = limits.find(item => cause === item) ?? 'unknown'
    rejected.add(key)
    blocked.add(visitor)
    affected[limit].add(visitor)
  }

  // Provider results are authoritative for throttles. Successful requests with
  // zero remaining are grants, not rejected downloads. Do not sum IP balances.
  for (const { health, at } of rows) {
    if (!health) continue
    if (health.provider) providerCalls++
    if (health.granted) grants++
    if (health.shared) shared++
    if (health.cooldown) cooldown++
    if ((health.granted || health.limit === 'daily') && typeof health.remaining === 'number' && (!latest || latest.at < at)) {
      latest = { at, remaining: health.remaining, reset: health.reset ?? null }
    }
    const key = health.attempt
    if (!key) continue
    const visitor = clicks.get(key.split('.')[0])
    if (!visitor) continue
    if (health.limit) reject(key, visitor, health.limit)
    else if (health.status && health.status >= 400) failed.add(visitor)
  }
  for (const { props, type } of rows) {
    if (!props || typeof props.os !== 'string') continue
    const visitor = clicks.get(props.os)
    if (!visitor) continue
    const key = props.os + '.' + (props.part || 1)
    if (type === 'import_quota') reject(key, visitor, props.limit)
    if (type === 'import_failed' && !rejected.has(key)) failed.add(visitor)
    if (type === 'import_reused') reused.add(key)
    if (type === 'import_ready' || type === 'import_reused') readyFiles.add(key)
    if (type === 'translation_start' || type === 'os_episode_start') startedFiles.add(key)
    if (type === 'translation_done' || type === 'batch_file_done') doneFiles.add(key)
  }
  const converted = new Set<string>()
  for (const key of readyFiles) {
    const visitor = clicks.get(key.split('.')[0])!
    ready.add(visitor)
    if (startedFiles.has(key) || doneFiles.has(key)) started.add(visitor)
    if (doneFiles.has(key)) {
      done.add(visitor)
      if (searchClicks.has(key.split('.')[0]) && searchers.has(visitor)) converted.add(visitor)
    }
  }
  return {
    ...(searchers.size ? { searchers: searchers.size, converted: converted.size } : {}),
    completedFiles: [...doneFiles].filter(key => readyFiles.has(key)).length,
    ...(prompted.size ? { prompted: prompted.size, picked: [...prompted].filter(id => chosen.has(id)).length } : {}),
    at: now, clicks: clicks.size, visitors: visitors.size, ready: ready.size, started: started.size, done: done.size,
    blocked: blocked.size, blockedOnly: [...blocked].filter(id => !ready.has(id)).length,
    daily: affected.daily.size, rate: affected.rate.size, local: affected.local.size, unknown: affected.unknown.size,
    otherFailures: failed.size, rejected: rejected.size, reused: reused.size, files: readyFiles.size,
    providerCalls, grants, shared, cooldown, latest,
  }
}

// OpenSubtitles can serve different IP budgets. Stop extrapolating at a
// balance increase, a long gap, a reset change or a stale measurement.
export function quotaStatus(rows: ImportRow[], now: number) {
  const hour = 3600000
  const samples = rows.flatMap(({ at, health: h }) =>
    at <= now && (h?.granted || h?.limit === 'daily') && typeof h.remaining === 'number'
      ? [{ at, remaining: h.remaining, reset: h.reset }] : []).sort((a,b) => b.at - a.at)
  const last = samples[0]
  if (!last || now - last.at > 2 * hour || (last.reset && last.reset <= now))
    return { level: 'stale' } as const
  if (last.remaining === 0) return { level: 'empty' } as const
  let first = last, n = 1
  for (const sample of samples.slice(1)) {
    if (!last.reset || !sample.reset || Math.abs(last.reset - sample.reset) > 60000 ||
      last.at - sample.at > 4 * hour || first.at - sample.at > hour || sample.remaining < first.remaining) break
    first = sample
    n++
  }
  const span = last.at - first.at
  const rate = n >= 5 && span >= hour / 2 ? (first.remaining - last.remaining) * hour / span : 0
  const risk = last.reset && rate > 0 && last.at + last.remaining * hour / rate < last.reset
  return { level: last.remaining <= 15 ? 'low' : risk ? 'risk' : 'normal', rate: rate || null } as const
}

export type ImportReport = ReturnType<typeof importReport> & { quota?: ReturnType<typeof quotaStatus> }
