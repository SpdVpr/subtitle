import nextEnv from '@next/env'
import { catalogSeeds, catalogParts, catalogPath, fetchCatalogResult } from '../src/lib/subtitle-catalog.ts'

// Explicit maintenance check. Only metadata lookups, no file downloads or translation calls.
// Use outside the build to avoid consuming the provider's request allowance on each deploy.
nextEnv.loadEnvConfig(process.cwd())
if (!process.env.OPENSUBTITLES_API_KEY) throw new Error('OPENSUBTITLES_API_KEY is required')
const targets = [...catalogSeeds, ...catalogParts]
const problems = []
let checked = 0
for (const media of targets) {
  const result = await fetchCatalogResult(media)
  checked++
  if (!result.fetched || result.subtitles.length < 2) {
    problems.push({ path: catalogPath(media), fetched: result.fetched, available: result.subtitles.length })
  }
  await new Promise(resolve => setTimeout(resolve, 450))
}
console.log(JSON.stringify({ checked, problems }, null, 2))
if (problems.length) process.exitCode = 1
