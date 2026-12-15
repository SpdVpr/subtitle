'use client'

import { useState } from 'react'
import { Download, Captions } from 'lucide-react'
import { useSite } from '@/i18n/client'
import { languageName, type Locale } from '@/i18n/site'

// Authored examples, not live API calls. Both tracks share one timing table.
const lines: Record<Locale, string[]> = {
  en: ['They’re waiting for you.', 'Break a leg!', 'See you after the show.'],
  cs: ['Čekají na tebe.', 'Zlom vaz!', 'Uvidíme se po představení.'],
  es: ['Te están esperando.', '¡Mucho éxito!', 'Nos vemos después de la función.'],
  fr: ['On t’attend.', 'Bonne chance !', 'À tout à l’heure, après le spectacle.'],
  ar: ['إنهم بانتظارك.', 'بالتوفيق!', 'أراكِ بعد العرض.'],
  id: ['Mereka menunggumu.', 'Semoga sukses!', 'Sampai jumpa setelah pertunjukan.'],
  'pt-br': ['Estão te esperando.', 'Arrase!', 'Até depois do espetáculo.'],
}
const times = [
  ['00:01:12,000', '00:01:13,800'],
  ['00:01:14,200', '00:01:15,600'],
  ['00:01:16,000', '00:01:18,400'],
]

export function SceneExample() {
  const { tr, uiLocale } = useSite()
  const [index, setIndex] = useState(1)
  const [original, setOriginal] = useState(false)
  const target = uiLocale === 'en' ? 'es' : uiLocale
  const language = original ? 'en' : target
  const srt = times.map((time, n) => [n + 1, time.join(' --> '), lines[language][n]].join('\r\n')).join('\r\n\r\n') + '\r\n'
  return <figure className="sb-example">
    <div className="sb-still">
      <img src="/images/backstage.webp" width="1260" height="709" loading="lazy" decoding="async" alt=""/>
      <div role="group" aria-label={tr('Subtitle language')}>
        {(['en', target] as const).map(lang => <button key={lang} type="button" aria-pressed={lang === language}
          onClick={() => setOriginal(lang === 'en')}>{languageName(lang, uiLocale)}</button>)}
      </div>
      <p aria-live="polite"><bdi lang={language}>{lines[language][index]}</bdi></p>
    </div>
    <div className="sb-cue-list">
      {times.map(([start, end], i) => <button type="button" key={start} onClick={() => setIndex(i)} aria-pressed={index === i}>
        <span dir="ltr">{start.slice(3)} – {end.slice(3)}</span>
        <bdi lang="en">{lines.en[i]}</bdi>
        <bdi lang={target}>{lines[target][i]}</bdi>
      </button>)}
    </div>
    <figcaption>
      <span><Captions size={18}/>{tr('Same timestamps')}</span>
      <a href={'data:application/x-subrip;charset=utf-8,' + encodeURIComponent(srt)} download={'Backstage.' + language + '.srt'}>
        <Download size={15}/>{tr('Download sample SRT')} · {language.toUpperCase()}
      </a>
    </figcaption>
  </figure>
}
