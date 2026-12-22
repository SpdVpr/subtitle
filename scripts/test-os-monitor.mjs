import assert from 'node:assert/strict'
import { createImportGate } from '../src/lib/opensubtitles-import-server.ts'
import { importReport, quotaStatus } from '../src/lib/traffic/import-report.ts'
import { parseEvents } from '../src/lib/traffic/core.ts'

const future = Date.now()+600000
const body = { reset_time_utc: new Date(future).toISOString(), remaining: 0 }
const srt = '1\n00:00:00,000 --> 00:00:02,000\nHello'
for (const [status, response, expected] of [[406,body,'daily'],[406,{reset_time_utc:body.reset_time_utc},'reset'],[429,body,'daily'],[429,{},'rate']]) {
  const request = async () => Response.json(response,{ status })
  const gate = createImportGate(request)
  const first = {}, cached = {}
  assert.deepEqual(await gate(2,'test',first), {error:'quota'})
  assert.equal(first.limit,expected)
  assert.deepEqual(await gate(3,'test',cached), {error:'quota'})
  assert.deepEqual(cached,{limit:expected,cooldown:true,...(['daily','reset'].includes(expected)?{reset:future}:{})})
}

const gate = createImportGate(async (_,init) => init.method === 'POST'
  ? Response.json({ ...body, link:'https://www.opensubtitles.com/download/demo', file_name:'file.srt' })
  : new Response(srt))
const a={}, b={}, c={}
const files=await Promise.all([gate(1,'test',a),gate(1,'test',b)])
assert.ok(files.every(f=>f.content===srt))
assert.deepEqual(a,{provider:200,granted:true,remaining:0,reset:future})
assert.deepEqual(b,{shared:true})
await gate(2,'test',c)
assert.deepEqual(c,{limit:'daily',cooldown:true,reset:future})

const rows=[]
function emit(type,visitor,id,more={}) {
  const os = String(id).padStart(16,'0')
  const [event] = parseEvents([{t:type,props:{os,part:1,...more}}])
  assert.equal(event.props.os,os)
  rows.push({...event,visitor,at:1})
}
function server(id,health,part=1,at=1){
  rows.push({at,health:{attempt:String(id).padStart(16,'0')+'.'+part,...health}})
}
for (const [visitor,id,from] of [['u',1,'subtitle-search'],['v',2,'subtitle-catalog'],
  ['w',3,'episode'],['x',4,'subtitle-search-missing'],['u',5,'subtitle-catalog-table'],
  ['z',6,'anime-search'],['x',7,'subtitle-search']]) emit('source_import',visitor,id,{from})
server(1,a,1,7)
server(2,b)
emit('import_ready','u',1)
emit('import_ready','v',2)
emit('translation_start','u',1)
emit('translation_done','u',1)
emit('translation_done','u',1)
emit('import_ready','w',3)
emit('os_episode_start','w',3)
emit('batch_file_done','w',3)
emit('batch_file_done','w',3,{part:2})
emit('import_quota','w',3,{part:2,limit:'daily'})
server(3,c,2)
emit('import_quota','x',4,{limit:'rate'})
server(4,{limit:'rate',provider:429},1,9)
emit('import_reused','u',5)
emit('import_ready','z',6)
emit('translation_done','z',6)
server(7,{limit:'local'})
emit('translation_start','v',99) // unrelated new translation
const summary=importReport(rows.reverse(),11)
assert.deepEqual(summary,{
  completedFiles:2,at:11,clicks:6,visitors:4,ready:3,started:2,done:2,blocked:2,blockedOnly:1,
  daily:1,rate:1,local:1,unknown:0,otherFailures:0,rejected:3,reused:1,files:4,
  providerCalls:2,grants:1,shared:1,cooldown:1,latest:{at:7,remaining:0,reset:future},
})
assert.equal(JSON.stringify(summary).includes('000000000'),false)
const scope=importReport([{at:0,visitor:'x',type:'translation_done',props:{os:'1234'}}],10)
assert.equal(scope.done,0)
assert.equal(scope.latest,null)
console.log('OpenSubtitles limits, retries, in-flight deduplication, file attribution and visitor counts passed')

emit('os_target_open','u',1,{from:'subtitle-search'})
emit('os_target_pick','u',1,{from:'subtitle-search',to:'cs'})
emit('os_target_open','y',10,{from:'subtitle-search'})
rows.push({type:'search',visitor:'u',props:{source:'opensubtitles',results:1}})
const r=importReport(rows, 20)
assert.deepEqual([r.prompted,r.picked,r.clicks,r.visitors,r.searchers,r.converted],[2,1,7,5,1,1])
const now=Date.now(), hour=3600000
const quota=[0,1,2,3,4,5].map(i=>({at:now-i*hour/4,health:{granted:true,remaining:20+i,reset:now+10*hour}}))
assert.equal(quotaStatus(quota,now).level,'risk')
quota[2].health.remaining=18
assert.equal(quotaStatus(quota,now).level,'normal')
quota[0].health.remaining=10
assert.equal(quotaStatus(quota,now).level,'low')
quota[0].health.remaining=0
assert.equal(quotaStatus(quota,now).level,'empty')
assert.equal(quotaStatus(quota,now+3*hour).level,'stale')
quota[0].health.reset=now-1
assert.equal(quotaStatus(quota,now).level,'stale')

// An ambiguous refusal must never prevent an unrelated user from importing.
for(const [response,expected] of [[{},'refused'],[{remaining:1300},'refused'],[{message:'Subtitle removed by copyright holder'},'removed']]){
 let calls=0
 const gated=createImportGate(async()=>{calls++;return Response.json(response,{status:406})})
 const first={},second={}
 assert.deepEqual(await gated(5,'test',first),{error:expected})
 assert.deepEqual(await gated(7,'test',second),{error:expected})
 assert.equal(calls,2)
 assert.equal(first.rejectedFile,expected)
 assert.equal(second.fileId,7)
 assert(!first.limit&&!second.cooldown)
 const os='123456789abcedff'
 const out=importReport([{at:1,visitor:'a',type:'source_import',props:{os,from:'subtitle-search',release:'1234567'}},
   {at:2,health:{...first,attempt:os+'.1',status:406}},{at:2,type:'import_failed',props:{os},visitor:'a'}],3)
 assert.equal(out.unavailableFiles.attempts,1)
 assert.equal(out.unavailableFiles.rows[0][expected],1)
 assert.equal(out.unavailableFiles.rows[0].release,'1234567')
 assert.equal(out.blocked,0)
 assert.equal(out.otherFailures,0)
}
console.log('Provider refusals isolated by release, no unrelated cooldown passed')
