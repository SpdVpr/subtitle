import * as seriesContext from '../src/lib/series-context.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as context from '../src/lib/translation-context.ts'
import { editorContext, pairOriginals } from '../src/lib/preview-context.ts'
import { changedFormatting, readingSpeed, shiftedNumbers } from '../src/lib/translation-review.ts'
import { SUPPORTED_LANGUAGES } from '../src/types/subtitle.ts'
import { variants } from '../src/lib/translation-variants.ts'

const { dialogueSample, readPlan, titleHint, restoreStructure } = context
assert.deepEqual(titleHint('Show.Name.2021.S03E104.en.srt'), {title:'Show Name', year:2021, season:3, episode:104})
assert.deepEqual(titleHint('Another Show 1x02.vtt'), {title:'Another Show', season:1, episode:2})
assert.equal(titleHint('subtitles.srt').title, 'Unknown')
assert.equal(titleHint('Two.Words.1080p.WEB-DL.srt').title, 'Two Words')
const cue = (i, text = 'cue-' + i) => ({ index: 100 + i, text, startTime:'00:00:02,000', endTime:'00:00:03,000' })
const source = Array.from({length: 61}, (_,i) => cue(i+1))
const long = dialogueSample(Array.from({ length: 3500 }, (_,i) => cue(i+1,'Dialogue number ' + (i+1))))
assert.ok(long.length <= 18000 && long.includes('1| Dialogue number 1') && long.includes('3500| Dialogue number 3500'))
const plan = readPlan('\x60\x60\x60json\n' + JSON.stringify({
  plot:'At a station', characters:['Eva', {name:'invalid'}],
  terms:[{source:'ticket',target:'jízdenka'}, {source:'NoEvidence', target:'x'}],
  scenes:[{start:2,end:12,note:'use formal address'}, {start:13,end:900,note:'beyond clip'}],
}) + '\n\x60\x60\x60','The ticket',15)
const revised = readPlan(JSON.stringify({ style: 'restrained period dialogue', characters: ['Eva, teacher'], scenes: [
  { start: 1, end: 15, note: 'at home' }, { start: 26, end: 50, note: 'public lecture' },
]}), '', 61)
const batch = context.batchPrompt(source, 25, 25, '1. You have 5 until 5.\n2. I know.', 'English', 'Arabic', revised, 'ar')
assert.match(batch, /restrained period dialogue/)
assert.match(batch, /public lecture/)
assert.doesNotMatch(batch, /at home|5\/5/)
assert.match(batch, /أرقام الأسطر: 1$/m)
assert.match(context.voiceDirection('fr-CA'), /tu\/vous/)
assert.match(context.voiceDirection('es-419'), /usted/)
assert.match(context.voiceDirection('ar-EG'), /لهجة/)
assert.equal(context.voiceDirection('unknown'), '')
const spaced = [cue(1), { ...cue(2), startTime:'00:00:15,000', endTime:'00:00:16,000' }]
assert.match(dialogueSample(spaced), /2\| \[pause\]/)
assert.match(context.sceneDirection(spaced, 0, 2), /before local cues 2/)
assert.match(context.sceneDirection(spaced, 1, 1), /before local cues 1/)
assert.doesNotMatch(context.batchPrompt(source, 0, 1, '1. hardly', 'German', 'English', null, 'en'), /English sense reminders/)
assert.deepEqual([...shiftedNumbers([{ originalText:'At work', text:'Il y a 12 ans' }, { originalText:'for 12 years',text:'au travail' }])], [1,0])
assert.equal(shiftedNumbers([{ originalText:'for 12 years', text:'منذ ١٢ عاما' }, { originalText:'ago', text:'قبل 12 عاما' }]).size, 0)
assert.equal(shiftedNumbers([{ originalText:'for 12 years', text:'depuis douze ans' }]).size, 0)
assert.equal(plan.terms.length,1)
assert.equal(plan.scenes.length,1)
assert.deepEqual(plan.characters,['Eva'])
assert.equal(readPlan('not-json','',10),null)
assert.equal(readPlan('{"characters":"bad"}','',10),null)
assert.equal(restoreStructure('<i>Hi</i>', 'Ahoj'),'<i>Ahoj</i>')
assert.equal(restoreStructure('- Hello\n- Bye','- Ahoj - Čau'),'- Ahoj\n- Čau')
assert.equal(restoreStructure('abc\ndef', 'krátký text'), 'krátký\ntext')
assert.equal(changedFormatting('♪ <i>Hi</i>','♪ Ahoj'),true)
assert.equal(readingSpeed(cue(1,'<i>1234</i>')),4)
const pairs = pairOriginals([{...cue(1),text:'Ahoj'}, {...cue(2),startTime:'00:00:04,000'}], [cue(1,'Hello')])
assert.equal(pairs[0].originalText,'Hello')
assert.equal(pairs[1].originalText,undefined)
const surrounding = editorContext(source.map(c => ({...c,originalText:'source-' + c.index})),30)
assert.ok(surrounding.includes('source-117') && surrounding.includes('cue-32') && !surrounding.includes('cue-31'))

function load(path, imports) {
  const input = readFileSync(new URL('../src/' + path + '.ts', import.meta.url), 'utf8')
  const js = ts.transpileModule(input, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  const exports = {}
  new Function('exports', 'require', js.outputText)(exports, name => {
    assert.ok(Object.hasOwn(imports, name), name)
    return imports[name]
  })
  return exports
}
const { nextProgress } = load('hooks/use-translation-progress', {react:{}})
const phase = nextProgress({stage:'initializing',progress:0,isActive:true}, 'researching',40,'\x60\x60\x60json\n{"title":"Test","style":"dry wit"}\n\x60\x60\x60')
const more = nextProgress(phase,'analyzing_content',50,'\x60\x60\x60json\n{"culturalElementsFound":["Term"]}\n\x60\x60\x60')
const rendering = nextProgress(more,'translating',55)
assert.equal(rendering.context.title,'Test')
assert.equal(rendering.context.style,'dry wit')
assert.deepEqual(rendering.terms,['Term'])
assert.equal(nextProgress(rendering,'initializing',0).context,undefined)
const { SubtitleProcessor: P } = load('lib/subtitle-processor', { './language-characteristics':{} })
const exported = P.generateSRT([cue(1)],'cs')
assert.deepEqual(P.parseSRT(exported).map(c=>c.index), [101,102])
assert.equal(P.generateSRT(P.parseSRT(exported),'cs'), exported)
assert.equal(P.preserveOriginalTiming(cue(2), 'a').endTime, '00:00:03,000')
assert.equal(P.fastPremiumTimingAdjustment(cue(1), 'a', 'cs', '00:00:03,100').endTime, '00:00:03,080')
const calls = []
let split = false, badPlan = false
const { PremiumTranslationService } = load('lib/premium-translation-service', {
  '@/lib/series-context': seriesContext,
  '@/lib/translation-context': context,
  '@/lib/translation-variants': {variants}, '@/types/subtitle':{SUPPORTED_LANGUAGES},
  '@/lib/llm': {
    LlmUnavailableError: class extends Error {},
    isLlmConfigured: () => true,
    generate: async ({model, prompt}) => {
      calls.push({model, prompt})
      if(model==='pro')return { text: badPlan ? 'invalid' : JSON.stringify({
        plot:'Meeting', characters:['Speaker'], terms:[{source:'cue-31',target:'localTerm'}],
        scenes:[{start:26,end:50,note:'second scene'}],
      }) }
      const lines = prompt.split('\n\n').at(-1).split('\n')
      if(split && lines.length===2)return {text:'1. Lost\n1. Duplicate'}
      if(lines[0].endsWith('cue-1'))await new Promise(r=>setTimeout(r,15))
      return {text:lines.map(l=>l.replace('cue-', 'translated-')).join('\n')}
    },
  },
})
for(const mode of ['standard','premium']) {
  calls.length=0
  const translator = new PremiumTranslationService(mode)
  const translated = await translator.translateSubtitles(source,'cs','en','subtitles.srt')
  assert.deepEqual(translated,source.map(c=>({...c,text:c.text.replace('cue-', 'translated-')})))
  const flash = calls.filter(c=>c.model==='flash')
  assert.equal(flash.length,3)
  assert.equal(calls.length,mode==='standard'?3:4)
  assert.match(flash[1].prompt,/Before \(do not output\)/)
  assert.match(flash[1].prompt,/After \(do not output\)/)
  if(mode==='premium') {
    assert.ok(calls[0].prompt.includes('61| cue-61'))
    assert.ok(!flash[0].prompt.includes('localTerm') && flash[1].prompt.includes('localTerm'))
    assert.ok(!flash[0].prompt.includes('second scene') && flash[1].prompt.includes('second scene'))
    badPlan=true
    await translator.translateSubtitles(source.slice(0,2),'cs','en')
    assert.ok(translator.contextFallback)
  }
}
split=true
const restored=await new PremiumTranslationService('standard').translateSubtitles(source.slice(0,2),'cs','en')
assert.deepEqual(restored.map(c=>c.text),['translated-1','translated-2'])
assert.ok(calls.at(-1).prompt.includes('Before (do not output): ["cue-1"]'))
console.log('Source-based context, split retries, editor alignment, progress, timestamps and formatting passed')
