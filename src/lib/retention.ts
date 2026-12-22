export const reasons = ['episodes', 'later', 'once', 'quality', 'price', 'help', 'other'] as const
export type Reason = typeof reasons[number]
export const dayMs = 86400000
export const breakMs = 30 * 60000
export type Segment = 'movie' | 'series' | 'unknown'
export type FirstResult = {
  uid: string; first: number; device: string; country: string; locale: string; segment: Segment
  browserMissing?: boolean; second?: number; returned?: number; last?: number; offered?: number; answeredAt?: number; answer?: Reason
}
export type Rating = { stars: number; at: number; device: string; locale: string }
export type Purchase = { at: number; uid: string }

export function surveyGroup(uid: string) {
  let hash = 0
  for (const c of uid) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) | 0
  return (hash & 1) === 0
}

export function visitPatch(record: FirstResult, now: number) {
  const last = record.last ?? record.first
  if (record.returned || now - last < 5 * 60000 || now - record.first > 30 * dayMs) return null
  return now - last >= breakMs ? { returned: now, last: now } : { last: now }
}

type Completion = { uid: string; at: number; status: string; kind?: string }

// Include server-confirmed free results even when the browser never received
// the response. A prepared file and a completed follow-up are separate events.
export function cohortRows(free: Map<string, number>, observed: FirstResult[]) {
  const events = new Map(observed.map(row => [row.uid, row]))
  return Array.from(free, ([uid, first]): FirstResult => {
    const row = events.get(uid)
    return row && row.first === first ? row :
      { uid, first, browserMissing: true, device: 'unknown', country: '?', locale: 'unknown', segment: 'unknown' }
  })
}

export function retentionReport(rows: FirstResult[], sales: Purchase[], ratings: Rating[], until: number, jobs: Completion[] = [], checkouts?: Purchase[]) {
  const following = new Map<string, number[]>()
  for (const job of jobs) {
    if (job.at >= until || job.status !== 'completed' || job.kind !== 'credits') continue
    const list = following.get(job.uid) ?? []
    list.push(job.at)
    following.set(job.uid, list)
  }
  const purchases = new Map<string, number[]>()
  for (const s of sales) {
    if (s.at >= until) continue
    const list = purchases.get(s.uid) ?? []
    list.push(s.at)
    purchases.set(s.uid, list)
  }
  const eligible = rows.filter(r => r.first < until && r.first >= until - 60 * dayMs)
  const periods = [1, 2, 7, 30].map(days => {
    const metrics = () => ({ accounts: 0, measured: 0, returns: 0, seconds: 0, completed: 0, converted: 0, paidAfterSecond: 0 })
    const total = metrics()
    const groups: Record<string, ReturnType<typeof metrics>> = {}
    for (const r of eligible) {
      // Only include people with a full observation window.
      const end = r.first + days * dayMs
      if (end > until) continue
      const within = (value?: number) => value != null && value > r.first && value <= end
      const paid = (purchases.get(r.uid) || []).filter(within)
      const second = within(r.second)
      const completed = following.get(r.uid)?.some(within)
      const keys = ['device/' + r.device, 'country/' + r.country, 'language/' + r.locale, 'content/' + r.segment]
      for (const m of [total, ...keys.map(k => groups[k] ??= metrics())]) {
        m.accounts++
        if (!r.browserMissing) {
          m.measured++
          if (within(r.returned)) m.returns++
          if (second) m.seconds++
        }
        if (completed) m.completed++
        if (paid.length) m.converted++
        if (!r.browserMissing && second && paid.some(at => at > r.second!)) m.paidAfterSecond++
      }
    }
    return { days, total, groups }
  })
  // Compare identical accounts in both windows, with 48 hours fully observed.
  const end = until - 2*dayMs, start = end - 7*dayMs
  const week = eligible.filter(r=>r.first>=start && r.first<end)
  const attempts = new Map<string,number[]>()
  for (const checkout of checkouts || []) {
    if (checkout.at < start || checkout.at >= until) continue
    const arr=attempts.get(checkout.uid) || []
    arr.push(checkout.at)
    attempts.set(checkout.uid,arr)
  }
  const followup = {start,end,accounts:week.length,windows:[24,48].map(hours=>{
    const counted = (index:Map<string,number[]>)=>week.filter(row=>index.get(row.uid)?.some(at=>
      at>row.first && at<=row.first+hours*3600000)).length
    return {hours,checkout:checkouts ? counted(attempts) : null,paid:counted(purchases),completed:counted(following)}
  })}
  const surveys = eligible.filter(r => r.offered && r.offered < until)
  const distribution = (list: FirstResult[]) => reasons.map(key => list.filter(r => r.answer === key && (r.answeredAt ?? 0) < until).length)
  const recent = ratings.filter(r => r.at < until && r.at >= until - 60 * dayMs)
  const feedback = (list: FirstResult[], votes: Rating[]) => ({
    offered: list.length, answers: distribution(list), stars: [1, 2, 3, 4, 5].map(n => votes.filter(v => v.stars === n).length),
  })
  const breakdown: Record<string, ReturnType<typeof feedback>> = {}
  for (const key of ['device','locale'] as const) {
    for (const name of new Set([...surveys, ...recent].map(v => v[key]))) {
      breakdown[key + '/' + name] = feedback(surveys.filter(v => v[key] === name), recent.filter(v => v[key] === name))
    }
  }
  return { periods, followup, feedback: feedback(surveys, recent), breakdown, enrolled: eligible.length }
}
export type RetentionReport = ReturnType<typeof retentionReport>
