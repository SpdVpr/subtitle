import Link from 'next/link'
import { ArrowRight, ChevronDown } from 'lucide-react'
import { serverSite } from '@/i18n/server'
import { languageName, languageTag } from '@/i18n/site'
import { getFilesForCredits, getTranslationCredits, TYPICAL_EPISODE_LINES, TYPICAL_MOVIE_LINES } from '@/lib/credit-policy'
import { creditText } from '@/lib/credit-text'
import { CREDIT_PACKS } from '@/lib/stripe-payment-links'
import { variants } from '@/lib/translation-variants'
import { SUPPORTED_LANGUAGES } from '@/types/subtitle'

type Faq = { question: string; answer: string; links?: [label: string, href: string][] }

/** Server-rendered help below the translator. Facts come from the same constants as the tool. */
export function TranslatorGuide({ lang }: { lang: string }) {
  const { tr, localPath, uiLocale } = serverSite(lang)
  const number = (value: number) => value.toLocaleString(uiLocale)
  const name = (code: string) => languageName(code, uiLocale, SUPPORTED_LANGUAGES.find(entry => entry.code === code)?.name)
  const byName = (codes: string[]) => codes.map(code => ({ code, name: name(code) }))
    .sort((a, b) => a.name.localeCompare(b.name, languageTag(uiLocale)))
  const languages = byName(SUPPORTED_LANGUAGES.map(entry => entry.code))
  const regional = new Intl.ListFormat(languageTag(uiLocale), { type: 'conjunction' })
    .format(byName([...new Set(variants.map(([base]) => base as string))]).map(entry => entry.name))
  const [pack] = CREDIT_PACKS

  const steps = [
    [tr('Add the file'), tr('SRT, VTT, ASS, SSA, SUB, SBV or TXT up to 10 MB. You can also add a ZIP and pick the right file inside.')],
    [tr('Choose the language'), tr('The source language is detected for you. For some languages you can also pick a regional version, such as Brazilian or European Portuguese.')],
    [tr('Translate and download'), tr('Choose Standard or Premium. Check the result on screen, edit any line and download an SRT.')],
  ]
  const prices = [
    [tr('Episode, %1 subtitles', number(TYPICAL_EPISODE_LINES)), TYPICAL_EPISODE_LINES],
    [tr('Film, %1 subtitles', number(TYPICAL_MOVIE_LINES)), TYPICAL_MOVIE_LINES],
  ] as const
  const faqs: Faq[] = [
    {
      question: tr('Is the subtitle translator free?'),
      answer: tr('You can translate the first 5 minutes of one file free, without a card. The rest of the file uses credits. We do not offer free translation of whole files.'),
    },
    {
      question: tr('Which file formats can I translate?'),
      answer: tr('SRT, VTT, ASS, SSA, SUB, SBV and TXT with timestamps. The translation is always an SRT, which VLC, Plex, Kodi and most TVs can open. Fonts and colours defined in an ASS file are not carried over.'),
      links: [[tr('Convert SRT to VTT'), '/tools/subtitle-format-converter']],
    },
    {
      question: tr('Will the subtitles stay in sync?'),
      answer: tr('Each line keeps its original start and end time. If the original file does not match your video, the translation will be off by the same amount, so correct the original first.'),
      links: [[tr('Fix a timing offset'), '/tools/subtitle-sync']],
    },
    {
      question: tr('How long does a translation take?'),
      answer: tr('Usually about a minute. Long films and Premium can take a few minutes.'),
    },
    {
      question: tr('What if I do not have a subtitle file yet?'),
      answer: tr('Search for the film or episode and translate the file you find. If you have the video, you can create subtitles from its audio.'),
      links: [[tr('Find subtitles'), '/subtitles-search'], [tr('Generate subtitles'), '/generate-subtitles']],
    },
    {
      question: tr('Can I translate a whole season at once?'),
      answer: tr('Yes. Open Multiple files, add the episodes and choose one language. Every file translated there uses credits.'),
      links: [[tr('Multiple files'), '/batch']],
    },
    {
      question: tr('What happens to my file?'),
      answer: tr('We process the file to make the translation. The finished translation stays in your account history so you can download it again.'),
      links: [[tr('Privacy Policy'), '/privacy']],
    },
  ]

  return <div className="sb-translator-guide">
    {/* The structured data repeats the visible questions below. */}
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
      '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: languageTag(uiLocale),
      mainEntity: faqs.map(({ question, answer }) => ({
        '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer },
      })),
    }).replace(/</g, '\\u003c') }} />

    <section>
      <h2>{tr('How to translate a subtitle file')}</h2>
      <ol>{steps.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}</ol>
    </section>

    <section>
      <h2>{tr('What is free and what you pay for')}</h2>
      <p>{tr('The first 5 minutes of one file are free in Standard or Premium. You need an account with a confirmed email, but no card. If the whole file is shorter, you get all of it.')}</p>
      <p>{tr('A full file uses credits. The price depends on the number of subtitles and you see it before you start.')}</p>
      <table>
        <thead><tr><th scope="col">{tr('Full file')}</th><th scope="col">Standard</th><th scope="col">Premium</th></tr></thead>
        <tbody>{prices.map(([label, lines]) => <tr key={lines}>
          <th scope="row">{label}</th>
          {(['standard', 'premium'] as const).map(model => <td key={model}>{creditText(getTranslationCredits(lines, model), uiLocale, tr)}</td>)}
        </tr>)}</tbody>
      </table>
      <p>{tr('%1 credits cost %2 USD, enough for about %3 films in Standard or %4 in Premium. Credits never expire and there is no subscription.',
        number(pack.credits), number(pack.price), number(getFilesForCredits(pack.credits, 'standard', TYPICAL_MOVIE_LINES)),
        number(getFilesForCredits(pack.credits, 'premium', TYPICAL_MOVIE_LINES)))}</p>
      <Link prefetch={false} href={localPath('/pricing')}>{tr('Pricing')} <ArrowRight size={16} /></Link>
    </section>

    <section>
      <h2>{tr('AI translation that follows the conversation')}</h2>
      <div>
        <p>{tr('One subtitle is often half a sentence. Translated on its own, it loses who is speaking and what they are reacting to. That is why the AI always works with the lines around it.')}</p>
        <p>{tr('Standard uses the nearby dialogue and suits ordinary conversation. Premium first reads samples from across the file, notes the setting, the characters and the recurring terms, and only then translates. It helps most with drama and series.')}</p>
        <p>{tr('AI can still get jokes, songs and wordplay wrong. Read through the important scenes before you share the subtitles.')}</p>
      </div>
    </section>

    <section>
      <h2>{tr('Translate subtitles into %1 languages', languages.length)}</h2>
      <p>{tr('Every language on the list can be the original or the translation. You can choose a regional version or script for these languages: %1.', regional)}</p>
      <ul>{languages.map(language => <li key={language.code}>{language.name}</li>)}</ul>
    </section>

    <section>
      <h2>{tr('Frequently asked questions')}</h2>
      <div>{faqs.map(({ question, answer, links }) => <details key={question}>
        <summary>{question}<ChevronDown size={18} /></summary>
        <p>{answer}</p>
        {links && <p>{links.map(([label, href]) => <Link prefetch={false} key={href} href={localPath(href)}>{label}</Link>)}</p>}
      </details>)}</div>
    </section>
  </div>
}
