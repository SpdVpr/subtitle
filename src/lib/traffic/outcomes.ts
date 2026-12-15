import type { Meter } from '../ai-usage'

export type Entry = { day: string; uid: string; at: number }
export type Job = Entry & { status: string; lines: number; kind?: string; duration?: number; charged?: number; inferred?: boolean }
export type Sale = Entry & { id: string; cents: number; credits: number }
export type Usage = {
  day: string; quality: 'standard' | 'premium' | 'editor'; kind: string; completed: boolean; meter: Meter
}
export type Rows = { accounts: Entry[]; jobs: Job[]; sales: Sale[]; usage: Usage[] }

// Older jobs did not persist paymentKind. Match each account's completion
// timestamp or a debit for the same subtitle count at the start of the job.
// Do not guess when the evidence conflicts or two candidates are equally close.
export function classifyJobs(jobs: Job[], free: Map<string, number>, debits: Array<{
  uid: string; at: number; lines: number; charged: number
}>) {
  const index = new Map<string, typeof debits>()
  for (const debit of debits) {
    const list = index.get(debit.uid) ?? []
    list.push(debit)
    index.set(debit.uid, list)
  }
  const inferred = new Map<Job, Job>()
  const used = new Set<typeof debits[number]>()
  const candidates = jobs.filter(j => j.status === 'completed' && j.uid)
  const freeJobs = new Map<string, Job>()
  for (const job of candidates) {
    const when = free.get(job.uid)
    if (when == null || Math.abs(job.at - when) >= 60000) continue
    const prev = freeJobs.get(job.uid)
    if (!prev || Math.abs(prev.at - when) > Math.abs(job.at - when)) freeJobs.set(job.uid, job)
  }
  const matches = candidates.flatMap(job => {
    const start = job.at - (job.duration || 0)
    const options = (index.get(job.uid) ?? []).filter(d => d.lines === job.lines && Math.abs(start - d.at) < 60000)
      .sort((a, b) => Math.abs(a.at - start) - Math.abs(b.at - start))
    const [debit, second] = options
    if (job.kind === 'free' || (!job.kind && freeJobs.get(job.uid) === job)) {
      if (!job.kind && !debit) inferred.set(job, { ...job, kind: 'free', inferred: true })
      return []
    }
    if (!debit || (second && Math.abs(second.at - start) === Math.abs(debit.at - start))) return []
    return [{ job, debit, diff: Math.abs(start - debit.at) }]
  })
  for (const { job, debit } of matches.sort((a, b) => a.diff - b.diff)) {
    if (used.has(debit)) continue
    used.add(debit)
    if (!job.kind) inferred.set(job, { ...job, kind: 'credits', charged: debit.charged, inferred: true })
  }
  return jobs.map(job => inferred.get(job) ?? job)
}

function costGroup() {
  return { operations: 0, calls: 0, input: 0, output: 0, reported: 0, estimated: 0, unknown: 0, reportedUsd: 0, estimatedUsd: 0 }
}
export function summarizeUsage(rows: Usage[]) {
  const groups = { total: costGroup(), standard: costGroup(), premium: costGroup(), editor: costGroup(),
    free: costGroup(), credits: costGroup(), failed: costGroup() }
  const models = new Set<string>()
  for (const { quality, kind, completed, meter } of rows) {
    if (!meter || !['standard', 'premium', 'editor'].includes(quality)) continue
    for (const name of meter.models) models.add(name)
    const targets = [groups.total, groups[quality]]
    if (kind === 'free' || kind === 'credits') targets.push(groups[kind])
    if (!completed) targets.push(groups.failed)
    for (const g of targets) {
      g.operations++
      for (const key of ['calls', 'input', 'output', 'reported', 'estimated', 'unknown', 'reportedUsd', 'estimatedUsd'] as const) {
        g[key] += meter[key]
      }
    }
  }
  return { ...groups, models: [...models].sort() }
}

export function outcomes(data: Rows, from: string, to: string) {
  const inRange = (row: { day: string }) => row.day >= from && row.day <= to
  const created = new Map(data.accounts.filter(inRange).map(row => [row.uid, row.at]))
  const jobs = data.jobs.filter(inRange)
  const done = jobs.filter(j => j.status === 'completed')
  const active = new Map<string, Set<string>>()
  const activated = new Set<string>()
  const firstFree = new Map<string, number>()
  for (const job of done) {
    if (!job.uid) continue
    const days = active.get(job.uid) ?? new Set<string>()
    days.add(job.day)
    active.set(job.uid, days)
    if (job.at >= (created.get(job.uid) ?? Infinity)) activated.add(job.uid)
    if (job.kind === 'free') firstFree.set(job.uid, Math.min(job.at, firstFree.get(job.uid) ?? Infinity))
  }
  const seen = new Set<string>()
  const buyers = new Map<string, number>()
  const converted = new Set<string>()
  const afterFree = new Set<string>()
  let cents = 0
  let credits = 0
  for (const sale of data.sales.filter(inRange)) {
    if (!sale.uid || !sale.id || seen.has(sale.id) || sale.cents <= 0) continue
    seen.add(sale.id)
    cents += sale.cents
    credits += sale.credits
    buyers.set(sale.uid, (buyers.get(sale.uid) ?? 0) + 1)
    if (sale.at >= (created.get(sale.uid) ?? Infinity)) converted.add(sale.uid)
    if (sale.at > (firstFree.get(sale.uid) ?? Infinity)) afterFree.add(sale.uid)
  }
  return {
    from, to, registrations: created.size, activated: activated.size, converted: converted.size,
    translations: done.length, failed: jobs.filter(j => j.status === 'failed').length,
    lines: done.reduce((n, j) => n + j.lines, 0), translators: active.size,
    returning: [...active.values()].filter(days => days.size >= 2).length,
    free: firstFree.size, afterFree: afterFree.size, unclassified: done.filter(j => !j.kind).length,
    inferred: done.filter(j => j.inferred).length,
    paidJobs: done.filter(j => j.kind === 'credits').length,
    usedCredits: done.reduce((n, j) => n + (j.kind === 'credits' ? j.charged ?? 0 : 0), 0),
    freeLines: done.reduce((n, j) => n + (j.kind === 'free' ? j.lines : 0), 0),
    purchases: seen.size, buyers: buyers.size, repeatBuyers: [...buyers.values()].filter(n => n >= 2).length,
    revenue: cents / 100, credits, ai: summarizeUsage(data.usage.filter(inRange)),
  }
}

export type Outcome = ReturnType<typeof outcomes>
export type Comparison = { retention: import('../retention').RetentionReport; current: Outcome; previous: Outcome; fortnight: Outcome; previousFortnight: Outcome }
