'use client'

import { useEffect, useRef } from 'react'
import { useReportWebVitals } from 'next/web-vitals'
import { flush, track } from '@/lib/traffic/client'

// One summary per sampled document, attributed to its initial route. Never
// send the navigation URL, element selectors, filenames or interaction text.
export function MobilePerformance({ page }: { page: string }) {
  const values = useRef<Record<string, number>>({})
  const sent = useRef(false)
  const report = useRef(({ name, value }: { name: string; value: number }) => {
    if (['LCP', 'INP', 'CLS'].includes(name) && Number.isFinite(value) && value >= 0) {
      values.current[name.toLowerCase()] = Math.round(value * (name === 'CLS' ? 1000 : 1))
    }
  })
  useReportWebVitals(report.current)
  useEffect(() => {
    const finish = () => {
      if (sent.current || document.visibilityState !== 'hidden') return
      // The Web Vitals callbacks also run on visibilitychange.
      queueMicrotask(() => {
        if (sent.current || !Object.keys(values.current).length || location.pathname.startsWith('/admin')) return
        sent.current = true
        track('web_vitals', { page, ...values.current })
        flush()
      })
    }
    window.addEventListener('visibilitychange', finish)
    window.addEventListener('pagehide', finish)
    return () => {
      window.removeEventListener('visibilitychange', finish)
      window.removeEventListener('pagehide', finish)
    }
  }, [page])
  return null
}
