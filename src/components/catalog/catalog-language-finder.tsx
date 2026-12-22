'use client'
import {useExternalCheck} from '@/components/feedback/external-check'
import { languageName } from '@/i18n/site'
import type { CatalogSubtitle } from '@/lib/subtitle-catalog'
import { CatalogImport } from '@/components/subtitles/source-actions'
import { WatchTitle } from '@/components/subtitles/saved-titles'
import { GenerationLink } from '@/components/generation/generation-link'
import { MobileLanguagePicker } from '@/components/translation/mobile-language-picker'
import { useSite } from '@/i18n/client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, Download, ExternalLink, Loader2, Search, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SUPPORTED_LANGUAGES } from '@/types/subtitle'
import { detectPreferredLanguage, fromOpenSubtitlesLanguageCode } from '@/lib/subtitle-catalog-languages'
import { analytics } from '@/lib/analytics'
import { releaseLabel } from '@/lib/subtitle-release-label'

const STORAGE_KEY = 'subtitlebot.catalog.language'
const LANGUAGE_BY_CODE = new Map(SUPPORTED_LANGUAGES.map((language) => [language.code, language]))
const SUPPORTED_CODES = new Set(LANGUAGE_BY_CODE.keys())

export interface CatalogFinderMedia {
  imdbId?: number
  searchTitle: string
  type: 'movie' | 'tv'
  slug: string
  title: string
  year: number
}

interface Availability {
  listed: boolean
  importOnly?: boolean
  fetched: boolean
  total: number
  machineOnly: boolean
  best: { sourceUrl: string; publicId?:string; release: string } | null
}

type Status = 'idle' | 'loading' | 'available' | 'machine-only' | 'missing' | 'unlisted' | 'error'

const FAILED: Availability = { listed: true, fetched: false, total: 0, machineOnly: false, best: null }

function statusOf(availability: Availability): Status {
  if (!availability.fetched) return 'error'
  if (!availability.listed) return 'unlisted'
  if (availability.total === 0) return 'missing'
  if (availability.machineOnly) return 'machine-only'
  return 'available'
}

function csFiles(count: number) {
  if (count === 1) return '1 soubor'
  if (count >= 2 && count <= 4) return `${count} soubory`
  return `${count.toLocaleString('cs-CZ')} souborů`
}

export function CatalogLanguageFinder({ media, locale, englishSource, sampledLanguages }: {
  media: CatalogFinderMedia
  locale: 'en' | 'cs'
  englishSource: Pick<CatalogSubtitle, 'publicId' | 'fileIds' | 'sourceUrl' | 'language' | 'season' | 'episode'> | null
  sampledLanguages: string[]
}) {
  const { tr, localPath, uiLocale } = useSite()

  const isCs = locale === 'cs'
  const [language, setLanguage] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const [availability, setAvailability] = useState<Availability | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  // Preselect the visitor's language: last choice, then the page locale, then the browser language.
  useEffect(() => {
    let initial = new URLSearchParams(location.search).get('targetLanguage') || ''
    try {
      if (!SUPPORTED_CODES.has(initial)) initial = window.localStorage.getItem(STORAGE_KEY) || ''
    } catch {}
    if (!SUPPORTED_CODES.has(initial)) {
      initial = (isCs ? 'cs' : '') || detectPreferredLanguage(navigator.languages || [navigator.language], SUPPORTED_CODES) || ''
    }
    if (initial) setLanguage(initial)
  }, [isCs, media.slug])

  // Check OpenSubtitles whenever the language changes.
  useEffect(() => {
    if (!language) {
      setStatus('idle')
      return
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, language)
    } catch {}
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setStatus('loading')
    setAvailability(null)

    const query = new URLSearchParams({ type: media.type, slug: media.slug, language })
    fetch(`/api/catalog/availability?${query.toString()}`, { signal: controller.signal })
      .then(async (response) => (response.ok ? ((await response.json()) as Availability) : FAILED))
      .catch((error) => (error?.name === 'AbortError' ? null : FAILED))
      .then((data) => {
        if (!data || controller.signal.aborted) return
        const next = statusOf(data)
        setAvailability(data)
        setStatus(next)
        analytics.catalogLanguageChecked(media.slug, language, next)
      })
    return () => controller.abort()
  }, [language, media.type, media.slug])

  const selected = LANGUAGE_BY_CODE.get(language)
  const name = selected ? languageName(selected.code, uiLocale, selected.name) : ''
  const total = availability?.total || 0
  const files = isCs ? csFiles(total) : tr('Subtitles: %1', total.toLocaleString(uiLocale))

  const chips = useMemo(() => {
    const seen = new Set<string>()
    const list: { code: string; label: string }[] = []
    for (const osCode of sampledLanguages) {
      const { code } = fromOpenSubtitlesLanguageCode(osCode)
      const entry = LANGUAGE_BY_CODE.get(code)
      if (!entry || seen.has(code)) continue
      seen.add(code)
      list.push({ code, label: languageName(entry.code, uiLocale, entry.name) })
    }
    return list.slice(0, 12)
  }, [sampledLanguages, uiLocale])

  const search = localPath('/subtitles-search?' + new URLSearchParams({ q: media.searchTitle, targetLanguage: language,
    ...(media.type === 'movie' ? { year: String(media.year), type: 'movie' } : { type: 'episode' }),
  }))

  const t = isCs
    ? {
        heading: 'Titulky ve vašem jazyce',
        sub: `Vyberte jazyk. Ověříme OpenSubtitles pro ${media.title} a ukážeme nejrychlejší cestu.`,
        yourLanguage: 'Váš jazyk',
        choose: 'Vyberte jazyk…',
        popular: 'Nejžádanější',
        all: 'Všechny jazyky',
        onOs: 'Už na OpenSubtitles:',
        idle: ['Vyberte jazyk', 'Ověříme OpenSubtitles', 'Otevřete je u zdroje, nebo přeložte anglický soubor zdarma'],
        loading: `Ověřujeme OpenSubtitles: ${name}…`,
        availableTitle: `${name}: titulky jsou k dispozici`,
        availableBody: `${files} na OpenSubtitles.`,
        bestMatch: 'Nejlepší shoda',
        open: 'Otevřít na OpenSubtitles',
        instead: 'Špatná verze nebo časování? Přeložte si anglický soubor',
        englishHint: 'Potřebujete jiný jazyk? Vyberte ho výše a ověříme ho.',
        machineTitle: `${name}: jen strojově přeložené soubory`,
        machineBody: `${files}, žádný od člověka. Vytvořte lepší z anglického souboru:`,
        machineOpen: 'Přesto otevřít',
        missingTitle: `${name}: na OpenSubtitles zatím žádné titulky`,
        missingBody: 'Vytvořte si vlastní během pár minut. Časování zůstane přesně jako v anglickém souboru.',
        unlistedTitle: `${name}: OpenSubtitles tento jazyk nenabízí`,
        errorTitle: 'OpenSubtitles se teď nepodařilo kontaktovat',
        errorBody: 'Anglický soubor si můžete přeložit i tak:',
      }
    : {
        heading: tr("Subtitles in your language"),
        sub: tr("Pick a language. We check OpenSubtitles for %1 and show the fastest way to get it.", media.title),
        yourLanguage: tr("Your language"),
        choose: tr("Choose a language…"),
        popular: tr("Popular"),
        all: tr("All languages"),
        onOs: tr("Already on OpenSubtitles:"),
        idle: [tr("Pick your language"), tr("We check OpenSubtitles"), tr("Open it at the source, or translate the English file free")],
        loading: tr("Checking OpenSubtitles for %1 subtitles…", name),
        availableTitle: tr("%1 subtitles are available", name),
        availableBody: tr("%1 on OpenSubtitles.", files),
        bestMatch: tr("Best match"),
        open: tr("Open %1 subtitles", name),
        instead: tr("Wrong version or timing off? Translate the English file instead"),
        englishHint: tr("Need another language? Choose it above and we check it for you."),
        machineTitle: tr("Only machine-translated %1 files exist", name),
        machineBody: tr("%1, none made by a person. Make a better one from the English file:", files),
        machineOpen: tr("Open them anyway"),
        missingTitle: tr("No %1 subtitles on OpenSubtitles yet", name),
        missingBody: tr("Make your own in about two minutes. The timing stays exactly as in the English file."),
        unlistedTitle: tr("OpenSubtitles has no %1 section", name),
        errorTitle: tr("We could not reach OpenSubtitles right now"),
        errorBody: tr("You can still translate the English file:"),
      }

  const external=useExternalCheck()
  const openSource = () => {
    if(availability?.best)external.open(availability.best.sourceUrl,language,'catalog',availability.best.publicId)
    analytics.catalogSourceOpened(media.slug, language)
  }
  const clickTranslate = () => analytics.catalogTranslateClicked(media.slug, language, status)

  const steps = englishSource && language !== 'en'
    ? <CatalogImport key={language} item={englishSource} media={media} locale={locale} target={language} />
    : <Button asChild><Link href={search} onClick={clickTranslate}><Search className="me-2 h-4 w-4" />{tr('Find Subtitles')}</Link></Button>

  const problemHeader = (title: string, body: string) => (
    <div className="flex gap-3 mb-4">
      <TriangleAlert className="h-6 w-6 shrink-0 text-amber-500 mt-0.5" />
      <div>
        <p className="text-lg font-semibold leading-snug">{title}</p>
        {body && <p className="text-sm text-muted-foreground mt-1">{body}</p>}
      </div>
    </div>
  )

  return (
    <section id="language-finder" aria-labelledby="language-finder-heading" className="rounded-2xl border bg-card shadow-sm overflow-hidden">
      <div className="sb-detail-selector">
        <h2 id="language-finder-heading">{tr('Subtitle language')}</h2>
        <div className="sb-picker">
          <MobileLanguagePicker label={t.yourLanguage} value={language} onChange={setLanguage} locale={locale}
            />
        </div>
        {chips.length > 0 && (
          <div className="sb-language-list">
            <span className="text-xs text-muted-foreground mr-1">{t.onOs}</span>
            {chips.map((chip) => (
              <button
                key={chip.code}
                type="button"
                onClick={() => setLanguage(chip.code)}
                aria-pressed={chip.code === language}
                className={`rounded-full border px-3 py-1 text-sm font-medium transition-colors ${chip.code === language ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:border-primary hover:text-primary'}`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="sb-availability" aria-live="polite">
        {status === 'idle' && (
          <ol className="grid gap-3 sm:grid-cols-3">
            {t.idle.map((text, index) => (
              <li key={text} className="flex items-center gap-3 rounded-xl bg-muted/40 p-3 text-sm">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground text-background text-sm font-bold">{index + 1}</span>
                <span className="font-medium">{text}</span>
              </li>
            ))}
          </ol>
        )}

        {status === 'loading' && (
          <div className="flex items-center gap-3 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin text-primary" />{t.loading}</div>
        )}

        {status === 'available' && availability && (
          <div>
            <div className="flex gap-3">
              <CheckCircle2 className="h-6 w-6 shrink-0 text-green-600 mt-0.5" />
              <div className="min-w-0">
                <p className="text-lg font-semibold leading-snug">{t.availableTitle}</p>
                <p className="text-sm text-muted-foreground mt-1">
                  {t.availableBody}
                  {availability.best && releaseLabel(availability.best.release, isCs ? 'cs' : 'en') && <span className="block truncate">{t.bestMatch}: {releaseLabel(availability.best.release, isCs ? 'cs' : 'en')}</span>}
                </p>
              </div>
            </div>
            <div className="sb-available-actions mt-4 flex flex-wrap items-center gap-3">
              {availability.best && (
                <Button asChild>
                  <a href={localPath(availability.best.sourceUrl)} target="_blank" rel="noopener noreferrer" onClick={openSource}><Download className="h-4 w-4" />{tr('Open on OpenSubtitles')}<ExternalLink className="h-3.5 w-3.5" /></a>
                </Button>
              )}
              {language === 'en' ? (
                <span className="text-sm text-muted-foreground">{t.englishHint}</span>
              ) : (
                steps
              )}
            </div>
          </div>
        )}

        {status === 'machine-only' && availability && (
          <div>
            {problemHeader(t.machineTitle, t.machineBody)}
            {steps}
            {availability.best && (
              <a href={localPath(availability.best.sourceUrl)} target="_blank" rel="noopener noreferrer" onClick={openSource} className="mt-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground hover:underline">{tr('Open on OpenSubtitles')}<ExternalLink className="h-3.5 w-3.5" /></a>
            )}
          </div>
        )}

        {status === 'missing' && (
          <div>
            {availability?.importOnly ? <>
              {problemHeader(tr('External download unavailable'), '')}
              <div className="flex flex-wrap items-center gap-3">
                {englishSource && language !== 'en' && steps}
                <Button asChild variant="outline"><Link href={localPath('/translate?manual=1&targetLanguage=' + language)}>
                  {tr('I have a subtitle file')}
                </Link></Button>
              </div>
            </> : <>
              {problemHeader(t.missingTitle, englishSource ? t.missingBody : '')}
              {steps}
            </>}
          </div>
        )}

        {status === 'unlisted' && (
          <div>
            {problemHeader(t.unlistedTitle, englishSource ? t.missingBody : '')}
            {steps}
          </div>
        )}

        {status === 'error' && (
          <div>
            {problemHeader(t.errorTitle, t.errorBody)}
            {steps}
          </div>
        )}
      </div>
      {(status === 'missing' || status === 'unlisted') && (!englishSource || availability?.importOnly) && <GenerationLink from="catalog" target={language}/>}
      {(status === 'available' || status === 'machine-only') && <GenerationLink from="catalog-results" target={language} series={media.type==='tv'}/>}
      {availability?.listed && availability.fetched && language && (
        <div className="sb-follow">
          <WatchTitle title={media.searchTitle} type={media.type} slug={media.slug} language={language} total={total} />
        </div>
      )}
      {external.widget}
    </section>
  )
}
