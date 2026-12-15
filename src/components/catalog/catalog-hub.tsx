import { languageName } from '@/i18n/site'
import { serverSite } from '@/i18n/server'
import Link from 'next/link'
import { ArrowRight, Film, Tv, Languages } from 'lucide-react'
import { CatalogGrid } from './catalog-grid'
import { popularTitles } from '@/lib/catalog-popularity'
import { CatalogCard } from './catalog-card'
import { catalogLanguages, catalogSeeds, getCatalogByType, type CatalogMediaType } from '@/lib/subtitle-catalog'

export async function CatalogHub({ lang, locale = 'en', type, view }: { lang?: string; locale?: 'en' | 'cs'; type?: CatalogMediaType; view?: 'popular' | 'latest' }) {
  const { tr, localPath, uiLocale } = serverSite(lang ?? locale)

  const isCs = locale === 'cs'
  const prefix = uiLocale === 'en' ? '' : '/' + uiLocale
  let items = type ? getCatalogByType(type) : [...catalogSeeds]
  if (view === 'popular') items = await popularTitles()
  else if (view === 'latest') items = items.sort((a, b) => b.year - a.year || b.popularity - a.popularity).slice(0, 24)
  else items.sort((a, b) => b.popularity - a.popularity)
  const heading = view === 'latest' ? (isCs ? 'Nejnovější tituly v katalogu' : tr("Latest titles in the subtitle catalog")) : view === 'popular' ? tr('Most viewed titles') : type === 'movie' ? (isCs ? 'Filmové titulky' : tr("Movie subtitles")) : (isCs ? 'Seriálové titulky' : tr("TV series subtitles"))
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.subtitlebot.com').replace(/\/$/, '')
  const path = view ? `/subtitles/${view}` : `/subtitles/${type === 'movie' ? 'movies' : 'tv'}`
  const pageUrl = `${baseUrl}${prefix}${path}`
  const schema = { '@context': 'https://schema.org', '@type': 'ItemList', name: heading, url: pageUrl, numberOfItems: items.length, itemListElement: items.map((media, index) => ({ '@type': 'ListItem', position: index + 1, name: media.title, url: `${baseUrl}${prefix}/subtitles/${media.type}/${media.slug}` })) }
  return (
    <main className="sb-hub py-7 sm:py-11"><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }} /><div className="sb-width">
      <header className="max-w-3xl mb-6"><div className="inline-flex items-center gap-2 text-primary font-semibold mb-4">{type === 'tv' ? <Tv className="h-5 w-5" /> : <Film className="h-5 w-5" />}{isCs ? 'Katalog titulků' : tr("Verified subtitle catalog")}</div><h1 className="text-4xl sm:text-5xl font-bold tracking-tight mb-5">{heading}</h1><p className="text-lg text-muted-foreground leading-relaxed">{isCs ? 'Vyberte film nebo seriál. U každého titulu můžete zkontrolovat dostupné jazyky a vybrat soubor k překladu.' : tr("Open a title to compare a current sample of languages and release variants from OpenSubtitles. The catalog contains verified title pages and expands according to real demand.")}</p></header>
      <nav className="flex flex-wrap gap-3 mb-5"><Link prefetch={false} href={localPath(`${prefix}/subtitles/movies`)} aria-current={type === 'movie' ? 'page' : undefined} className="sb-hub-tab">{isCs ? 'Filmy' : tr("Movies")}</Link><Link prefetch={false} href={localPath(`${prefix}/subtitles/tv`)} aria-current={type === 'tv' ? 'page' : undefined} className="sb-hub-tab">{isCs ? 'Seriály' : tr("TV series")}</Link><Link prefetch={false} href={localPath(`${prefix}/subtitles/popular`)} aria-current={view === 'popular' ? 'page' : undefined} className="sb-hub-tab">{isCs ? 'Populární' : tr("Popular")}</Link><Link prefetch={false} href={localPath(`${prefix}/subtitles/latest`)} aria-current={view === 'latest' ? 'page' : undefined} className="sb-hub-tab">{isCs ? 'Nejnovější' : tr("Latest")}</Link></nav>
      <CatalogGrid titles={items.map(media => media.title + ' ' + media.year)}>
        {items.map(media => <CatalogCard lang={uiLocale} key={media.slug} media={media} locale={locale} />)}
      </CatalogGrid>
      <section className="mt-14 rounded-2xl border p-7"><Languages className="h-6 w-6 text-primary mb-4" /><h2 className="text-2xl font-bold mb-4">{isCs ? 'Procházet podle jazyka' : tr("Browse by subtitle language")}</h2><div className="flex flex-wrap gap-3">{catalogLanguages.map((language) => <Link prefetch={false} key={language.code} href={localPath(`${prefix}/subtitles/${language.slug}`)} className="inline-flex items-center gap-2 text-primary font-semibold hover:underline">{languageName(language.code, uiLocale, language.name)}<ArrowRight className="h-3.5 w-3.5" /></Link>)}</div></section>
      <section className="mt-8 rounded-2xl bg-primary/5 border border-primary/15 p-7"><h2 className="text-xl font-bold mb-2">{isCs ? 'Potřebujete jiný titul?' : tr("Need another title?")}</h2><p className="text-muted-foreground mb-4">{isCs ? 'Ve vyhledávači najdete i další tituly podle názvu, roku a jazyka.' : tr("The live finder searches the broader database by title, year, type, and language.")}</p><Link prefetch={false} href={localPath(`${prefix}/subtitles-search`)} className="font-semibold text-primary hover:underline">{isCs ? 'Otevřít vyhledávač titulků →' : tr("Open subtitle finder →")}</Link></section>
    </div></main>
  )
}
