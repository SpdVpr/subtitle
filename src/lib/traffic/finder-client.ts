'use client'

import { isOptedOut } from './client'
import { safePhrase } from './finder'
import { requestId } from '../recover-translation'

export type Origin = 'premiere' | 'typed' | 'link' | 'suggestion' | 'choice' | 'anime' | 'shelf' | 'english' | 'next_episode' | 'next_search'
export type FinderStage = 'external' | 'imported' | 'signup' | 'start' | 'done' | 'download' | 'offer' | 'accepted' | 'switch' | 'own_file' | 'video'
const key = 'subtitlebot.finder.v1'

// No query in the account, registration redirect, GA or payment provider.
// Carry only a random per-search reference after an intentional import.
function post(body: object) {
  try {
    if (isOptedOut()) return
    const text = JSON.stringify(body)
    void fetch('/api/search-metrics', { method:'POST', body:text, keepalive:true,
      credentials:'omit', referrerPolicy:'no-referrer', headers:{'Content-Type':'application/json'} }).catch(()=>{})
  } catch { /* Analytics must not block finding a subtitle. */ }
}

export function forgetFinder() {
  try { sessionStorage.removeItem(key) } catch {}
}
export function activeFinder() {
  try {
    if (isOptedOut()) return
    const saved = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (saved?.at <= Date.now() && Date.now() - saved.at < 30 * 60000) return saved.id as string
  } catch {}
}

export function recordSearch(terms: {
  query:string; language:string; origin:Origin; anime?:boolean; matched:number; displayed:number
  title?:string; suggestion?:string; medium?:'movie'|'tv'|'anime'; year?:string; episode?:boolean
}) {
  forgetFinder()
  try {
    if (isOptedOut()) return
    const id = requestId()
    post({id, stage:'search', ...terms,query:safePhrase(terms.query),title:safePhrase(terms.title),suggestion:safePhrase(terms.suggestion)})
    return id
  } catch {}
}

export function searchStep(id: string | undefined, stage: FinderStage, title?: string) {
  if (!id) return
  if (stage === 'imported') {
    try { if (!isOptedOut()) sessionStorage.setItem(key,JSON.stringify({id,at:Date.now()})) } catch {}
  }
  post({id,stage,title:safePhrase(title?.replace(/\s+(?:S\d{1,2}E\d{1,4}|· #\d+)$/i,''))})
}
