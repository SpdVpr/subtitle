'use client'

import { useSite } from '@/i18n/client'
import { variants } from '@/lib/translation-variants'

type Props = { language: string; value: string; onChange: (choice: string) => void; disabled?: boolean }

export function VariantPicker({ language, value, onChange, disabled }: Props) {
  const { tr } = useSite()
  const choices = variants.filter(([base]) => base === language)
  if (!choices.length) return null
  return (
    <label className="block min-w-0 space-y-1">
      <span className="block text-sm font-medium">{tr('Language variant')}</span>
      <select value={value} onChange={event => onChange(event.target.value)} disabled={disabled}
        className="h-12 w-full min-w-0 rounded-xl border bg-background px-3 text-base disabled:opacity-60 sm:h-10 sm:rounded-md sm:text-sm">
        <option value="">{tr('No preference')}</option>
        {choices.map(([, code, label]) => <option key={code} value={code} lang={code} dir="auto">{label}</option>)}
      </select>
    </label>
  )
}
