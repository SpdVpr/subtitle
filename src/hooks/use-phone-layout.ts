'use client'

import { useSyncExternalStore } from 'react'

// Keep in sync with Tailwind's sm breakpoint.
const query = '(max-width: 639px)'
function subscribe(onChange: () => void) {
  const media = window.matchMedia(query)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

export function usePhoneLayout() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false)
}
