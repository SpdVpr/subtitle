import { languageName } from '@/i18n/site'
import { serverSite } from '@/i18n/server'
import Link from 'next/link'
import { ChevronDown, Languages } from 'lucide-react'
import { catalogLanguages } from '@/lib/subtitle-catalog'

/**
 * Server-rendered links from the finder (the site's strongest URL) to the
 * indexable catalog hubs and language pages, using the phrases people
 * actually search for ("movie subtitles", "English subtitles", ...).
 */
export function SubtitleHubLinks({ lang, locale = 'en' }: { lang?: string; locale?: 'en' | 'cs' }) {
  const { tr, localPath, uiLocale } = serverSite(lang ?? locale)

  const isCs = locale === 'cs'

  const hubs = isCs
    ? [
        ['Filmové titulky', '/subtitles/movies'],
        ['Seriálové titulky', '/subtitles/tv'],
        ['Nejhledanější titulky', '/subtitles/popular'],
        ['Nejnovější titulky', '/subtitles/latest'],
      ]
    : [
        [tr("Movie subtitles"), '/subtitles/movies'],
        [tr("TV series subtitles"), '/subtitles/tv'],
        [tr("Popular subtitles"), '/subtitles/popular'],
        [tr("Latest subtitles"), '/subtitles/latest'],
      ]

  return <nav className="sb-browse" aria-label={tr('Subtitle catalog')}>
    <div>
      {hubs.map(([label, path]) => (
        <Link prefetch={false} key={path} href={localPath(path)}>{label}</Link>
      ))}
    </div>
    <details>
      <summary><Languages size={17}/>{tr('Browse by language')}<ChevronDown size={16}/></summary>
      <div>
        {catalogLanguages.map(language => (
          <Link prefetch={false} key={language.code} href={localPath('/subtitles/' + language.slug)}>
            {languageName(language.code, uiLocale, language.name)}
          </Link>
        ))}
      </div>
    </details>
  </nav>
}
