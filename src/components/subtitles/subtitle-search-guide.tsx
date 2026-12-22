import { serverSite } from '@/i18n/server'
import Link from 'next/link'
import { ArrowRight, ChevronDown } from 'lucide-react'

export function SubtitleSearchGuide({ lang, locale = 'en' }: { lang?: string; locale?: 'en' | 'cs' }) {
  const { tr, localPath } = serverSite(lang ?? locale)

  const isCs = locale === 'cs'

  const faqs = isCs
    ? [
        ['Je vyhledávání titulků zdarma?', 'Ano. Vyhledávání nevyžaduje placené kredity. Dostupnost souboru a podmínky stažení určuje zdrojová databáze.'],
        ['Kde hledat anglické titulky?', 'Pro filmy a seriály nastavte ve vyhledávání jazyk English. Pro anime můžete samostatně prohledat databázi Jimaku.'],
        ['Proč titulky nesedí na video?', 'Nejčastější příčinou je jiná verze filmu, snímková frekvence nebo střih. Hledejte shodu názvu release; konstantní posun lze opravit v editoru titulků.'],
        ['Mohu nalezené titulky přeložit?', 'Ano. U výsledku zvolte překlad a zkontrolujte cílový jazyk. Pokud přímé načtení není dostupné, stáhněte si soubor u zdroje a vyberte ho v překladači.'],
      ]
    : [
        [tr("Is the subtitle finder free?"), tr("Yes. Searching does not use paid credits. File availability and download terms are controlled by the source database.")],
        [tr("How do I find English subtitles?"), tr("Choose English in the language filter for movies and TV shows. Anime titles can also be searched separately through Jimaku.")],
        [tr("Why are downloaded subtitles out of sync?"), tr("The usual cause is a different video cut, frame rate, or release. Match the release name when possible; a constant offset can be corrected in the subtitle editor.")],
        [tr("Can I translate a subtitle I find here?"), tr("Yes. Select Translate on a result and check your target language. If direct import is unavailable, download the file from the source and choose it in the translator.")],
      ]

  return (
    <div className="sb-finder-help">
      {/* FAQ structured data mirrors the visible FAQ below (answer engines + rich results) */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: faqs.map(([question, answer]) => ({
              '@type': 'Question',
              name: question,
              acceptedAnswer: { '@type': 'Answer', text: answer },
            })),
          }).replace(/</g, '\\u003c'),
        }}
      />
      <section>
        <h2>{tr('Already have a subtitle file?')}</h2>
        <p>{tr('Translate into 94 languages with the timing intact. Try 5 minutes free.')}</p>
        <Link className="sb-primary" prefetch={false} href={localPath('/translate')}>{tr('Open the subtitle translator')} <ArrowRight size={17}/></Link>
        <div>
          <Link prefetch={false} href={localPath('/tools/subtitle-sync')}>{tr('Fix a timing offset')} <ArrowRight size={16}/></Link>
          <Link prefetch={false} href={localPath('/subtitle-editor')}>{tr('Edit the text')} <ArrowRight size={16}/></Link>
        </div>
      </section>
      <section>
        <h2>{tr('Frequently asked questions')}</h2>
        {faqs.map(([question, answer]) => <details key={question}>
          <summary>{question}<ChevronDown size={18}/></summary>
          <p>{answer}</p>
        </details>)}
      </section>
    </div>
  )
}
