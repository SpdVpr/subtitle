'use client'

import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { createSite, type Locale, type Messages } from './site'

import { usePathname } from 'next/navigation'
import { pathLocale } from './site'

const english = createSite('en', {})
const czech = createSite('cs', {})
const SiteContext = createContext<typeof english | null>(null)
export function useSite() {
  const site = useContext(SiteContext)
  const path = usePathname()
  return site ?? (pathLocale(path) === 'cs' ? czech : english)
}

export function SiteProvider({ locale, messages, children }: { locale: Locale; messages: Messages; children: ReactNode }) {
  const site = useMemo(() => createSite(locale, messages), [locale, messages])
  return <SiteContext.Provider value={site}>{children}</SiteContext.Provider>
}
