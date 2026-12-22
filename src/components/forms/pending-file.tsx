'use client'

import { FileCheck2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSite } from '@/i18n/client'
import { barePath, languageName } from '@/i18n/site'
import { pendingKey } from '@/lib/credit-purchase'
import { currentRedirect } from '@/lib/safe-redirect'

// Show a reminder only in the same tab, for an anonymous draft that can be
// restored at this redirect. Don't display details of a signed-out account.
export function PendingFile() {
  const { tr, uiLocale } = useSite()
  const [file, setFile] = useState<{ name: string; language?: string }>()
  useEffect(() => {
    try {
      const redirect = new URL(currentRedirect('/'), location.origin)
      if (barePath(redirect.pathname) !== '/translate' || redirect.searchParams.has('manual')) return
      const selection = redirect.searchParams.get('selection')
      const pending = JSON.parse(sessionStorage.getItem(pendingKey) || 'null')
      if (!pending?.content || pending.owner || (selection && selection !== pending.selection)) return
      setFile({ name: pending.publicTitle || pending.name, language: pending.targetLanguage })
    } catch { /* No local draft available. */ }
  }, [])
  if (!file) return null
  return <div className="sb-pending">
    <FileCheck2 size={21} />
    <div className="min-w-0">
      <strong className="block truncate"><bdi>{file.name}</bdi>{file.language && ' → ' + languageName(file.language, uiLocale)}</strong>
      <p>{tr('Your file will be ready when you return. You choose when to start.')}</p>
      <details className="mt-1 text-xs"><summary className="cursor-pointer underline">{tr('File recovery after registration')}</summary><p className="mt-2">{tr('During email verification, this browser can keep one encrypted subtitle draft for recovery for 30 minutes. Use the same account and browser. Recovery does not start a translation.')}</p></details>
    </div>
  </div>
}
