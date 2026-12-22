'use client'

import Link from 'next/link'
import { ArrowRight, Languages } from 'lucide-react'
import { useSite } from '@/i18n/client'

export function TranslatePromo({ locale = 'en' }: { locale?: 'en' | 'cs' }) {
  const { tr, localPath } = useSite()
  return <section className="sb-promo">
    <Languages size={34} strokeWidth={1.7}/>
    <div>
      <h2>{tr('Already have a subtitle file?')}</h2>
      <p>{tr('Translate into 94 languages with the timing intact. Try 5 minutes free.')}</p>
    </div>
    <Link prefetch={false} href={localPath('/translate')} className="sb-primary">
      {locale === 'cs' ? 'Přeložit titulky' : tr('Translate subtitles')} <ArrowRight size={17} />
    </Link>
  </section>
}
