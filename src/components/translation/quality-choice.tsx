'use client'

import { useSite } from '@/i18n/client'
import { creditText } from '@/lib/credit-text'
import { CREDIT_RATES, SUBTITLES_PER_CREDIT_BATCH, TYPICAL_MOVIE_LINES, getTranslationCredits, type TranslationModel } from '@/lib/credit-policy'

export { creditText }

type Props = {
  value: TranslationModel
  onChange: (quality: TranslationModel) => void
  count?: number | null
  batchCost?: (quality: TranslationModel) => number
  translationLimit?: (quality: TranslationModel) => number
  disabled?: boolean
}

export function QualityExplanation({ model }: { model: TranslationModel }) {
  const { tr } = useSite()
  return model === 'standard'
    ? tr('Uses nearby dialogue to translate each line. A fast choice for straightforward conversations.')
    : tr('First studies scenes, character relationships and recurring terms across the story. Useful for drama and series.')
}

export function QualityChoice({ value, onChange, count, batchCost, translationLimit, disabled }: Props) {
  const { tr, uiLocale } = useSite()
  const credits = (amount: number) => creditText(amount, uiLocale, tr)
  const label = translationLimit ? tr('Translation only') : batchCost ? tr('Batch total') : count ? tr('Regular price') : tr('Example · %1 subtitles', TYPICAL_MOVIE_LINES.toLocaleString(uiLocale))
  return <>
    <div className="sb-qualities">
      {(['standard', 'premium'] as const).map(model => {
        const amount = translationLimit ? translationLimit(model) : batchCost ? batchCost(model) : getTranslationCredits(count || TYPICAL_MOVIE_LINES, model)
        return <label key={model} className={model === value ? 'is-selected' : ''}>
          <input type="radio" name={translationLimit ? 'generated-quality' : batchCost ? 'batch-quality' : 'single-quality'} checked={value === model}
            disabled={disabled} onChange={() => onChange(model)} />
          <strong>{model === 'standard' ? 'Standard' : 'Premium'}</strong>
          <p><QualityExplanation model={model} /></p>
          <div className="sb-quality-cost">
            <span>{tr('%1 per %2 subtitles', credits(CREDIT_RATES[model]), SUBTITLES_PER_CREDIT_BATCH)}</span>
            <div><span>{label}</span> <b>{translationLimit && amount>0 ? tr('Up to %1',credits(amount)) : credits(amount)}</b></div>
          </div>
        </label>
      })}
    </div>
    <p className="sb-meter-note">{tr('Both keep the original timing. Each file is billed in blocks of %1 subtitles, rounded up.', SUBTITLES_PER_CREDIT_BATCH)}</p>
  </>
}
