import { catalogMetadata, renderCatalogDetail } from '@/components/catalog/catalog-detail-route'

export const revalidate = 21_600
export const dynamicParams = true
export function generateStaticParams() { return [] }

type Props = { params: Promise<{ type: string; slug: string; part: string[] }> }

export async function generateMetadata({ params }: Props) {
  const { type, slug, part } = await params
  return catalogMetadata(type, [slug, ...part].join('/'), 'cs')
}

export default async function CatalogDetailRoute({ params }: Props) {
  const { type, slug, part } = await params
  return renderCatalogDetail(type, [slug, ...part].join('/'), 'cs')
}
