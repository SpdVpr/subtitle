'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'
import { setTrafficUser, sinceLastSend, track } from '@/lib/traffic/client'

const skipped = (path: string | null) => !path || path.startsWith('/admin')

/** Page views and a heartbeat for the first-party analytics (no cookies, see /api/a). */
export function TrafficTracker() {
  const pathname = usePathname()
  const { user } = useAuth()
  const firstView = useRef(true)
  const lastPath = useRef<string | null>(null)

  useEffect(() => {
    setTrafficUser(user?.uid ?? null)
  }, [user])

  useEffect(() => {
    // The admin pages are the owner looking at these numbers.
    if (skipped(pathname) || pathname === lastPath.current) return
    lastPath.current = pathname
    // The referrer and campaign only matter for the first page of a visit.
    if (firstView.current) {
      firstView.current = false
      const params = new URLSearchParams(window.location.search)
      const source = params.get('utm_source') ?? params.get('ref') ?? undefined
      track('page_view', undefined, { ref: document.referrer || undefined, source })
    } else {
      track('page_view')
    }
  }, [pathname])

  // Heartbeat for the live view and the time on the site: once a minute while the page is in front.
  useEffect(() => {
    if (skipped(pathname)) return
    const beat = () => {
      if (document.visibilityState === 'visible' && sinceLastSend() > 50_000) track('ping')
    }
    const id = setInterval(beat, 60_000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') beat()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [pathname])

  return null
}
