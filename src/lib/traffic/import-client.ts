'use client'

import { isOptedOut } from './client'

// One key per intentional import click, including retries. It travels with the
// existing draft only. It is not a file ID, authorization ticket or user ID.
export function importClick(): string | undefined {
  try {
    if (!isOptedOut()) return crypto.randomUUID().replaceAll('-', '').slice(0, 16)
  } catch { /* Missing analytics must not block importing subtitles. */ }
}

export function importHeaders(os?: string, part = 1): Record<string, string> {
  return os ? { 'X-Import-Attempt': os + '.' + part } : {}
}

export function importReset(response: Response, now = Date.now()) {
  const ms = Number(response.headers.get('X-Import-Reset'))
  return Number.isSafeInteger(ms) && ms > now && ms - now <= 86400000 ? ms : undefined
}

export function resetLabel(ms:number, locale:string) {
  // The provider can report 23:59:59 UTC. Show the next available minute.
  return new Date(Math.ceil(ms/60000)*60000).toLocaleString(locale,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})
}

export function importLimit(response: Response) {
  const value = response.headers.get('X-Import-Limit')
  if (value === 'reset' || value === 'local' || value === 'rate' || value === 'daily' || value === 'unknown') return value
  return response.status === 429 ? 'unknown' : undefined
}
