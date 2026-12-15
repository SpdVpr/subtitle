import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { subtitleArchive } from '../src/lib/subtitle-archive.ts'

async function archive(files) {
  const zip = new JSZip()
  for (const [name, text] of Object.entries(files)) zip.file(name, text)
  return new File([await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })], 'episodes.zip')
}

const first = '1\n00:00:00,000 --> 00:00:03,000\nPříliš žluťoučký kůň'
const second = 'WEBVTT\n\n00:00:00.000 --> 00:00:03.000\nمرحبا'
const choices = await subtitleArchive(await archive({
  'nested/episode10.vtt': second,
  'nested/episode2.SRT': first,
  '__MACOSX/._movie.srt': first,
  'notes.txt': 'Not a subtitle file',
  'art.jpg': 'ignored',
}))
assert.deepEqual(choices.map(c => c.name), ['nested/episode2.SRT', 'nested/episode10.vtt'])
assert.equal((await choices[0].read()).name, 'episode2.SRT')
assert.equal(await (await choices[0].read()).text(), first)
assert.equal(await (await choices[1].read()).text(), second)
await assert.rejects(subtitleArchive(await archive({ 'cover.jpg': 'image' })), /empty/)
await assert.rejects(subtitleArchive(new File(['broken'], 'invalid.zip')))
const large = await subtitleArchive(await archive({ 'large.srt': 'a'.repeat(10 * 1024 * 1024 + 1) }))
await assert.rejects(large[0].read(), /size/)
console.log('Mobile subtitle archive checks passed')

import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { subtitleInput, isSubtitleZip } from '../src/lib/subtitle-input.ts'
import { pendingKey, previousKey, readDraft, storeDraft } from '../src/lib/credit-purchase.ts'
const parser = {}
new Function('exports', 'require', ts.transpileModule(readFileSync('src/lib/subtitle-processor.ts','utf8'), {
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
}).outputText)(parser, () => ({}))
const {SubtitleProcessor} = parser
for (const [name,text,ext] of [
  ['episode.srt.txt',first,'srt'],['copy.srt (1)',first,'srt'],['unnamed',second,'vtt'],
  ['test.txt','{1}{72}Film','sub'],['movie.sub','0:00:00.000,0:00:01.000\nFilm','sbv'],
  ['test.ass', '[Events]\nDialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,Film','ass']
]) {
  const file=await subtitleInput(new File([text],name))
  assert.ok(file.name.endsWith('.'+ext))
  assert.equal(SubtitleProcessor.parseSubtitleFile(await file.text(),file.name).length,1)
}
const damaged=SubtitleProcessor.parseVTT('WEBVTT\n\nbad --> bad\n00:01.050 --> 00:02.500 align:center\nمرحبا\n\n-->')
assert.deepEqual([damaged.length,damaged[0].startTime,damaged[0].endTime],[1,'00:00:01,050','00:00:02,500'])
for(const swap of [true,false]){
  const buf=Buffer.from('\ufeff'+first,'utf16le')
  const file=await subtitleInput(new File([swap?buf.swap16():buf],'unicode.txt'))
  assert.equal(await file.text(),first)
}
const legacy=new File([first.split('Pří')[0],Uint8Array.of(0xf8)],'legacy.srt')
await assert.rejects(subtitleInput(legacy),/encoding/)
assert.ok((await (await subtitleInput(legacy,'windows-1250')).text()).endsWith('ř'))
for (const [filename,code] of [['a.mov','media'],['a.rar','archive'],['a.sup','image'],['a.txt','invalid']])
  await assert.rejects(subtitleInput(new File(['test'],filename)),new RegExp(code))
const zipped=await archive({'movie.txt':first})
assert.equal(await isSubtitleZip(new File([zipped],'download')),true)
assert.equal((await subtitleArchive(zipped)).length,1)
const m=new Map()
const tab={getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}
const draft=(selection,owner)=>JSON.stringify({name:'file.srt',selection,content:first,owner})
assert.equal(readDraft(tab,'a').reason,'missing')
storeDraft(tab,draft('a'))
storeDraft(tab,draft('b','user'))
assert.equal(readDraft(tab,'b','someone').reason,'owner')
assert.equal(readDraft(tab,'a').draft.selection,'a')
assert.equal(readDraft(tab,'b','user').draft.selection,'b')
assert.equal(readDraft(tab,'c','user').reason,'replaced')
assert.equal(readDraft(tab,null,'user').draft.selection,'b')
m.delete(previousKey)
m.set(pendingKey,'{broken')
assert.equal(readDraft(tab,'b','user').reason,'unreadable')
assert.equal(readDraft({getItem(){throw Error()}},'a').reason,'storage')
console.log('Subtitle formats, malformed WebVTT, encodings and tab-local drafts passed')
