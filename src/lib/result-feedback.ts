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
export type Vote = {source:Surface;stars:number;reason:Reason|'';locale:string;device:string;target:string;model:string;at:number;commented:boolean}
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
