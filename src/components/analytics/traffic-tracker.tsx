'use client'

import dynamic from 'next/dynamic'
import { retention } from '@/lib/retention-client'
import { barePath } from '@/i18n/site'
import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'
import { deviceType, isOptedOut, setTrafficUser, sinceLastSend, track } from '@/lib/traffic/client'

const MobilePerformance = dynamic(() => import('./mobile-performance').then(m => m.MobilePerformance), { ssr: false })
const skipped = (path: string | null) => !path || path.startsWith('/admin')

/** Page views and a heartbeat for the first-party analytics (no cookies, see /api/a). */
export function TrafficTracker() {
  const pathname = usePathname()
  const { user } = useAuth()
  const [sample, setSample] = useState('')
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
      if (!isOptedOut() && deviceType() === 'mobile' && Math.random() < 0.1) {
        const path = barePath(pathname)
        setSample(path === '/translate' ? 'translate' : path === '/subtitles-search' ? 'search'
          : path.startsWith('/subtitles/') ? 'catalog' : 'other')
      }
      const params = new URLSearchParams(window.location.search)
      const source = params.get('utm_source') ?? params.get('ref') ?? undefined
      track('page_view', undefined, { ref: document.referrer || undefined, source })
    } else {
      track('page_view')
    }
  }, [pathname])

  // Covers the footer, server-rendered live pages, dashboard and teaser.
  // Never send the destination URL, query parameters or the selected movie.
  useEffect(() => {
    if (skipped(pathname) || isOptedOut()) return
    const clicked = (event: MouseEvent) => {
      if (event.button !== (event.type === 'auxclick' ? 1 : 0)) return
      const link = event.target instanceof Element ? event.target.closest('a') : null
      if (!link) return
      const host = link.hostname.replace(/^www\./, '')
      const route = link.pathname.replace(/\/$/, '')
      if (link.origin === location.origin && link.closest('header') &&
          ['/translate','/batch'].includes(barePath(location.pathname))) {
        const to = barePath(route)
        if (to === '/register' || to === '/login') track('translator_nav', { destination: to.slice(1) })
      }
      const destination = host === 'ultiquiz.com' ? 'ultiquiz'
        : host === 'twitch.tv' && route === '/movies_quiz' ? 'twitch'
        : host === 'kick.com' && route === '/ultiquiz' ? 'kick'
        : host === 'youtube.com' && /^\/@TheUltimateMovieQuiz(\/live)?$/.test(route) ? 'youtube'
        : link.origin === location.origin && barePath(route) === '/live' ? 'live' : null
      if (!destination) return
      const placement = link.closest('footer') ? 'footer' : link.closest('.sb-movie-break') ? 'teaser'
        : barePath(location.pathname) === '/dashboard' ? 'dashboard' : 'live'
      track('quiz_click', { placement, destination })
    }
    document.addEventListener('click', clicked, true)
    document.addEventListener('auxclick', clicked, true)
    return () => {
      document.removeEventListener('click', clicked, true)
      document.removeEventListener('auxclick', clicked, true)
    }
  }, [pathname])

  // Account returns require a fresh page or interaction after a real break.
  // An idle open tab by itself is not a return.
  const lastTouch = useRef({ uid: '', at: 0 })
  useEffect(() => {
    const uid = user?.uid
    if (!uid || skipped(pathname) || isOptedOut()) return
    const touch = () => {
      if (document.visibilityState !== 'visible') return
      const now = Date.now()
      if (uid === lastTouch.current.uid && now - lastTouch.current.at < 5 * 60000) return
      lastTouch.current = { uid, at: now }
      void retention({ action: 'visit' })
    }
    touch()
    document.addEventListener('visibilitychange', touch)
    document.addEventListener('pointerdown', touch)
    document.addEventListener('keydown', touch)
    return () => {
      document.removeEventListener('visibilitychange', touch)
      document.removeEventListener('pointerdown', touch)
      document.removeEventListener('keydown', touch)
    }
  }, [user?.uid, pathname])

  // Heartbeat for the live view and the time on the site: about every two minutes while the page is in front.
  // Checked more often than sent, so the gap stays under ACTIVE_GAP_MS in traffic/store.ts.
  useEffect(() => {
    if (skipped(pathname)) return
    const beat = () => {
      if (document.visibilityState === 'visible' && sinceLastSend() > 105_000) track('ping')
    }
    const id = setInterval(beat, 20_000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') beat()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [pathname])

  return sample ? <MobilePerformance page={sample} /> : null
}
