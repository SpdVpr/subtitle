import fs from 'node:fs'
import { gzipSync } from 'node:zlib'

// Compare identical production builds. Count each initial script/style once,
// independently gzipped. No speculative route prefetching or runtime imports.
const size = buffer => gzipSync(buffer, { level: 6 }).length
const results = {}
for (const path of ['index', 'translate', 'subtitles-search', 'cs/translate', 'es/translate', 'es/subtitles-search', 'es']) {
  const html = fs.readFileSync('.next/server/app/' + path + '.html', 'utf8')
  const files = new Set([...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="(\/_next\/static\/[^"?]+\.(?:js|css))(?:\?[^"]*)?"/g)].map(m => m[1]))
  const row = { html: size(html), js: 0, css: 0, total: 0 }
  for (const file of files) row[file.split('.').pop()] += size(fs.readFileSync('.next/' + file.slice('/_next/'.length)))
  row.total = row.html + row.js + row.css
  if (!row.js || !row.css) throw new Error('Missing production assets for ' + path)
  results[path] = row
}
console.log(JSON.stringify(results, null, 2))
