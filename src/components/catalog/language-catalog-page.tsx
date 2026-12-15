import { serverSite } from '@/i18n/server'
import { languageName } from '@/i18n/site'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CatalogCard } from './catalog-card'
import { catalogLanguages, fetchLanguageCatalogTitles } from '@/lib/subtitle-catalog'
import { toOpenSubtitlesLanguageCodes } from '@/lib/subtitle-catalog-languages'

const notes: Record<string, { en: string; cs: string }> = {
  french: { en: "For French subtitles, check accents and apostrophes in the preview before playing the video.", cs: "U francouzských titulků ověřte v náhledu přízvuky a apostrofy." },
  portuguese: { en: "This list includes Brazilian and European Portuguese. Check the regional label before choosing a file.", cs: "Najdete zde brazilskou i evropskou portugalštinu. Před výběrem souboru zkontrolujte regionální označení." },
  dutch: { en: "For Dutch subtitles, look for the language code nl and compare the video length with the release you choose.", cs: "Nizozemské titulky najdete pod kódem nl. Porovnejte délku videa s vybranou verzí." },
  german: { en: "A German file marked “forced” may cover only foreign dialogue. Choose a full subtitle track for all dialogue.", cs: "Německé titulky označené „forced“ mohou obsahovat jen cizojazyčné pasáže. Pro všechny dialogy zvolte úplné titulky." },
  swedish: { en: "If the Swedish letters å, ä or ö look wrong, check the file encoding before changing the timing.", cs: "Pokud se švédská písmena å, ä nebo ö zobrazují špatně, zkontrolujte před úpravou časování kódování souboru." },
  italian: { en: "Choose the Italian subtitle version that matches your cut. Different opening credits can shift the first line.", cs: "Vyberte italské titulky pro stejný střih filmu. Jiná délka úvodních titulků může posunout první repliku." },
  tamil: { en: "For Tamil, use a player with a font that supports Tamil script. Preview a few lines before watching.", cs: "Pro tamilské titulky vyberte přehrávač s písmem podporujícím tamilské znaky. Před sledováním ověřte několik řádků." },
  english: { en: 'English subtitles are widely used both for accessibility and for understanding dialogue, accents, and quiet speech.', cs: 'Anglické titulky se používají pro přístupnost i lepší porozumění dialogu, přízvukům a tiché řeči.' },
  spanish: { en: 'Spanish subtitle releases may distinguish European and Latin American wording. Check the language label and release notes at the source.', cs: 'Španělské titulky mohou rozlišovat evropskou a latinskoamerickou variantu. Ověřte jazykové označení a poznámky.' },
  indonesian: { en: 'Indonesian subtitle files are commonly labeled with the ISO code id. UTF-8 prevents broken characters across modern players.', cs: 'Indonéské titulky se běžně označují kódem id. UTF-8 omezuje problémy se znaky v moderních přehrávačích.' },
  tagalog: { en: 'Tagalog subtitle metadata commonly uses the code tl. Availability varies by title and release.', cs: 'Tagalog se v metadatech titulků běžně označuje kódem tl. Dostupnost závisí na titulu a release.' },
  hindi: { en: 'Hindi subtitles should use Unicode-compatible encoding such as UTF-8 so Devanagari text displays correctly.', cs: 'Hindi titulky by měly používat Unicode kódování, například UTF-8, aby se dévanágarí zobrazilo správně.' },
  arabic: { en: 'Arabic subtitles are written right-to-left and need UTF-8 (or legacy Windows-1256) encoding; players that do not support RTL text may display punctuation in the wrong place.', cs: 'Arabské titulky se píší zprava doleva a potřebují kódování UTF-8 (případně starší Windows-1256); přehrávače bez podpory RTL mohou špatně umístit interpunkci.' },
  czech: { en: 'Czech subtitle files require correct handling of diacritics. UTF-8 is the safest choice for current players.', cs: 'České titulky vyžadují správné zobrazení diakritiky. UTF-8 je nejbezpečnější volba pro současné přehrávače.' },
}

export async function LanguageCatalogPage({ lang, slug, locale = 'en' }: { lang?: string; slug: string; locale?: 'en' | 'cs' }) {
  const { tr, localPath, uiLocale } = serverSite(lang ?? locale)

  const language = catalogLanguages.find((item) => item.slug === slug)
  if (!language) notFound()
  const isCs = locale === 'cs'
  const prefix = uiLocale === 'en' ? '' : '/' + uiLocale
  const available = await fetchLanguageCatalogTitles(toOpenSubtitlesLanguageCodes(language.code))
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.subtitlebot.com').replace(/\/$/, '')
  const schema = { '@context': 'https://schema.org', '@type': 'ItemList', name: `${languageName(language.code, uiLocale, language.name)} subtitles`, url: `${baseUrl}${prefix}/subtitles/${slug}`, numberOfItems: available.length, itemListElement: available.map((result, index) => ({ '@type': 'ListItem', position: index + 1, name: result.media.title, url: `${baseUrl}${prefix}/subtitles/${result.media.type}/${result.media.slug}` })) }
  return <main className="py-12 sm:py-16"><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }} /><div className="container mx-auto px-4 max-w-6xl">
    <header className="max-w-3xl mb-10"><h1 className="text-4xl sm:text-5xl font-bold tracking-tight mb-5">{isCs ? 'Titulky v ' + language.csName : tr('Subtitles in %1', languageName(language.code, uiLocale, language.name))}</h1><p className="text-lg text-muted-foreground leading-relaxed mb-4">{tr(notes[slug][locale])}</p><p className="text-sm text-muted-foreground">{isCs ? 'Níže jsou pouze tituly, které mají na OpenSubtitles aktuálně titulky v daném jazyce. Konkrétní release ověřte na detailu a u zdroje.' : tr("Only titles that currently have subtitles in this language on OpenSubtitles are listed below. Verify the exact release on the detail page and at the source.")}</p></header>
    {available.length ? <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{available.map((result) => <CatalogCard lang={uiLocale} target={language.code} key={`${result.media.type}-${result.media.slug}`} media={result.media} locale={locale} count={result.total} language={languageName(language.code, uiLocale, language.name)} />)}</div> : <div className="rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-950/20 p-6"><h2 className="font-bold mb-2">{isCs ? 'Aktuální vzorek neobsahuje ověřený výsledek' : tr("No verified result is present in the current sample")}</h2><p className="text-sm text-muted-foreground mb-4">{isCs ? 'Zkuste hledat v celé databázi nebo přeložte vlastní soubor.' : tr("No exact match found. Check the title and year or use your own file.")}</p><Link className="font-semibold text-primary" href={localPath(`${prefix}/subtitles-search?targetLanguage=${language.code}`)}>{isCs ? 'Hledat titulky →' : tr("Search subtitles →")}</Link></div>}
    <section className="mt-14 rounded-2xl border p-7"><h2 className="text-2xl font-bold mb-3">{isCs ? 'Jazyk chybí u vašeho release?' : tr("Is this language missing for your release?")}</h2><p className="text-muted-foreground mb-5">{isCs ? 'Najděte správně synchronizovaný soubor a přeložte ho při zachování časových značek. První kompletní soubor je zdarma.' : tr("Find a correctly synchronized file and translate it while preserving timestamps. Your first complete file is free.")}</p><Link href={localPath(`${prefix}/translate?from=language-catalog&targetLanguage=${language.code}`)} className="font-semibold text-primary hover:underline">{isCs ? 'Přeložit první soubor zdarma →' : tr("Translate first file free →")}</Link></section>
  </div></main>
}
