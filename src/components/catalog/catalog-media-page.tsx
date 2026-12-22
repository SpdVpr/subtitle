import { serverSite } from '@/i18n/server'
import Link from 'next/link'
import { ArrowRight, CheckCircle2, Sparkles } from 'lucide-react'
import { languageName, type Locale } from '@/i18n/site'
import { Button } from '@/components/ui/button'
import type { CatalogResult, CatalogSubtitle } from '@/lib/subtitle-catalog'
import { SeriesNavigation } from './series-navigation'
import { catalogPath, catalogTitle, catalogSearchTitle, pickBestSubtitle, relatedCatalogSeeds } from '@/lib/subtitle-catalog'
import { fromOpenSubtitlesLanguageCode } from '@/lib/subtitle-catalog-languages'
import { releaseLabel } from '@/lib/subtitle-release-label'
import { SUPPORTED_LANGUAGES } from '@/types/subtitle'
import { Poster } from './poster'
import { CatalogCard } from './catalog-card'
import { CatalogLanguageFinder } from './catalog-language-finder'
import { CatalogImport } from '@/components/subtitles/source-actions'

const languageNames = new Map(SUPPORTED_LANGUAGES.map((language) => [language.code, language.name]))

function languageLabel(osCode: string, locale: Locale) {
  const { code, variant } = fromOpenSubtitlesLanguageCode(osCode)
  const name = languageName(code, locale, languageNames.get(code) || osCode.toUpperCase())
  return variant ? `${name} (${variant})` : name
}

// Do not send raw release strings or filenames to client components.
function importItem({ fileIds, language, sourceUrl, publicId, season, episode }: CatalogSubtitle) {
  return { fileIds, language, sourceUrl, publicId, season, episode }
}

export function CatalogMediaPage({ lang, result, locale = 'en' }: { lang?: string; result: CatalogResult; locale?: 'en' | 'cs' }) {
  const { tr, localPath, uiLocale } = serverSite(lang ?? locale)

  const isCs = locale === 'cs'
  const { media, subtitles } = result
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.subtitlebot.com').replace(/\/$/, '')
  const name = catalogTitle(media)
  const searchTitle = catalogSearchTitle(media)
  const searchUrl = localPath('/subtitles-search?' + new URLSearchParams({
    q: searchTitle,
    ...(media.type === 'movie' ? { type: 'movie', year: String(media.year) } : { type: 'episode' }),
  }))
  const url = baseUrl + localPath(catalogPath(media))
  const sorted = [...subtitles].sort((a, b) => Number(!!b.sourceUrl) - Number(!!a.sourceUrl) ||
    Number(b.trusted) - Number(a.trusted) || b.downloadCount - a.downloadCount).slice(0, 30)
  const bestEnglish = media.type === 'movie' || media.episode ? pickBestSubtitle(subtitles.filter((subtitle) => subtitle.language === 'en' && subtitle.fileIds.length)) : null

  const catalogType = media.type === 'movie' ? 'Movie' : media.episode ? 'TVEpisode' : media.season ? 'TVSeason' : 'TVSeries'
  const seriesUrl = baseUrl + localPath('/subtitles/tv/' + (media.seriesSlug || media.slug))
  const seasonUrl = seriesUrl + '/season-' + media.season
  const hubLabel = tr(media.type === 'movie' ? 'Movie subtitles' : 'TV series subtitles')
  const crumbs = [
    { name: tr('Home'), url: baseUrl + localPath('/') },
    { name: hubLabel, url: baseUrl + localPath(media.type === 'movie' ? '/subtitles/movies' : '/subtitles/tv') },
    ...(media.seriesSlug ? [{ name: media.title, url: seriesUrl }] : []),
    ...(media.episode ? [{ name: tr('Season %1', media.season), url: seasonUrl }] : []),
    { name: name, url },
  ]
  const schema = { '@context': 'https://schema.org', '@graph': [
    {
      '@type': catalogType, '@id': url + '#media', name: media.episodeTitle || name,
      ...(!media.season ? { dateCreated: String(media.year), description: tr(media.description) } : {}),
      ...(!media.season || media.episodeImdbId ? {
        sameAs: 'https://www.imdb.com/title/tt' + String(media.episodeImdbId || media.imdbId).padStart(7, '0') + '/',
      } : {}),
      ...(media.season ? { partOfSeries: { '@type': 'TVSeries', '@id': seriesUrl + '#media', name: media.title } } : {}),
      ...(media.episode ? { episodeNumber: media.episode, partOfSeason: { '@type': 'TVSeason', '@id': seasonUrl + '#media', seasonNumber: media.season } }
        : media.season ? { seasonNumber: media.season } : {}),
    },
    { '@type': 'WebPage', '@id': url + '#webpage', url, name: name + ' · ' + tr('Subtitles'), about: { '@id': url + '#media' }, inLanguage: uiLocale },
    { '@type': 'BreadcrumbList', itemListElement: crumbs.map((crumb, index) => ({ '@type': 'ListItem', position: index + 1, name: crumb.name, item: crumb.url })) },
  ] }

  const tips = isCs
    ? ['Vyberte soubor ze stejného zdroje jako vaše video (Blu-ray, Web, DVD).', 'Zkontrolujte verzi filmu: prodloužené a režisérské verze mají jiné časování.', 'Když titulky postupně ujíždějí, porovnejte FPS.', 'Před použitím soubor vždy krátce zkontrolujte v přehrávači.']
    : [tr("Pick a file from the same source as your video (Blu-ray, Web, DVD)."), tr("Check the cut: extended and director’s editions have different timing."), tr("If timing drifts gradually, compare the FPS."), tr("Preview the file in your player before relying on it.")]

  return (
    <div className="sb-detail">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }} />
      <div className="sb-width">
        <nav className="sb-crumbs">
          {crumbs.map((crumb, i) => <span key={crumb.url}>
            {i > 0 && <span className="mx-2 opacity-50" aria-hidden="true">/</span>}
            {i === crumbs.length - 1 ? <bdi>{crumb.name}</bdi>
              : <Link prefetch={false} href={crumb.url.slice(baseUrl.length)} className="hover:text-primary hover:underline">{crumb.name}</Link>}
          </span>)}
        </nav>

        <div className="sb-detail-lead">
          <Poster title={media.title} imdbId={media.imdbId} eager/>
          <header>
            <div className="sb-info">
              <span>{media.type === 'movie' ? tr('Movie') : tr('TV series')}</span>
              {result.fetched && result.total > 0 && <span>{tr('Subtitles: %1', result.total.toLocaleString(uiLocale))}</span>}
            </div>
            <h1><bdi>{name}</bdi> <span className="sr-only">{tr('subtitles')}</span></h1>
            <p>{tr(media.description)}</p>
          </header>
        <CatalogLanguageFinder
          media={{ type: media.type, slug: media.slug, title: media.title, imdbId: media.imdbId, searchTitle, year: media.year }}
          locale={locale}
          englishSource={bestEnglish && importItem(bestEnglish)}
          sampledLanguages={result.sampledLanguages}
        />

        </div>

        <SeriesNavigation media={media} locale={uiLocale} />

        {result.fetched && subtitles.length ? (
          <section className="mt-12" aria-labelledby="release-list">
            <div className="mb-5">
              <h2 id="release-list" className="text-2xl font-bold">{isCs ? 'Soubory titulků na OpenSubtitles' : tr("Subtitle files on OpenSubtitles")}</h2>
              {sorted.every(item => item.sourceUrl) && <p className="text-sm text-muted-foreground mt-2">{isCs ? 'Seřazeno podle důvěryhodnosti a oblíbenosti. Každý soubor můžete otevřít u zdroje, nebo ho rovnou přeložit do jiného jazyka.' : tr("Sorted by trust and popularity. Open any file at the source, or translate it straight into another language.")}</p>}
            </div>
            <div className="sb-release-list">
              <table className="w-full text-sm">
                <thead className="bg-muted"><tr><th className="p-3 text-left">{isCs ? 'Jazyk' : tr("Language")}</th><th className="p-3 text-left">{isCs ? 'Zdroj' : tr("Source")}</th><th className="p-3 text-right">FPS</th><th className="p-3 text-center">{isCs ? 'Vlastnosti' : tr("Signals")}</th><th className="p-3 text-right">{isCs ? 'Akce' : tr("Actions")}</th></tr></thead>
                <tbody>
                  {sorted.map((subtitle) => (
                    <tr key={subtitle.id} className="border-t">
                      <td className="p-3 font-semibold whitespace-nowrap">{languageLabel(subtitle.language, uiLocale)}</td>
                      <td className="p-3 whitespace-nowrap">
                        {media.type === 'tv' && subtitle.season != null && subtitle.episode != null && <bdi>S{subtitle.season}E{subtitle.episode} · </bdi>}
                        {releaseLabel(subtitle.release, locale) || '—'}
                      </td>
                      <td className="p-3 text-right">{subtitle.fps || '—'}</td>
                      <td className="p-3"><div className="flex flex-wrap justify-center gap-1">{subtitle.trusted && <span className="text-xs bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300 rounded px-2 py-1">{tr("trusted")}</span>}{subtitle.hearingImpaired && <span className="text-xs bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 rounded px-2 py-1">{tr("HI")}</span>}{(subtitle.aiTranslated || subtitle.machineTranslated) && <span className="text-xs bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 rounded px-2 py-1">{tr("machine")}</span>}</div></td>
                      <td className="p-3 text-right whitespace-nowrap">
                        <CatalogImport item={importItem(subtitle)} media={media} locale={locale} compact />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4"><Link href={searchUrl} className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline">{isCs ? 'Prohledat úplnou databázi pro tento titul' : tr("Search the full database for this title")} <ArrowRight className="h-4 w-4" /></Link></div>
          </section>
        ) : (
          <section className="mt-6 rounded-xl border bg-card p-5"><h2 className="font-bold mb-2">{isCs ? 'Dostupnost se právě nepodařilo načíst' : tr("Availability could not be loaded right now")}</h2><p className="text-sm text-muted-foreground">{isCs ? 'Použijte živý vyhledávač nebo stránku zkuste později.' : tr("Use the live finder or try again later.")}</p><Link href={searchUrl} className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline">{isCs ? 'Otevřít vyhledávač titulků' : tr("Open the subtitle finder")} <ArrowRight className="h-4 w-4" /></Link></section>
        )}

        <section className="mt-8 grid gap-5 md:grid-cols-2">
          <div className="rounded-xl border p-6"><h2 className="text-xl font-bold mb-4">{isCs ? 'Jak vybrat správný soubor' : tr("How to choose the right file")}</h2><ul className="space-y-3 text-sm text-muted-foreground">{tips.map((text) => <li key={text} className="flex gap-2"><CheckCircle2 className="h-4 w-4 text-green-600 shrink-0 mt-0.5" />{text}</li>)}</ul></div>
          <div className="rounded-xl bg-card border p-6">
            <h2 className="text-xl font-bold mb-2">{isCs ? `Chybí vám ${media.title} ve vašem jazyce?` : tr("Need %1 in another language?", media.title)}</h2>
            <p className="text-sm text-foreground/75 mb-5">{isCs ? 'Vezměte anglický soubor a přeložte ho se zachováním časování. Prvních 5 minut překladu je zdarma, bez karty.' : tr("Translate into 94 languages with the timing intact. Try 5 minutes free.")}</p>
            {bestEnglish ? <CatalogImport item={importItem(bestEnglish)} media={media} locale={locale} />
              : <Button asChild><Link href={searchUrl}>{tr("Find Subtitles")} <ArrowRight className="h-4 w-4" /></Link></Button>}
            <p className="mt-4 text-sm text-muted-foreground">{tr('Already have a subtitle file?')} <Link prefetch={false} href={localPath('/translate')} className="font-semibold text-primary hover:underline">{tr('Open the subtitle translator')}</Link></p>
          </div>
        </section>

        <p className="mt-8 text-xs text-muted-foreground">{isCs ? 'Metadata o dostupnosti poskytuje OpenSubtitles.com. SubtitleBot soubory titulků nehostuje; dostupnost, licence a podmínky stažení určuje zdroj.' : tr("Availability metadata is provided by OpenSubtitles.com. SubtitleBot does not host subtitle files; availability, licensing, and download terms are controlled by the source.")}</p>

        <section className="mt-14"><h2 className="text-2xl font-bold mb-6">{isCs ? 'Související tituly' : tr("Related titles")}</h2><div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{relatedCatalogSeeds(media).map((related) => <CatalogCard lang={uiLocale} key={related.slug} media={related} locale={locale} />)}</div></section>
      </div>
    </div>
  )
}
