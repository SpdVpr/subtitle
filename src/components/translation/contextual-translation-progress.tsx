'use client'

import { useSite } from '@/i18n/client'
import { Progress } from '@/components/ui/progress'
import type { TranslationProgress } from '@/hooks/use-translation-progress'
import type { TranslationModel } from '@/lib/credit-policy'

export function ContextualTranslationProgress({ progress, model }: { progress: TranslationProgress; model: TranslationModel }) {
  const { tr } = useSite()
  const premium = model === 'premium'
  const { context, terms, stage } = progress
  const percent = Math.round(progress.progress)
  const status = stage === 'initializing' || stage === 'analyzing' ? tr('Processing...')
    : stage === 'researching' || stage === 'analyzing_content' ? tr('Reading dialogue and identifying speakers…')
    : stage === 'finalizing' || stage === 'completed' ? tr('Checking subtitles…') : tr('Translating…')
  return <section className="space-y-3 rounded-xl border p-4">
    <div role="status" className="flex items-center justify-between gap-2 text-sm font-medium">
      <span>{premium ? 'Premium' : 'Standard'} · {status}</span>
      <span className="shrink-0">{percent} %</span>
    </div>
    <Progress value={percent} aria-label={status} />
    {context?.fallback ? <p className="text-sm text-amber-700 dark:text-amber-300">{tr('Scene analysis unavailable. Using nearby dialogue.')}</p>
      : context && <div className="space-y-2 text-sm [overflow-wrap:anywhere]">
        {context.title && context.title !== 'Unknown' && <strong><bdi>{context.title}</bdi></strong>}
        {context.setting && <p>{tr('Scene setting')} · <bdi>{context.setting}</bdi></p>}
        {context.style && <p>{tr('Dialogue style')} · <bdi>{context.style}</bdi></p>}
        {!!context.characters?.length && <p>{tr('Speakers')} · <bdi>{context.characters.join(' · ')}</bdi></p>}
        {!!terms?.length && <p>{tr('Terminology')} · <bdi>{terms.join(' · ')}</bdi></p>}
      </div>}
  </section>
}
