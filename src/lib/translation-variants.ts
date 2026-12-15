// The subtitle language, writing convention and site locale are separate choices.
// Only the descriptions in this table may be passed to the translation prompt.
export const variants = [
  ['pt', 'pt-BR', 'Português do Brasil', 'Brazilian Portuguese with Brazilian vocabulary and spelling'],
  ['pt', 'pt-PT', 'Português de Portugal', 'European Portuguese as spoken and written in Portugal'],
  ['en', 'en-GB', 'English (UK)', 'British English with British vocabulary and spelling'],
  ['en', 'en-US', 'English (US)', 'American English with American vocabulary and spelling'],
  ['es', 'es-ES', 'Español de España', 'European Spanish as used in Spain'],
  ['es', 'es-419', 'Español latinoamericano', 'neutral Latin American Spanish, using ustedes instead of vosotros'],
  ['fr', 'fr-FR', 'Français de France', 'French as spoken and written in France'],
  ['fr', 'fr-CA', 'Français du Canada', 'Canadian French with natural Quebec vocabulary'],
  ['zh', 'zh-Hans', '简体中文', 'Chinese written exclusively in Simplified Chinese characters'],
  ['zh', 'zh-Hant', '繁體中文', 'Chinese written exclusively in Traditional Chinese characters'],
  ['sr', 'sr-Latn', 'Srpski (latinica)', 'Serbian written in the Latin alphabet, including Serbian diacritics'],
  ['sr', 'sr-Cyrl', 'Српски (ћирилица)', 'Serbian written in the Serbian Cyrillic alphabet'],
  ['ar', 'ar-001', 'العربية الفصحى', 'Modern Standard Arabic'],
  ['ar', 'ar-EG', 'العربية المصرية', 'colloquial Egyptian Arabic in Arabic script'],
  ['ar', 'apc', 'العربية الشامية', 'colloquial Levantine Arabic in Arabic script'],
  ['ar', 'afb', 'العربية الخليجية', 'colloquial Gulf Arabic in Arabic script'],
] as const

export function targetVariantFor(language: string, value: unknown): string {
  return variants.find(([base, code]) => base === language && code === value)?.[1] || ''
}

export function translatedName(name: string, language: string, variant?: string) {
  return name.replace(/\.[^.]+$/, '') + '_' + (targetVariantFor(language, variant) || language) + '.srt'
}
