// Only conservative title fragments can become aggregate labels. Reject
// contacts, URLs, paths, IDs and technical release names, even on forged input.
export function safePhrase(value: unknown): string {
  if (typeof value !== 'string' || value.length > 120) return ''
  const cleaned = value.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ')
  if (cleaned.length < 2 || cleaned.length > 80 || cleaned.split(' ').length > 12 ||
      !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} '’&:!?¡¿،,()–-]*$/u.test(cleaned) ||
      /[\p{N}]{5}|(?:\d\D{0,3}){7}|\b(?:password|phone|gmail|email|address|token|http|www|whatsapp|telegram|https)\b|\b[a-z0-9]{24}/iu.test(cleaned) ||
      /(?:\b(?:2160p|1080p|720p|480p|x26[45]|webrip|web[- ]?dl|bluray|mkv|srt)\b)/i.test(cleaned) ||
      (!/\p{L}/u.test(cleaned) && !/^(?:19|20)\d{2}$/.test(cleaned))) return ''
  return cleaned
}

export const finderId = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v)
export const stages = ['external','imported','signup','start','done','download','offer','accepted','switch','own_file','video'] as const
export const origins = ['premiere','typed','link','suggestion','choice','anime','shelf','english','next_episode','next_search'] as const
type Stage = typeof stages[number]
export type FinderRow = {
  id:string; at:number; language:string; origin:string; medium:string; kind:string
  phrase?:string; title?:string; chosen?:string; suggestion?:string; status:string;
  year?:boolean; episode?:boolean
} & Partial<Record<Stage,boolean>>

export function parseFinder(value: Record<string,unknown>) {
  if (!finderId(value.id) || typeof value.stage !== 'string') return
  const id = value.id
  if (value.stage !== 'search') {
    const stage = stages.find(s=>s===value.stage)
    if (!stage) return
    return { id, stage, flags:{[stage]:true}, labels:stage==='imported' || stage==='external'
      ? {chosen:safePhrase(value.title)} : {} }
  }
  const origin = origins.find(s=>s===value.origin)
  const { language,displayed,matched } = value
  if (!origin || typeof language !== 'string' || !/^[a-z]{2,3}(-[a-zA-Z]{2,4})?$/.test(language) ||
      typeof displayed !== 'number' || typeof matched !== 'number' || !Number.isInteger(displayed) ||
      !Number.isInteger(matched) || matched < 0 || matched > displayed || displayed > 20000) return
  const medium = value.anime === true ? 'anime' : value.medium === 'tv' || value.medium === 'movie' ? value.medium : 'other'
  const flags = { origin, language, medium, kind:value.anime===true?'anime':'os', status:!displayed?'empty':matched?'match':'loose',
    year:typeof value.year==='string' && /^\d{4}$/.test(value.year), episode:value.episode===true }
  return {id,stage:'search',flags,labels:{phrase:safePhrase(value.query),
    title:matched ? safePhrase(value.title) : '',suggestion:matched ? '' : safePhrase(value.suggestion)}}
}

const empty = () => ({ searches:0, noResults:0, loose:0, offered:0, external:0, imported:0, started:0, done:0, downloaded:0,
  signups:0, orders:0, cents:0, suggested:0, accepted:0, switches:0, ownFile:0, video:0, year:0, episode:0 })
type Totals = ReturnType<typeof empty>
export type FinderSale = { id:string; finder:string; at:number; cents:number }
export const MIN_SHOW = 3

// Keep counts per search. A repeated click or a reload does not create a
// second conversion. Revenue uses independent, verified receipts only.
export function finderReport(rows: FinderRow[], labels: Map<string,string>, sales: FinderSale[]) {
  const payments = new Map<string, FinderSale[]>(), used = new Set<string>()
  for (const sale of sales) {
    if (used.has(sale.id)) continue
    used.add(sale.id)
    const list=payments.get(sale.finder) || []
    list.push(sale)
    payments.set(sale.finder,list)
  }
  const terms=new Map<string,Totals>(),titles=new Map<string,Totals>(),languages=new Map<string,Totals>()
  const issues=new Map<string,Totals>(),origins=new Map<string,Totals>(),variants=new Map<string,Totals>()
  const total = empty()
  function group(map:Map<string,Totals>, label:string) {
    if (!map.has(label)) map.set(label,empty())
    return map.get(label)!
  }
  for(const row of rows) {
    const phrase = labels.get(row.phrase || '')
    const title = labels.get(row.chosen || '') || labels.get(row.title || '')
    const correction = labels.get(row.suggestion || '')
    const sale = (payments.get(row.id)||[]).filter(s=>s.at>=row.at && s.at-row.at<=86400000)
    const buckets = [total,group(languages,row.language),group(origins,row.origin)]
    if (phrase) {
      buckets.push(group(terms,phrase))
      if (row.status !== 'match') buckets.push(group(issues,phrase))
      const other = correction || title
      if (other && other!==phrase) buckets.push(group(variants,phrase+' → '+other))
    }
    if (title) buckets.push(group(titles,title))
    for (const b of buckets) {
      b.searches++
      if (row.status==='empty') b.noResults++
      if (row.status==='loose') b.loose++
      if (row.offer) b.offered++
      if (row.external) b.external++
      if (row.imported) b.imported++
      if (row.signup) b.signups++
      if (row.start) b.started++
      if (row.done) b.done++
      if (row.download) b.downloaded++
      if (row.accepted) b.accepted++
      if (row.suggestion) b.suggested++
      if (row.switch) b.switches++
      if (row.own_file) b.ownFile++
      if (row.video) b.video++
      if (row.year) b.year++
      if (row.episode) b.episode++
      b.orders += sale.length
      b.cents += sale.reduce((s,p)=>s+p.cents,0)
    }
  }
  const list = (map:Map<string,Totals>,min=MIN_SHOW) => [...map].filter(([,v])=>v.searches>=min)
    .map(([label,v])=>({label,...v})).sort((a,b)=>b.searches-a.searches || a.label.localeCompare(b.label))
  return {total, terms:list(terms), titles:list(titles), issues:list(issues), variants:list(variants),
    languages:list(languages,1),origins:list(origins,1)}
}
export type FinderReport = ReturnType<typeof finderReport>
