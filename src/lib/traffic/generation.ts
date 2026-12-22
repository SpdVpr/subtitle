import type { EventRow } from './core'

type Counts = Record<string,number>
const counts = ():Counts => ({})
const bump = (bag:Counts, name:string, by=1) => { bag[name]=(bag[name]??0)+by }
const byTime = (a:EventRow,b:EventRow)=>a.ts-b.ts || (a.sequence??0)-(b.sequence??0)
const timeout = 30*60_000
const videoPage = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?generate-subtitles\/?$/i
const sources = ['translator','search','results','catalog','catalog-results','season-results','anime','anime-results']
const blockers = ['signin','verify','balance','credits','quote','offline','translator_offline']

export function audioDebits(rows: {description?:unknown; type?:unknown; credits?:unknown; userId?:unknown}[]) {
  const accounts=new Set<string>()
  let credits=0
  for (const row of rows) {
    if (row.type!=='debit' || !String(row.description).startsWith('Audio transcription · ') ||
        typeof row.credits!=='number' || !(row.credits>0)) continue
    credits+=row.credits
    if (typeof row.userId==='string') accounts.add(row.userId)
  }
  return {credits,accounts:accounts.size,days:1}
}

// All fields are additive. No visitor IDs, selection IDs or raw errors
// survive the daily rollup. Within a day repeated attempts share one file.
export function generationReport(events:EventRow[],now=Date.now(),billing?:ReturnType<typeof audioDebits>) {
  const out={
    days:1, people:counts(), files:counts(), actions:counts(), last:counts(),
    placements:{} as Record<string,{seen:number;clicked:number}>,
    devices:{} as Record<string,{selected:number;started:number;finished:number;errors:number}>,
    videoSteps:counts(),
    problems:counts(),errorFormats:counts(),codecs:counts(),formats:counts(),
    targets:counts(),languages:counts(),lengths:counts(),ratings:counts(),
    billing:billing??{credits:0,accounts:0,days:0},
  }
  const visitors=new Map<string,Set<string>>()
  function person(key:string, visitor:string) {
    let ids=visitors.get(key)
    if (!ids) visitors.set(key,ids=new Set())
    ids.add(visitor)
  }
  const flows=new Map<string,EventRow[]>()
  const interactions=events.filter(e=>e.type.startsWith('generation_') ||
    e.type==='page_view' && videoPage.test(e.path??'')).sort(byTime)
  for(const row of interactions) {
    const {type,visitor,props:p}=row
    if(type==='page_view'){person('opened',visitor);continue}
    const action=type.slice('generation_'.length)
    bump(out.actions,action)
    person(action,visitor)
    if(action==='offer'||action==='click') {
      const from=String(p.from)
      if(sources.includes(from)){
        if(action==='offer') person('seen_'+from,visitor)
        else if(visitors.get('seen_'+from)?.has(visitor)) person('clicked_'+from,visitor)
      }
      continue
    }
    if(action==='start'||action==='preview') person('tried',visitor)
    if(action==='done' && p.speech===true) person('speech',visitor)
    if(action==='download' && p.complete===true) person('fullDownload',visitor)
    if(action==='step' && blockers.includes(String(p.step))) person(String(p.step),visitor)
    if(action==='error') {
      const step=String(p.step||'unknown')
      const reason=String(p.reason||'provider')
      if(/^[a-z_]{1,24}$/.test(step) && /^[a-z_]{1,24}$/.test(reason))
        bump(out.problems,step+'-'+reason)
      if(Number(p.part)>1) bump(out.actions,'laterPart')
      if(p.mode==='preview') bump(out.actions,'previewError')
    }
    // Older reports have no flow. Keep their aggregate reach, but never
    // connect unrelated files just because they share a daily visitor.
    if(typeof p.flow!=='string'||!/^[a-f0-9]{16}$/.test(p.flow)) continue
    const key=visitor+'/'+p.flow
    const rows=flows.get(key)??[]
    rows.push(row)
    flows.set(key,rows)
  }
  for(const from of sources) {
    const seen=visitors.get('seen_'+from)?.size??0
    if(seen) out.placements[from]={seen,clicked:visitors.get('clicked_'+from)?.size??0}
  }
  for(const rows of flows.values()){
    rows.sort((a,b)=>Number(a.props.order)-Number(b.props.order)||byTime(a,b))
    const selection=rows.findIndex(e=>e.type==='generation_select')
    if(selection<0) continue
    const first=rows[selection]
    const kind=['desktop','mobile','tablet'].includes(first.device??'')?String(first.device):'other'
    const device=out.devices[kind]??={selected:0,started:0,finished:0,errors:0}
    device.selected++
    const format=String(first.props.format??'other')
    bump(out.formats,format)
    const flags=new Set<string>(['selected'])
    let gate='', last='reading', lastAt=first.ts
    let needsTranslation=false
    let failed=false
    let stars=0
    let firstSeconds:number|undefined
    let completionSeconds:number|undefined
    let firstStart:number|undefined
    for(const row of rows.slice(selection+1)){
      const p=row.props
      const action=row.type.slice('generation_'.length)
      lastAt=Math.max(lastAt,row.ts)
      if(action==='ready') {
        if(!flags.has('ready')){
          const minutes=Number(p.minutes)
          bump(out.lengths,minutes<=10?'short':minutes<=60?'episode':minutes<=120?'film':'long')
          bump(out.codecs,String(p.codec??'other'))
        }
        flags.add('ready')
        last='ready'
      } else if(action==='step'){
        const step=String(p.step)
        if(step==='safe_reader')flags.add('safeReader')
        if(step==='first_part'&&firstSeconds===undefined&&firstStart!==undefined&&Number.isFinite(p.sec)){
          firstSeconds=Math.max(0,Number(p.sec))
        }
        if(step==='full_request' && flags.has('guestDone')) flags.add('guestRequested')
        if(step==='account_ready' && flags.has('register')) flags.add('afterRegister')
        if(step==='account_ready' && flags.has('guestDone')) flags.add('afterSample')
        if(blockers.includes(step)) gate=step
        if(['reconnecting','restored','mp3_fallback'].includes(step)||step==='handoff'||step==='account_ready'||step==='register'||step==='login'||step==='verify_click'||step==='language'||step==='quality' ||
          blockers.includes(step)) flags.add(step)
        if(step==='quote'||step==='credits') {
          if(flags.has('signin')||flags.has('verify')) flags.add('signedBack')
          if(step==='quote' && flags.has('credits')) flags.add('funded')
        }
        if(step==='encoding'||step==='transcribing'||step==='remove') last=step
        else if(blockers.includes(step) && !flags.has('started')) last=step
      } else if(action==='store') {
        flags.add('store')
        last='store'
      } else if(action==='preview'){
        flags.add('preview')
        if(p.guest) flags.add('guestPreview')
        last='preview'
      } else if(action==='sample_done'){
        if(flags.has('preview')) flags.add('previewDone')
        if(p.guest && p.speech) flags.add('guestDone')
        if(p.translated) flags.add('translatedPreview')
        last=p.speech?'afterPreview':'silentPreview'
      } else if(action==='start' && flags.has('ready')){
        firstStart??=row.ts
        if(flags.has('previewDone')) flags.add('previewToFull')
        if(flags.has('guestDone')) flags.add('guestToFull')
        if(flags.has('credits')) flags.add('afterCredits')
        if(flags.has('started')||p.retry) flags.add('retry')
        else {
          flags.add(p.free?'free':'paid')
          if(p.to) { bump(out.targets,String(p.to));flags.add(p.model==='premium'?'premium':'standard') }
          else flags.add('original')
        }
        flags.add('started')
        last='started'
      } else if(action==='done' && flags.has('started')){
        if(!p.speech){flags.add('silent');last='silent';continue}
        flags.add('speech')
        if(p.detected && p.detected!=='auto') bump(out.languages,String(p.detected))
        needsTranslation=!!p.to && p.to!==p.detected
        if(!needsTranslation) flags.add('finished')
        if(p.to && !needsTranslation) flags.add('matched')
        last=needsTranslation?'translationPending':'notDownloaded'
        if(!needsTranslation&&completionSeconds===undefined&&firstStart!==undefined)completionSeconds=Math.max(0,(row.ts-firstStart)/1000,Number(p.sec)||0)
        if(!flags.has('retry') && Number(p.sec)>0){
          bump(out.actions,'seconds',Number(p.sec))
          bump(out.actions,'timed')
        }
      } else if(action==='translate' && p.automatic && flags.has('speech')){
        flags.add('translating')
        last='translating'
      } else if(action==='translated' && flags.has('translating')){
        if(completionSeconds===undefined&&firstStart!==undefined)completionSeconds=Math.max(0,(row.ts-firstStart)/1000)
        flags.add('translated')
        flags.add('finished')
        last='notDownloaded'
      } else if(action==='download'){
        if(p.complete && flags.has('speech')){
          flags.add(p.translated?'translatedDownload':'originalDownload')
          if(flags.has('finished') && (!needsTranslation || p.translated)) {
            flags.add('downloaded')
            if(flags.has('afterSample')) flags.add('afterSampleDownload')
          }
        } else flags.add(p.sample?'sampleDownload':'partialDownload')
      } else if(action==='error'){
        flags.add('error')
        failed=true
        last='error'
      } else if(action==='stop'){
        if(p.mode!=='preview'&&['encoding','transcribing','translating'].includes(String(p.step)))flags.add('stop_'+String(p.step))
        flags.add('stopped')
        last='stopped'
      } else if(action==='rating' && !p.sample && Number.isInteger(p.stars) && Number(p.stars)>=1 && Number(p.stars)<=5){
        stars=Number(p.stars)
      }
    }
    if (stars) {bump(out.ratings,'n');bump(out.ratings,'sum',stars)}
    if (failed) {
      device.errors++
      bump(out.errorFormats,format)
      if(flags.has('finished')) flags.add('recovered')
    }
    // Each selection contributes once. Separate time denominators are needed
    // because some devices report a start without a first successful segment.
    const add=(name:string,value=1)=>bump(out.videoSteps,kind+'_'+name,value)
    if(firstSeconds!==undefined){add('firstN');add('firstTime',firstSeconds)}
    if(completionSeconds!==undefined){add('finishN');add('finishTime',Math.round(completionSeconds))}
    for(const name of ['downloaded','stop_encoding','stop_transcribing','stop_translating','safeReader'])if(flags.has(name))add(name)
    if(failed&&['mp4','mov','mkv'].includes(format))add('error_'+format)
    if (flags.has('started')) device.started++
    if (flags.has('finished')) device.finished++
    for(const key of flags) bump(out.files,key)
    // Require each sequence on one selection before deduplicating daily visitors.
    // Separate files from one visitor cannot complete one another's steps.
    const origin=flags.has('handoff')?'transfer_':'direct_'
    for(const key of ['selected','previewDone','afterRegister','account_ready','started','downloaded','afterSampleDownload']) {
      if(flags.has(key)) person(origin+key,first.visitor)
    }
    if (!flags.has('downloaded')) {
      if(now-lastAt<timeout) {bump(out.files,'recent');continue}
      if(last==='afterPreview' && gate==='credits') last='credits'
      bump(out.last,last)
    }
  }
  for(const [key,set] of visitors) out.people[key]=set.size
  return out
}

export type GenerationReport=ReturnType<typeof generationReport>
