// Verified removal on the provider's detail page. Never classify a 403,
// traffic decline or a single visitor report as a takedown.
const removedPages = new Set(['14260394'])
const removedRecords = new Set(['12245526'])
const removedFiles = new Set([13117738])
export const removedFile = id => removedFiles.has(Number(id))

// On 2026-12-21 multiple detail pages per film returned the same explicit
// OSDB-F removal reference. These IDs belong to OpenSubtitles, not IMDb.
// The official import API can still accept a file when the web page is gone.
const unavailableFeatures = new Set([
  1275717, 1779906, 2950450, 3057270, 1771754, 3091133,
])
// Single verified pages and fallback identifiers for responses without feature metadata.
const unavailablePages = new Set([
  '8849760', '13779705', '13779704', '9895136', '8849694', '8849693',
  '12985474', '8914605', '10009192', '12718112', '9928693', '9308438',
  '14256144', '13266960', '13893345', '9985938', '12908275', '13779740',
  '14228936', '14225705', '14230672', '14166629', '14187030', '14221029',
  '14210102', '13595443', '13353975', '11834985', '11794322', '13768770',
  '14060454', '14174181', '14147968', '14163668', '14262351', '8194121', '14233550',
])

export function unavailableSourcePage(attributes) {
  if (!attributes) return false
  if (unavailableFeatures.has(Number(attributes.feature_details?.feature_id))) return true
  if (attributes.legacy_subtitle_id) return unavailablePages.has(String(attributes.legacy_subtitle_id))
  return [attributes.url, attributes.slug, attributes.download_url].some(value => unavailablePages.has(publicRelease(value)))
}

// Release 14264887 now lists file 13128639. Its old file was refused 11 times.
export const obsoleteImport = id => Number(id) === 13123161

/** @param {unknown} value @param {unknown} [legacyId] */
export function publicRelease(value,legacyId=undefined) {
  const actual=String(legacyId??'')
  if(/^[1-9]\d{0,11}$/.test(actual))return actual
  if(typeof value !== 'string')return ''
  const slug=value.replace(/^https:\/\/(?:www\.)?opensubtitles\.com\/[a-z-]+\/subtitles\//i,'')
  return slug.match(/^(\d{1,12})(?:[-./?#]|$)/)?.[1] || ''
}
export function removedRelease(attributes) {
  if(!attributes)return false
  return removedRecords.has(String(attributes.subtitle_id)) ||
    removedPages.has(String(attributes.legacy_subtitle_id)) ||
    [attributes.url,attributes.slug,attributes.download_url].some(value=>removedPages.has(publicRelease(value))) ||
    (Array.isArray(attributes.files)&&attributes.files.some(file=>removedFile(file?.file_id)))
}
