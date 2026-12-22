// Read-only tests with local fixtures only. No Firebase, Stripe, audio or OpenSubtitles requests.
import assert from 'node:assert/strict'
import {encryptDraft,decryptDraft} from '../src/lib/draft-transfer.ts'
import {matchingSources,sourceIdentity,sourceLanguages} from '../src/lib/opensubtitles-source.ts'
import {parseFinder,finderReport} from '../src/lib/traffic/finder.ts'
import {generationReport} from '../src/lib/traffic/generation.ts'
import {aggregateDay,parseEvents} from '../src/lib/traffic/core.ts'
import {getTranslationCredits} from '../src/lib/credit-policy.ts'
import {CREDIT_PACKS} from '../src/lib/stripe-payment-links.ts'
import {creditsPerMinute} from '../src/lib/generation.ts'
const selection=crypto.randomUUID()
const draft={selection,name:'test.srt',content:'private captions',translationModel:'premium',targetLanguage:'cs',sourceLanguage:'en'}
const raw=JSON.stringify(draft)
const t=Date.now(),uid='test-owner'
const secret=await encryptDraft(raw,uid,selection,t)
assert(secret)
assert.notEqual(JSON.stringify(secret).includes(draft.name),true)
assert.equal(Buffer.from(secret.data).includes('private captions'),false)
assert.deepEqual((await decryptDraft(secret,uid,selection,t+60000)).draft,{...draft,owner:uid})
assert.equal((await decryptDraft(secret,'other-owner',selection,t)).reason,'owner')
assert.equal((await decryptDraft(secret,uid,crypto.randomUUID(),t)).reason,'missing')
assert.equal((await decryptDraft(secret,uid,selection,t+1800000)).reason,'expired')
assert.equal((await decryptDraft({...secret,expires:t+1600000},uid,selection,t)).draft,undefined)
assert.equal(await encryptDraft(raw,uid,crypto.randomUUID()),undefined)
assert.equal(await encryptDraft(JSON.stringify({...draft,owner:'someone'}),uid,selection),undefined)
assert.equal(await encryptDraft(raw,uid,'not-a-key'),undefined)
const movie={imdbId:'777',title:'English title',type:'movie',year:2026}
const params=sourceIdentity('query=Local+title&trusted_sources=only&ai_translated=exclude',movie)
const item=(id,y=2026,lang='en')=>({attributes:{language:lang,files:[{ticket:'ok'}],feature_details:{imdb_id:id,title:'English title',year:y,feature_type:'Movie'}}})
assert.deepEqual(matchingSources([item(777),item(12),item(777,2009),item(777,2026,'cs')],params,['cs']),[item(777)])
assert.equal(params.get('trusted_sources'),'only')
assert.equal(params.get('ai_translated'),'exclude')
assert.equal(sourceIdentity('query=Title&year=1998',movie).has('imdb_id'),false)
assert.equal(sourceIdentity('query=Title&imdb_id=67',movie).get('imdb_id'),'67')
assert.deepEqual(sourceLanguages(['en'],['en','fr','fr','ar']),['all','fr,ar'])
assert.deepEqual(sourceLanguages(['pt-pt','pt-br'],['pt-br','pt-pt','cs','en']),['en','all','cs'])
const show=sourceIdentity('query=Series+S02E03',{...movie,type:'episode'})
const episode=n=>({attributes:{language:'en',files:[{ticket:'t'}],feature_details:{parent_imdb_id:777,parent_title:'Origin',feature_type:'Episode',season_number:2,episode_number:n}}})
assert.deepEqual(matchingSources([episode(4),episode(3)],show,[]),[episode(3)])
assert.equal(matchingSources([item(777)],new URLSearchParams('query=Wrong+movie'),[]).length,0)
const input={stage:'search',origin:'next_episode',matched:1,displayed:1,id:selection,language:'en'}
assert.equal(parseFinder(input).flags.origin,'next_episode')
assert.equal(parseFinder({...input,origin:'next_search'}).flags.origin,'next_search')
const info=finderReport([{id:selection,at:t,status:'match',language:'en',origin:'next_episode',imported:true,done:true}],new Map(),[{id:'receipt',finder:selection,at:t+100,cents:500}])
assert.equal(info.origins[0].done,1)
assert.equal(info.origins[0].orders,1)
assert.equal(parseEvents([{t:'verify_restore_miss',props:{reason:'expired',uid,selection,name:draft.name}}])[0].props.uid,undefined)
assert.deepEqual(CREDIT_PACKS.map(x=>[x.credits,x.price]),[[500,5],[1200,10],[2500,20]])
assert.equal(creditsPerMinute,1.5)
assert.equal(getTranslationCredits(500,'standard'),12.5)
assert.equal(getTranslationCredits(500,'premium'),37.5)
console.log('Verified draft ownership, expiry, encryption, episode identity, alternative languages, conversions and unchanged prices')

import {retentionReport,dayMs} from '../src/lib/retention.ts'
import {passMedia,takeMedia} from '../src/lib/media-transfer.ts'
const start=12*dayMs, hour=3600000
const week=retentionReport([
 {uid:'first',first:start-4*dayMs},{uid:'second',first:start-3*dayMs},
 {uid:'not-ready',first:start-1.5*dayMs},{uid:'old',first:start-10*dayMs}
],[{uid:'first',at:start-4*dayMs+25*hour}],[],start,
 [{uid:'first',at:start-4*dayMs+26*hour,status:'completed',kind:'credits'}],
 [{uid:'first',at:start-4*dayMs+2*hour},{uid:'first',at:start-4*dayMs+3*hour},{uid:'second',at:start-3*dayMs-1}]).followup
assert.equal(week.accounts,2)
assert.deepEqual(week.windows,[{hours:24,checkout:1,paid:0,completed:0},{hours:48,checkout:1,paid:1,completed:1}])
const file=new File(['demo'],'test.mp4')
passMedia(file,t)
assert.equal(takeMedia(t+123),file)
assert.equal(takeMedia(t+456),undefined)
passMedia(file,t)
assert.equal(takeMedia(t+90001),undefined)
console.log('One-time media transfer, expired transfer and 24/48-hour comparison passed')

const videoFlow=(id,steps)=>steps.map(([action,fields],order)=>({
 ...parseEvents([{t:'generation_'+action,props:{flow:id.repeat(16),order,...fields}}])[0],
 ts:t+order,visitor:'daily',device:'mobile'
}))
const transfer=[['select'],['step',{step:'handoff'}],['ready'],['preview',{guest:true}],['sample_done',{guest:true,speech:true}]]
const finish=[['step',{step:'register'}],['step',{step:'account_ready'}],['start'],['done',{speech:true}],['download',{complete:true}]]
const split=generationReport([...videoFlow('a',transfer),...videoFlow('b',[['select'],['ready'],...finish])])
assert.equal(split.people.transfer_selected,1)
assert.equal(split.people.transfer_previewDone,1)
assert.equal(split.people.transfer_afterSampleDownload,undefined)
assert.equal(split.people.direct_downloaded,1)
assert.equal(split.people.direct_afterSampleDownload,undefined)
const series=generationReport([...videoFlow('a',[...transfer,...finish]),...videoFlow('b',[...transfer,...finish])].reverse())
assert.equal(series.people.transfer_afterSampleDownload,1)
assert.equal(series.people.transfer_afterRegister,1)
assert.equal(series.files.downloaded,2)
const restore=aggregateDay('2026-12-16',[{visitor:'test',device:'mobile',ts:t,type:'verify_restore_miss',props:{reason:'expired'}}],[])
assert.deepEqual(restore.restoreIssues,{'expired/mobile':1})
console.log('Transfer cohorts, separate selections, daily visitors and mobile recovery passed')
