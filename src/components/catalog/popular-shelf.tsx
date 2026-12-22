import {premiereMovies} from '@/lib/premiere-ranking'
import {premierePath} from '@/lib/premieres'
import { popularTitles } from '@/lib/catalog-popularity'
import { catalogPath } from '@/lib/subtitle-catalog'
import { TitleShelf } from './title-shelf'

export async function PopularShelf() {
  const [media,fresh] = await Promise.all([popularTitles(),premiereMovies()])
  return <TitleShelf newMovies={fresh.map(m=>({...m,type:'movie',path:premierePath(m)}))} items={media.map(item => ({
    title: item.title, imdbId: item.imdbId, year: item.year, type: item.type, path: catalogPath(item),
  }))} />
}
