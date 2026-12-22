'use client'

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { flush, isOptedOut, track } from '@/lib/traffic/client'
import { translatorTrace, type Side, type TraceState } from '@/lib/traffic/translator'

// Intersection alone is insufficient if a sticky header, consent notice or dialog covers the CTA.
export function isVisibleControl(el: HTMLElement) {
  if (!el.isConnected || document.visibilityState !== 'visible') return false
  const r = el.getBoundingClientRect()
  if (!r.width || !r.height) return false
  const w = Math.min(innerWidth, r.right) - Math.max(0, r.left)
  const h = Math.min(innerHeight, r.bottom) - Math.max(0, r.top)
  if (w <= 0 || h <= 0 || w * h < r.width * r.height / 2) return false
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
  return !!hit && el.contains(hit)
}

export function useExposure(ref: RefObject<HTMLElement | null>, key: string, notify: () => void, minimumMs=0) {
  const callback = useRef(notify)
  useLayoutEffect(() => { callback.current = notify })
  useEffect(() => {
    const el = ref.current
    if (!key || !el || isOptedOut()) return
    let stopped = false
    let since:number|undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let observer: IntersectionObserver | undefined
    const stop = () => {
      stopped = true
      clearTimeout(timer)
      observer?.disconnect()
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('scroll', check)
      window.removeEventListener('resize', check)
    }
    function check() {
      if (!el || stopped) return
      clearTimeout(timer)
      if(document.visibilityState!=='visible'){since=undefined;return}
      if (isVisibleControl(el)) {
        const now=performance.now()
        since??=now
        const remaining=minimumMs-(now-since)
        if(remaining>0){timer=setTimeout(check,Math.min(remaining,250));return}
        stop()
        callback.current()
      } else {
        since=undefined
        const r = el.getBoundingClientRect()
        // Check for dismissal of a covering overlay without observing the whole DOM.
        if (r.bottom > 0 && r.top < innerHeight) timer = setTimeout(check, 750)
      }
    }
    document.addEventListener('visibilitychange', check)
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(check, { threshold: [0, .5, 1] })
      observer.observe(el)
    } else {
      window.addEventListener('scroll', check, { passive: true })
      window.addEventListener('resize', check)
    }
    check()
    return stop
  }, [ref, key,minimumMs])
}

export function useTranslatorTrace(state: TraceState, source: string) {
  const cta = useRef<HTMLButtonElement>(null)
  const path = useRef('')
  const generation = useRef(0)
  const [trace] = useState(() => translatorTrace(
    (name, data) => track(name, data, { path: path.current }),
    () => performance.now(),
    () => {
      try { return crypto.randomUUID().replaceAll('-', '').slice(0, 16) }
      catch { return Math.random().toString(16).slice(2).padEnd(16, '0').slice(0, 16) }
    },
  ))
  useLayoutEffect(() => {
    path.current = window.location.pathname
    trace.sync(state, document.visibilityState === 'visible', source)
  })
  useEffect(() => {
    const id = ++generation.current
    const visibility = () => {
      if (document.visibilityState === 'hidden') { trace.pause(); flush() }
      else trace.resume()
    }
    const hide = (e: PageTransitionEvent) => {
      if (e.persisted) trace.pause()
      else trace.exit('pagehide')
      flush()
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', visibility)
      // Strict Mode immediately replays effects. Only a genuine unmount closes a view.
      queueMicrotask(() => { if (id === generation.current) { trace.exit('navigation'); flush() } })
    }
  }, [trace])
  useExposure(cta, ['register','ready','verify'].includes(state.step) ? state.step : '', trace.view)
  return {
    cta,
    outcome: trace.outcome,
    start() {
      if (cta.current && isVisibleControl(cta.current)) trace.view()
      return trace.start()
    },
    click(action: 'signup_click' | 'signin_click' | 'verify_click') {
      if (cta.current && isVisibleControl(cta.current)) trace.view()
      trace.action(action)
    },
    language: (side: Side) => (event: 'open' | 'pick' | 'dismiss', code?: string, changed?: boolean, empty?: boolean) => {
      trace.action(event === 'open' ? 'language_open' : event === 'pick' ? 'language_pick' : 'language_dismiss',
        { side, code, changed, empty: event === 'dismiss' ? empty : undefined })
    },
    quality: (model: TraceState['model']) => {
      if (model !== state.model) trace.action('quality_change', { next: model })
    },
    variant: () => trace.action('variant_change'),
  }
}
