import * as seriesContext from '../src/lib/series-context.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { SUPPORTED_LANGUAGES } from '../src/types/subtitle.ts'
import * as context from '../src/lib/translation-context.ts'
import { variants, targetVariantFor, translatedName } from '../src/lib/translation-variants.ts'
import { reviewTranslation } from '../src/lib/translation-review.ts'

assert.equal(new Set(variants.map(row => row[0])).size, 7)
assert.equal(new Set(variants.map(row => row[1])).size, 16)
for (const [language, code] of variants) {
  assert.ok(SUPPORTED_LANGUAGES.some(option => option.code === language))
  assert.equal(targetVariantFor(language, code), code)
  assert.equal(targetVariantFor('cs', code), '')
  assert.equal(translatedName('sample.en.vtt', language, code), 'sample.en_' + code + '.srt')
}
assert.equal(targetVariantFor('pt', 'en-US'), '')
assert.equal(targetVariantFor('en', 'arbitrary text'), '')
assert.equal(translatedName('sample.ass', 'cs'), 'sample_cs.srt')
const input = ['Hello!', 'A complete sentence here.', 'A second sentence here.', 'Another sentence.']
  .map((text, i) => ({ index: i + 1, startTime: '00:00:0' + i + ',000', endTime: '00:00:0' + (i + 1) + ',000', text }))
const output = input.map(cue => ({ ...cue, text: 'Translated text' }))
assert.deepEqual(reviewTranslation(input, output), { count: 0, indices: [] })
assert.deepEqual(reviewTranslation(input, input), { count: 3, indices: [2, 3, 4] })
assert.deepEqual(reviewTranslation(input, [input[0], input[1], output[2], output[3]]).indices, [])
assert.deepEqual(reviewTranslation(input, [{ ...output[0], endTime: '00:02:00,000' }, output[1], output[2]]).indices, [1, 4])

// Run the actual prompt builder with a local stand-in. Never load a provider or the API credentials.
const source = readFileSync(new URL('../src/lib/premium-translation-service.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
const prompts = []
const providers = {
  '@/types/subtitle': { SUPPORTED_LANGUAGES },
  '@/lib/series-context': seriesContext,
  '@/lib/translation-context': context,
  '@/lib/translation-variants': { variants },
  '@/lib/llm': {
    isLlmConfigured: () => true,
    LlmUnavailableError: class extends Error {},
    generate: async ({ prompt }) => {
      prompts.push(prompt)
      return { text: '1. Olá!\n2. Uma frase completa.\n3. Segunda frase.\n4. Outra frase.', finishReason: 'STOP' }
    },
  },
}
const mod = {}
new Function('exports', 'require', compiled.outputText)(mod, name => {
  assert.ok(Object.hasOwn(providers, name), 'Unexpected dependency ' + name)
  return providers[name]
})
const translator = new mod.PremiumTranslationService('standard')
const translated = await translator.translateSubtitles(input, 'pt-BR', 'en', 'sample.srt', () => {})
assert.match(prompts[0], /Brazilian Portuguese/)
assert.deepEqual(translated.map(({ index, startTime, endTime }) => [index, startTime, endTime]),
  input.map(({ index, startTime, endTime }) => [index, startTime, endTime]))
await translator.translateText('Good morning', 'en', 'sr-Latn')
assert.match(prompts[1], /Latin alphabet/)
for (const [, code, , description] of variants) {
  await translator.translateText('Good morning', 'en', code)
  assert.ok(prompts.at(-1).includes(description))
}
console.log('Translation variant and review tests passed')
