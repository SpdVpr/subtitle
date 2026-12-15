'use client'

import { useState } from 'react'
import { Clapperboard } from 'lucide-react'

// Same public IMDb identifier as the catalog's structured data. The artwork
// is optional and a failed request must not prevent opening a title.
export function Poster({ imdbId, title, eager = false }: { imdbId: number; title: string; eager?: boolean }) {
  const [failed, setFailed] = useState(false)
  const id = 'tt' + String(imdbId).padStart(7, '0')
  return <span className="sb-poster" aria-hidden="true">
    {failed ? <><Clapperboard size={24} /><span>{title}</span></> :
      <img alt="" width={300} height={450} loading={eager ? 'eager' : 'lazy'} decoding="async" referrerPolicy="no-referrer"
        src={'https://images.metahub.space/poster/small/' + id + '/img'} onError={() => setFailed(true)} />}
  </span>
}
