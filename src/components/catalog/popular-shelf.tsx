import { popularTitles } from '@/lib/catalog-popularity'
import { catalogPath } from '@/lib/subtitle-catalog'
import { TitleShelf } from './title-shelf'

export async function PopularShelf() {
  const media = await popularTitles()
  return <TitleShelf items={media.map(item => ({
    title: item.title, imdbId: item.imdbId, year: item.year, type: item.type, path: catalogPath(item),
  }))} />
}
