'use client'

import { authFetch } from './auth-fetch'
import { deviceType, isOptedOut } from './traffic/client'
import { pathLocale } from '@/i18n/site'
import type { Reason, Segment } from './retention'

type Action = { action: 'first'; segment: Segment } | { action: 'second' | 'visit' | 'offered' } |
  { action: 'answer'; answer: Reason } | { action: 'rating'; job: string; stars: number }

export async function retention(action: Action) {
  if (isOptedOut() && action.action !== 'rating') return false
  try {
    const response = await authFetch('/api/retention', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ ...action, device: deviceType(), locale: pathLocale(location.pathname) }),
    })
    return response.ok
  } catch { return false }
}
