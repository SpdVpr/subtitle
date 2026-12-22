'use client'

import Link from 'next/link'
import { FileText, Files } from 'lucide-react'
import { useSite } from '@/i18n/client'

export function TranslationScreen({ batch, title, lead, children }: {
  batch?: boolean
  title?: string
  lead?: string
  children: React.ReactNode
}) {
  const { localPath, tr } = useSite()
  return <div className={'sb-width sb-workspace' + (batch ? ' sb-batch' : '')}>
    <div className="sb-work-heading">
      <div>
        <h1>{title ?? tr('Translate subtitles')}</h1>
        {lead && <p>{lead}</p>}
      </div>
      <nav className="sb-mode" aria-label={tr('Translation mode')}>
        <Link prefetch={false} aria-current={!batch ? 'page' : undefined} href={localPath('/translate')}><FileText size={17} />{tr('Single file')}</Link>
        <Link prefetch={false} aria-current={batch ? 'page' : undefined} href={localPath('/batch')}><Files size={17} />{tr('Multiple files')}</Link>
      </nav>
    </div>
    {children}
  </div>
}
