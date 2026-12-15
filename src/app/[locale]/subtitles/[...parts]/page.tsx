import { notFound } from 'next/navigation'
import { isLocale, additionalLocales } from '@/i18n/site'
import { internationalMetadata } from '@/i18n/international-metadata'
import { CatalogHub } from '@/components/catalog/catalog-hub'
import { renderCatalogDetail } from '@/components/catalog/catalog-detail-route'
import { LanguageCatalogPage } from '@/components/catalog/language-catalog-page'

type Props = { params: Promise<{ locale: string; parts: string[] }> }
export const revalidate = 21600
export const dynamicParams = true
export function generateStaticParams() { return [] }

export async function generateMetadata({ params }: Props) {
  const { locale, parts } = await params
  return internationalMetadata({ params: Promise.resolve({ locale, segments: ['subtitles', ...parts] }) })
}

export default async function CatalogPage({ params }: Props) {
  const { locale, parts } = await params
  if (!isLocale(locale) || !additionalLocales.includes(locale)) notFound()
  const [type, ...slug] = parts
  if (slug.length && (type === 'movie' || type === 'tv')) return renderCatalogDetail(type, slug.join('/'), locale)
  if (slug.length) notFound()
  if (type === 'movies' || type === 'tv') return <CatalogHub type={type === 'movies' ? 'movie' : 'tv'} lang={locale} />
  if (type === 'latest' || type === 'popular') return <CatalogHub view={type} lang={locale} />
  return <LanguageCatalogPage lang={locale} slug={type} />
}
