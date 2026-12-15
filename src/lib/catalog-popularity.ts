import 'server-only'
import { unstable_cache } from 'next/cache'
import { getAdminDb } from '@/lib/firebase-admin'
import { popularCatalogTitles, featuredTitles } from '@/lib/subtitle-catalog'
import { pragueDay, shiftDay } from '@/lib/traffic/core'

// Fetch only the aggregate title counts. Cache the ranked public titles without
// exposing private traffic numbers or doing a Firestore query for each locale.
const ranking = unstable_cache(async (today: string) => {
  const snapshot = await getAdminDb().collection('traffic_daily')
    .where('day', '>=', shiftDay(today, -14)).where('day', '<', today)
    .select('titles').get()
  return popularCatalogTitles(snapshot.docs.map(day => day.get('titles') || {}))
}, ['catalog-popularity-v1'], { revalidate: 86400 })

export async function popularTitles() {
  try {
    return await ranking(pragueDay())
  } catch {
    return featuredTitles
  }
}
