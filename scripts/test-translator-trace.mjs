import assert from 'node:assert/strict'
import { translatorTrace } from '../src/lib/traffic/translator.ts'
import { aggregateDay, parseEvents, presenceEvent } from '../src/lib/traffic/core.ts'
import { report } from './translator-report.mjs'

let t = 0, serial = 0
const records = []
function send(type,props) {
  const [event] = parseEvents([{t:type,props,p:'/cs/translate?selection=private'}])
  assert.equal(event.type,type)
  assert.equal(event.path,'/cs/translate')
  records.push({...event, visitor:'daily', device:'mobile', at:t, ts:t})
}
const start = () => translatorTrace(send, () => t, () => (++serial).toString(16).padStart(16,'0'))
const form = start()
const guest = { mode:'single', auth:'guest', step:'file', hasFile:false, target:'cs', model:'standard' }
const ready = {...guest, hasFile:true, step:'register'}
const count = name => records.filter(e=>e.type===name).length
form.sync(guest,true)
form.sync(guest,true)
t=3000
form.sync(ready,true,'upload')
form.sync(ready,true,'upload')
assert.equal(count('signup_view'),0)
t=4000
form.action('language_open',{side:'target'})
form.action('language_dismiss',{side:'target',empty:true})
form.action('language_dismiss',{side:'target'})
form.action('quality_change',{next:'premium'})
form.sync({...ready,model:'premium'},true)
t=5500
form.pause()
form.pause()
form.view()
assert.equal(count('signup_view'),0)
t+=100000
form.resume()
form.resume()
form.view()
form.view()
t+=500
form.action('signup_click')
form.exit('pagehide')
form.exit('navigation')
for(const name of ['translator_open','file_ready','signup_view','translator_pause','translator_resume','language_dismiss','quality_change','signup_click','translator_exit']) assert.equal(count(name),1,name)
const decision=records.find(e=>e.type==='signup_click').props
assert.equal(decision.ms,6000)
assert.equal(decision.ready_ms,3000)
assert.equal(decision.model,'premium')
send('signup_form_start',{method:'google'})
send('signup_start',{method:'google'})
send('signup',{method:'google'})
const restored=start()
const signed={...ready,model:'premium',auth:'verified',step:'ready'}
restored.sync(signed,true,'restored')
restored.view()
t+=1500
send('translation_start',{...restored.start(),from:'auto',to:'cs',kb:13})
send('translation_done',{...restored.outcome(),free:true,lines:45})
send('download',restored.outcome())
restored.sync({...signed,step:'download'},true)
restored.exit('navigation')
const left=start()
left.sync(ready,true,'catalog')
left.action('language_open',{side:'source'})
left.exit('navigation')
const hidden=start()
hidden.sync(ready,true,'catalog')
hidden.pause()
const batch=start()
batch.sync({...guest,mode:'batch',step:'register'},true)
batch.view()
batch.action('signin_click')
batch.exit('navigation')
const rows=report([...records,records[1]].reverse(),t+31*60000)
const m=rows.single.mobile
assert.equal(m.attempts,4)
assert.equal(m.standard_to_premium,1)
assert.equal(m.signup.viewed_then_clicked,1)
assert.equal(m.target.no_match_on_close,1)
assert.equal(m.source.exited_before_action,1)
assert.equal(m.exit_before_action.source_picker,1)
assert.equal(m.hidden_30m_without_return.register,1)
assert.equal(m.seconds_since_ready.registration.p50_sec,3)
assert.equal(m.seconds_since_ready.translation.p50_sec,1.5)
assert.equal(m.download_or_share,1)
assert.equal(m.starts.premium,1)
assert.equal(rows.after_registration_click_daily_30m.registered,1)
assert.equal(rows.batch.mobile.login_clicks,1)
assert.equal(rows.single.desktop.attempts,0)
const clean=parseEvents([{t:'language_pick',p:'/translate?file=title',props:{text:'dialogue',email:'person',file:'private.srt',side:'target',code:'cs',changed:true,flow:'filename',next:'private'}}])
assert.deepEqual(clean[0].props,{side:'target',code:'cs',changed:true})
const landing={type:'page_view',path:'/batch'}
assert.equal(presenceEvent([landing,{type:'translator_exit',path:'/translate'}]),landing)
const day=aggregateDay('2026-12-14',records,[])
assert.equal(day.uniq.signup_view,1)
assert.equal(day.counts.signup_view,2)
assert.equal(day.counts.translation_start,1)
assert.equal(day.counts.translation_done,1)
console.log('Exposure deduplication, visible time, exits, devices, choices, conversion and privacy checks passed')

const locale = parseEvents([{t:'locale_accept',props:{from:'en',to:'pt-br',email:'private',query:'movie'}}])
assert.deepEqual(locale[0].props,{from:'en',to:'pt-br'})
const added=report([
  {type:'locale_accept',visitor:'v',props:locale[0].props},
  {type:'search',visitor:'v',props:{source:'opensubtitles',results:0,displayed:1,matched:1,lang:'ar'}},
  {type:'search',visitor:'v',props:{source:'opensubtitles',results:0,displayed:0,matched:0,lang:'es'}},
  {type:'os_target_open',visitor:'v',props:{}},
  {type:'recovery_done',visitor:'v',props:{}},
],Date.now())
assert.equal(added.locale.locale_accept['pt-br'],1)
assert.equal(added.search_quality.ar.rescuedByEpisode,1)
assert.equal(added.search_quality.ar.empty,0)
assert.equal(added.search_quality.es.empty,1)
assert.equal(added.target_before_import.os_target_open,1)
assert.equal(added.recovery.recovery_done,1)
