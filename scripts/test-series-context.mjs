import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import crypto from 'node:crypto'
import ts from 'typescript'
import * as context from '../src/lib/series-context.ts'
import * as translation from '../src/lib/translation-context.ts'
import { SUPPORTED_LANGUAGES } from '../src/types/subtitle.ts'
import { variants } from '../src/lib/translation-variants.ts'

const { seriesRef, orderEpisodes, previousNotes, updateSeries, learnEpisode, readContinuity, batchMemory, consistentTerms } = context
const first = 'Example.Show.S01E01.en.srt'
const second = 'Example Show 1x02.vtt'
assert.deepEqual(seriesRef(first), { identity: 'title:example show', episode: 1001 })
assert.deepEqual(seriesRef(second), { identity: 'title:example show', episode: 1002 })
assert.equal(seriesRef('Other (1999) S01E01', 76).identity, seriesRef('Another S01E02', '76').identity)
assert.notEqual(seriesRef('Other (1999) S01E01').identity, seriesRef('Other (2023) S01E01').identity)
for (const name of ['Movie.2021.srt', 'S01E01.srt', 'video.S01E01.srt', 'Some S01E01E02.srt', 'X.S01E00.srt']) {
  assert.equal(seriesRef(name), null, name)
}
const shuffled=['Example.Show.S02E02.mp4','Other.srt',second,'Other.S01E04.srt',first]
assert.deepEqual(orderEpisodes(shuffled, name => seriesRef(name)),[first,'Other.srt',second,'Other.S01E04.srt',shuffled[0]])
const draft = readContinuity(JSON.stringify({
  plot:'must not persist', scenes:[{note:'spoiler'}], terms:[{source:'The Lab',target:'Le labo'},{source:'fake',target:'wrong'}],
  continuity: { style:'dry humor', voices:[{source:'June',target:'June',voice:'informal with Max'}, {source:'Max',target:'Max',voice:'formal'}] }
}))
const episode = learnEpisode(1001, draft, [{text:'June works at The Lab'}, {text:'Max'}], [{text:'June travaille au labo Le Labo'}, {text:'Il arrive.'}])
assert.equal(episode.terms.length,1)
assert.equal(episode.voices.length,1)
assert.ok(!JSON.stringify(episode).match(/spoiler|plot|fake|works at|travaille/))
assert.equal(readContinuity('invalid'),undefined)
assert.equal(learnEpisode(1001,draft,[],[]),null)
const updated = updateSeries([episode],{...episode, style:'new'})
assert.equal(updated.length,1)
assert.equal(updated[0].style,'new')
const history=Array.from({length:50},(_,i)=>({...episode,episode:1001+i})).reduce(updateSeries,[])
assert.equal(history.length,32)
assert.equal(history[0].episode,1001)
assert.equal(history.at(-1).episode,1050)
assert.equal(previousNotes(history,1001,'June').notes,undefined)
const notes=previousNotes(history,1002,'June visits the Lab.').notes
assert.equal(notes.voices.length,1)
assert.equal(notes.terms.length,1)
assert.ok(!batchMemory(notes, 'Junebug went to the laboratory.').includes('informal'))
assert.ok(batchMemory(notes, '1. Visit THE<NEWLINE>LAB.').includes('Le labo'))
assert.deepEqual(consistentTerms(notes,[{source:'the lab',target:'Laboratoire'}]),[])
assert.equal(previousNotes(history,1002,'Elsewhere').notes.terms.length,0)

function load(name, deps) {
  const code=readFileSync(new URL('../src/lib/'+name+'.ts',import.meta.url),'utf8')
  const js=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}})
  const exports={}
  new Function('exports','require',js.outputText)(exports,k=>{assert.ok(Object.hasOwn(deps,k),k);return deps[k]})
  return exports
}
const docs=new Map()
let offline=false
const db={
  collection: name=>({doc:id=>({id,get:async()=>({data:()=>docs.get(id)})})}),
  runTransaction:async fn=>fn({get:r=>r.get(),set:(r,data)=>docs.set(r.id,data)}),
}
const {openSeries}=load('series-store',{
  'server-only':{},'node:crypto':crypto,'./series-context':context,
  '@/lib/firebase-admin':{getAdminDb:()=>{if(offline)throw Error('offline');return db}},
})
const read=(uid,name,target,enabled=true,editor=false)=>openSeries(uid,name,target,null,enabled,[{text:'At The Lab with June'}],editor)
assert.equal(await read('a',first,'fr',false),undefined)
assert.equal(await read('a','Movie.srt','fr'),undefined)
const a=await read('a',first,'fr')
assert.equal(a.previous,0)
assert.equal((await a.save(episode)).saved,true)
assert.equal((await read('a',second,'fr')).previous,1)
assert.equal((await read('b',second,'fr')).previous,0)
assert.equal((await read('a',second,'fr-CA')).previous,0)
assert.equal((await read('a','Other.Show.S01E02.srt','fr')).previous,0)
assert.equal((await read('a',first,'fr')).previous,0)
assert.equal((await read('a',first,'fr',true,true)).previous,1)
const req2=await read('a',second,'fr'), req3=await read('a','Example.Show.S01E03','fr')
await req3.save({...episode,episode:1003,style:'future'})
await req2.save({...episode,episode:1002,style:'present'})
assert.equal((await read('a','Example.Show.S01E04','fr')).previous,3)
assert.equal((await read('a',second,'fr')).notes.style,'dry humor')
offline=true
const fallback=await read('a',second,'fr')
assert.equal(fallback.episode,undefined)
assert.equal((await fallback.save(null)).unavailable,true)

const prompts=[]
const { PremiumTranslationService }=load('premium-translation-service',{
  '@/lib/series-context':context, '@/lib/translation-context':translation,
  '@/lib/translation-variants':{variants}, '@/types/subtitle':{SUPPORTED_LANGUAGES},
  '@/lib/llm':{isLlmConfigured:()=>true,LlmUnavailableError:class extends Error{},
    generate:async({model,prompt})=>{
      prompts.push({model,prompt})
      if(prompt.includes('translator’s brief')) return {text:JSON.stringify({
        plot:'Meeting',terms:[{source:'The Lab',target:'Le laboratoire'}],continuity:{style:'short replies',voices:[]}
      })}
      return {text:'1. Le labo'}
    }},
})
const cues=[{index:5,startTime:'00:00:00,000',endTime:'00:00:01,000',text:'The Lab'}]
for(const mode of ['standard','premium']){
  prompts.length=0
  const service=new PremiumTranslationService(mode)
  const output=await service.translateSubtitles(cues,'fr','en',second,undefined,req2)
  assert.equal(prompts[0].model,mode==='standard'?'flash':'pro')
  assert.ok(prompts.every(p=>p.prompt.includes('SERIES MEMORY')&&p.prompt.includes('Le labo')))
  assert.ok(!prompts[1].prompt.includes('Le laboratoire'))
  assert.equal(output[0].text,'Le labo')
  assert.equal(service.contribution.episode,1002)
  prompts.length=0
  await service.translateSubtitles(cues,'fr','en','Movie.srt')
  assert.ok(!prompts.some(p=>p.prompt.includes('SERIES MEMORY')))
  assert.equal(service.contribution,null)
}
console.log('Series context, source alignment, account isolation, chronological order, storage errors and both modes passed')
