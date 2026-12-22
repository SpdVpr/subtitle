export const surfaces = ['search','missing','translation','transcription','video-translation','preview','error'] as const
export type Surface = typeof surfaces[number]
export const reasons = ['episode','match','download','language','timing','missing','accuracy','context','speed','ease','price','quality','other'] as const
export type Reason = typeof reasons[number]
export const names:Record<Surface,string> = {
  search:'Hledání', missing:'Bez shody', translation:'Překlad titulků', transcription:'Přepis',
  'video-translation':'Přepis a překlad', preview:'Ukázka', error:'Chyba při zpracování',
}
export function reasonText(reason:Reason,tr:(s:string)=>string) {
  const labels:Record<Reason,string>={
    episode:tr('Missing episode'), match:tr('Wrong version'), download:tr('Download failed'),
    language:tr('Wrong language'), timing:tr('Timing'), missing:tr('Missing dialogue'),
    accuracy:tr('Wording'), context:tr('Names and context'), speed:tr('Speed'),
    ease:tr('Ease of use'), price:tr('Pricing'), quality:tr('Subtitle quality'), other:tr('Other'),
  }
  return labels[reason]
}
export function choices(source:Surface,stars:number):Reason[]{
  const search=source==='search'||source==='missing'
  if (stars>=4) return search ? ['ease','speed','quality','other'] : ['quality','timing','context','speed','ease','other']
  if(search) return ['episode','match','language','download','other']
  if(source==='error') return ['download','speed','ease','price','other']
  return ['timing','missing','accuracy','context','language','speed','price','other']
}
export type Vote = {details?:RatingDetails; changedAt?:number; source:Surface;stars:number;reason:Reason|'';locale:string;device:string;target:string;model:string;at:number;commented:boolean}
export function parseVote(body:Record<string,unknown>) {
  const {stars,source,reason='',comment,job,result}=body
  if(typeof stars!=='number' || !Number.isInteger(stars) || stars<1 || stars>5 ||
    !surfaces.includes(source as Surface) || (reason!=='' && !choices(source as Surface,stars).includes(reason as Reason))) return null
  if(comment!==undefined && (typeof comment!=='string' || !comment.trim() || comment.length>600 ||
    /https?:\/\/|www\.|(.)\1{8,}/i.test(comment))) return null
  if(source==='translation' && !job) return null
  if(job!==undefined && (typeof job!=='string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(job) || job==='pending' ||
    !['translation','video-translation'].includes(source as string))) return null
  if(result!==undefined && (typeof result!=='string'|| !/^[a-f0-9-]{36}$/.test(result))) return null
  return {stars,source:source as Surface,reason:reason as Reason|'',comment:comment?.trim(),job,result}
}
export function summarizeVotes(votes:Vote[]) {
  const bySource=new Map<Surface,{count:number;sum:number;low:number}>()
  const metrics={count:votes.length,average:0,low:0,comments:0,distribution:[0,0,0,0,0],
    issues:{} as Partial<Record<Reason,number>>,strengths:{} as Partial<Record<Reason,number>>}
  let sum=0
  for(const row of votes){
    sum+=row.stars
    metrics.distribution[row.stars-1]++
    if(row.commented)metrics.comments++
    const group=bySource.get(row.source) || {count:0,sum:0,low:0}
    group.count++;group.sum+=row.stars
    if(row.stars<=3){metrics.low++;group.low++}
    bySource.set(row.source,group)
    const counter=row.stars<=3?metrics.issues:metrics.strengths
    if(row.reason)counter[row.reason]=(counter[row.reason] || 0)+1
  }
  if(votes.length) metrics.average=sum/votes.length
  return {...metrics,bySource:[...bySource].map(([source,g])=>({source,count:g.count,average:g.sum/g.count,low:g.low}))}
}

export const linkAnswers=['ok','removed','verification','version','other'] as const
// Only a provider's public release page. Never store query parameters,
// temporary file download URLs, credentials or off-site destinations.
export function releasePath(value:unknown){
  if(typeof value!=='string'||value.length>400)return
  const path=value.replace(/^https:\/\/(?:www\.)?opensubtitles\.com(?=\/)/i,'')
  if(!/^\/[a-z-]{2,8}\/subtitles\/[^/?#]{2,310}\/?$/i.test(path))return
  try{
    const slug=decodeURIComponent(path.split('/')[3])
    if(!/^[\p{L}\p{N}][\p{L}\p{N}._-]+$/u.test(slug)||/^(null|undefined|[0-9]+)$/i.test(slug))return
    return path
  }catch{return}
}
export type LinkReport={page?:string;ref:string;language:string;place:string;answer:typeof linkAnswers[number];at:number;device:string;locale:string}
export function parseLinkReport(raw:Record<string,unknown>|null) {
  if(!raw || typeof raw.ref!=='string' || (raw.ref!=='unknown'&&!/^[1-9]\d{0,11}$/.test(raw.ref)) ||
    typeof raw.language!=='string'|| !/^[a-z]{2,3}(-[a-zA-Z0-9]{2,4})?$/.test(raw.language) ||
    !['catalog','results','offer'].includes(String(raw.place)) || typeof raw.place!=='string' ||
    !linkAnswers.includes(raw.answer as LinkReport['answer']))return null
  const page=releasePath(raw.page)
  return {...(page?{page}:{}),ref:raw.ref,language:raw.language,place:raw.place,answer:raw.answer as LinkReport['answer']}
}
export type RatingDetails={
  step?:string; reason?:string; part?:number; parts?:number; mode?:string; format?:string; codec?:string
  release?:string; reference?:string; found?:number
}
// Deliberately omit titles, paths, filenames, account identifiers and raw errors.
export function ratingDetails(raw:unknown):RatingDetails{
  if(!raw||typeof raw!=='object')return {}
  const fields=raw as Record<string,unknown>,result:RatingDetails={}
  const permitted={
    step:['search','external','reading','encoding','transcribing','translating','download','done','preview'],
    mode:['free','paid','preview'],
    reason:['access','empty','decode','encode','track','format','codec','duration','audio','credits','account','offline','provider','preview',
      'limit','translation','unconfirmed','trial','restart','busy','storage','network','balance','translator_offline','expired','versions'],
    format:['mkv','mp4','webm','mov','avi','m4a','mp3','wav','ogg','flac','aac','other'],
    codec:['aac','ac3','eac3','mp3','opus','vorbis','flac','pcm','dts','other']
  }
  for(const key of Object.keys(permitted) as Array<keyof typeof permitted>){
    const val=fields[key]
    if(typeof val==='string'&&permitted[key].includes(val))result[key]=val
  }
  for(const key of ['part','parts','found'] as const){
    const n=fields[key]
    if(typeof n==='number'&&Number.isInteger(n)&&n>=0&&n<=(key==='found'?20000:288))result[key]=n
  }
  if(typeof fields.release==='string'&&/^[1-9]\d{0,11}$/.test(fields.release))result.release=fields.release
  return result
}
export function voteCategory(source:Surface){
  return source==='error'?'errors':source==='missing'||source==='search'?'search':source==='preview'?'preview':'completed'
}
