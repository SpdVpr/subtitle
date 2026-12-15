'use client'

import { useSite } from '@/i18n/client'
import type { SeriesStatus } from '@/lib/series-context'

export function SeriesMemoryOption({ enabled, onChange, disabled }: {
  enabled: boolean; onChange: (value: boolean) => void; disabled: boolean
}) {
  const { tr } = useSite()
  return <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border bg-muted/40 p-3 text-sm">
    <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
      disabled={disabled} checked={enabled} onChange={event => onChange(event.target.checked)} />
    <span>
      <strong className="block">{tr('Keep translations consistent across episodes')}</strong>
      <span className="text-muted-foreground">{tr('Save names, terminology and dialogue style for this series and language in your account. Turn off to translate independently.')}</span>
    </span>
  </label>
}

export function SeriesMemoryStatus({ status }: { status?: SeriesStatus }) {
  const { tr } = useSite()
  if (!status) return null
  return <p className="text-sm text-muted-foreground">
    {status.previous > 0 && tr('Used context from earlier episodes (%1).', status.previous) + ' '}
    {status.saved ? tr('Series context saved for later episodes.') : tr('Series context could not be saved. Your subtitles are ready.')}
  </p>
}
