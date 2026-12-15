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

export function importLimit(response: Response) {
  const value = response.headers.get('X-Import-Limit')
  if (value === 'local' || value === 'rate' || value === 'daily' || value === 'unknown') return value
  return response.status === 429 ? 'unknown' : undefined
}
