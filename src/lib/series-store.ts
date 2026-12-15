import 'server-only'
import { createHash } from 'node:crypto'
import { getAdminDb } from '@/lib/firebase-admin'
import { seriesRef, previousNotes, updateSeries, type SeriesStatus, type Contribution } from './series-context'

// Hash a tuple rather than using client-provided strings as Firestore paths.
// The target includes regional/script variants. Both translation modes and
// automatic source detection share the same target-language conventions.
export function seriesDocument(uid: string, identity: string, target: string) {
  return createHash('sha256').update(JSON.stringify([uid, identity, target])).digest('hex')
}

export async function openSeries(uid: string, title: string, target: string, parentId: unknown,
  enabled: boolean, source: { text: string }[], includeCurrent = false) {
  const ref = enabled && uid && seriesRef(title, parentId)
  if (!ref) return
  const unavailable: SeriesStatus = { previous: 0, saved: false, unavailable: true }
  try {
    const db = getAdminDb()
    const doc = db.collection('series_context').doc(seriesDocument(uid, ref.identity, target))
    const snapshot = await doc.get()
    const rows: Contribution[] = snapshot.data()?.episodes ?? []
    const { notes, previous } = previousNotes(rows, ref.episode + (includeCurrent ? 1 : 0), source.map(e => e.text).join(' '))
    return {
      episode: ref.episode, notes, previous,
      async save(entry: Contribution | null): Promise<SeriesStatus> {
        if (!entry || entry.episode !== ref.episode) return { previous, saved: false }
        try {
          await db.runTransaction(async tx => {
            const latest = (await tx.get(doc)).data()?.episodes ?? []
            tx.set(doc, { episodes: updateSeries(latest, entry), updatedAt: new Date() })
          })
          return { previous, saved: true }
        } catch {
          console.warn('Series preferences could not be saved')
          return { ...unavailable, previous }
        }
      },
    }
  } catch {
    // Translation can continue with the current episode alone.
    console.warn('Series preferences unavailable')
    return { previous: 0, episode: undefined, notes: undefined, save: async () => unavailable }
  }
}
