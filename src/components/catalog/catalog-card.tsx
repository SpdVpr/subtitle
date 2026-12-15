import { serverSite } from '@/i18n/server'
import Link from 'next/link'
import { Poster } from './poster'
import type { CatalogSeed } from '@/lib/subtitle-catalog'

export function CatalogCard({ lang, media, locale = 'en', count, language, target }: { lang?: string; media: CatalogSeed; locale?: 'en' | 'cs'; count?: number; language?: string; target?: string }) {
  const { tr, localPath, uiLocale } = serverSite(lang ?? locale)

  const prefix = uiLocale === 'en' ? '' : '/' + uiLocale
  return (
    <Link prefetch={false}
      href={localPath(`${prefix}/subtitles/${media.type}/${media.slug}`) + (target ? '?targetLanguage=' + encodeURIComponent(target) : '')}
      className="sb-catalog-tile"
    >
      <Poster title={media.title} imdbId={media.imdbId} />
      <article>
        <span className="text-sm text-muted-foreground">{media.year} · {media.type === 'movie' ? tr('Movie') : tr('TV series')}</span>
        <h3 className="mt-1 text-lg font-bold leading-tight tracking-tight"><bdi>{media.title}</bdi></h3>
        <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{tr(media.description)}</p>
        {typeof count === 'number' && <p className="mt-2 text-sm font-semibold text-primary">{tr('Subtitles in %1', language)} · {count.toLocaleString(uiLocale)}</p>}
      </article>
    </Link>
  )
}
