'use client'
import { useSite } from '@/i18n/client'

import * as Dialog from '@radix-ui/react-dialog'
import { Check, ChevronDown, Search, Star, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { SUPPORTED_LANGUAGES } from '@/types/subtitle'
import { detectPreferredLanguage } from '@/lib/subtitle-catalog-languages'

type Props = {
  trigger?: React.ReactElement
  label: string
  locale: 'cs' | 'en'
  value: string
  onChange: (value: string) => void
  exclude?: string
  automatic?: boolean
  favorites?: string[]
  disabled?: boolean
  onInteraction?: (event: 'open' | 'pick' | 'dismiss', code?: string, changed?: boolean, empty?: boolean) => void
}

const normalize = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

export function MobileLanguagePicker({ trigger, label, locale, value, onChange, exclude, automatic, favorites = [], disabled, onInteraction }: Props) {
  const { tr, uiLocale } = useSite()

  const cs = locale === 'cs'
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const options = useMemo(() => {
    if (trigger && !open) return []
    let names: Intl.DisplayNames | undefined
    try { names = new Intl.DisplayNames([uiLocale], { type: 'language' }) } catch {}
    return SUPPORTED_LANGUAGES.map(({ code, name, nativeName }) => {
      const local = names?.of(code) || name
      return { code, local, nativeName, keywords: normalize([code, local, name, nativeName].join(' ')) }
    })
  }, [uiLocale, !!trigger, open])

  // Keep the list and search field in the visible area above the on-screen keyboard.
  useEffect(() => {
    const viewport = window.visualViewport
    if (!open || !viewport) return
    const adjust = () => {
      if (!panel.current) return
      panel.current.style.maxHeight = viewport.height + 'px'
      panel.current.style.bottom = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + 'px'
    }
    adjust()
    viewport.addEventListener('resize', adjust)
    viewport.addEventListener('scroll', adjust)
    return () => {
      viewport.removeEventListener('resize', adjust)
      viewport.removeEventListener('scroll', adjust)
    }
  }, [open])

  const current = options.find(option => option.code === value)
  const autoLabel = cs ? 'Rozpoznat automaticky' : tr("Detect automatically")
  const searchLabel = cs ? 'Hledat jazyk' : tr("Search languages")
  const term = normalize(query.trim())
  const preferred = open ? detectPreferredLanguage(navigator.languages || [navigator.language], new Set(options.filter(o => o.code !== exclude).map(o => o.code))) : null
  const rank = (code: string) => code === term ? 0 : code === value ? 1 : favorites.includes(code) ? 2 : code === preferred ? 3 : 4
  const matches = open ? options.filter(o => o.code !== exclude && o.keywords.includes(term))
    .sort((a, b) => rank(a.code) - rank(b.code) || a.local.localeCompare(b.local, uiLocale)) : []
  const select = (code: string) => {
    onInteraction?.('pick', code, code !== value)
    onChange(code)
    setOpen(false)
  }

  return (
    <Dialog.Root open={open} onOpenChange={next => { onInteraction?.(next ? 'open' : 'dismiss', undefined, undefined, !next && !!term && matches.length === 0); setOpen(next); setQuery('') }}>
      {trigger ? <Dialog.Trigger asChild>{trigger}</Dialog.Trigger> : <Dialog.Trigger type="button" disabled={disabled}
        className="flex min-h-12 w-full min-w-0 items-center justify-between gap-2 rounded-xl border bg-background px-3 text-left text-base disabled:opacity-60 sm:text-sm">
        <span className="sr-only">{label} </span>
        <span className="truncate">{value === 'auto' ? autoLabel : current?.local || (cs ? 'Vyberte jazyk' : tr("Choose language"))}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
      </Dialog.Trigger>}
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[90] bg-slate-950/45" />
        <Dialog.Content dir={uiLocale === 'ar' ? 'rtl' : 'ltr'} lang={uiLocale} ref={panel} aria-describedby={undefined}
          onOpenAutoFocus={event => { event.preventDefault(); window.innerWidth >= 640 ? panel.current?.querySelector('input')?.focus() : title.current?.focus() }}
          className="fixed inset-x-0 bottom-0 z-[91] mx-auto flex h-[78dvh] max-w-lg flex-col rounded-t-2xl bg-card sm:bottom-auto sm:top-[11dvh] sm:rounded-2xl px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-xl">
          <div className="flex shrink-0 items-center justify-between py-1">
            <Dialog.Title ref={title} tabIndex={-1} className="text-lg font-semibold outline-none">{label}</Dialog.Title>
            <Dialog.Close aria-label={cs ? 'Zavřít' : tr("Close")} className="grid h-11 w-11 place-items-center"><X className="h-5 w-5" /></Dialog.Close>
          </div>
          <label className="mb-2 flex shrink-0 items-center gap-2 rounded-xl border bg-muted/50 px-3 focus-within:ring-2 focus-within:ring-ring">
            <Search className="h-4 w-4 text-muted-foreground" />
            <input type="search" aria-label={searchLabel} placeholder={searchLabel} value={query} autoComplete="off"
              onChange={event => { setQuery(event.target.value); list.current?.scrollTo(0, 0) }}
              className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none" />
          </label>
          <div ref={list} className="min-h-0 flex-1 divide-y overflow-y-auto overscroll-contain">
            {automatic && !term && <button type="button" onClick={() => select('auto')} aria-pressed={value === 'auto'}
              className="flex min-h-12 w-full items-center justify-between text-left font-medium">{autoLabel}
              {value === 'auto' && <Check className="h-5 w-5 text-primary" />}</button>}
            {matches.map(option => (
              <button type="button" key={option.code} aria-pressed={option.code === value} onClick={() => select(option.code)}
                className="flex min-h-12 w-full items-center gap-2 py-2 text-left active:bg-accent">
                <span className="min-w-0 flex-1 font-medium">{option.local}
                  {normalize(option.local) !== normalize(option.nativeName) && <bdi className="ml-2 text-sm font-normal text-muted-foreground"> {option.nativeName}</bdi>}
                </span>
                {trigger && preferred === option.code && !term && <span className="text-xs text-primary">{tr('Browser language')}</span>}
                {favorites.includes(option.code) && <Star className="h-4 w-4 fill-amber-400 text-amber-500" />}
                {option.code === value && <Check className="h-5 w-5 text-primary" />}
              </button>
            ))}
            {!matches.length && <p role="status" className="p-4 text-sm text-muted-foreground">{cs ? 'Jazyk se nenašel.' : tr("No matching language.")}</p>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
