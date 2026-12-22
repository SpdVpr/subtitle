'use client'
import { languageName } from '@/i18n/site'
import { useSite } from '@/i18n/client'

import { useEffect, useState } from 'react'
import { Languages } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { SearchChoice } from '@/lib/opensubtitles-title-search'
import { matchingSources, sourceIdentity, sourceLanguages, sourceTitle, retainResolvedTitle, type SourceResult } from '@/lib/opensubtitles-source'
import { fromOpenSubtitlesLanguageCode, toOpenSubtitlesLanguageCodes } from '@/lib/subtitle-catalog-languages'
import { SUPPORTED_LANGUAGES } from '@/types/subtitle'
import { track } from '@/lib/traffic/client'
import { searchStep } from '@/lib/traffic/finder-client'
import { useAuth } from '@/hooks/useAuth'
import { SourceActions } from './source-actions'

type Props = { identity?:SearchChoice;finder?: string; locale: 'cs' | 'en'; language: string; search: string; showEnglish: () => void }

export function MissingSubtitles({ identity, finder, locale, language, search, showEnglish }: Props) {
  const { tr, localPath, uiLocale } = useSite()

  const {user,loading} = useAuth()
  const cs = locale === 'cs'
  const [results, setResults] = useState<SourceResult[]>([])
  const [state, setState] = useState<'loading' | 'done' | 'error'>('loading')
  const [choice, setChoice] = useState('')
  const [attempt,setAttempt]=useState(0)
  const query = new URLSearchParams(search).get('query') || ''
  const heading = identity ? identity.title+(identity.year?' ('+identity.year+')':'') : query
  const label = (code: string) => {
    const lang = SUPPORTED_LANGUAGES.find(l => l.code === fromOpenSubtitlesLanguageCode(code).code)
    return lang ? languageName(lang.code, uiLocale, lang.name) : code.toUpperCase()
  }
  useEffect(() => {
    const controller = new AbortController()
    async function lookup() {
      let params = sourceIdentity(search,identity)
      setState('loading')
      setResults([])
      setChoice('')
      let failed=false
      const excluded = toOpenSubtitlesLanguageCodes(language)
      // Only metadata here. A file request consumes the provider's daily quota.
      const candidates = sourceLanguages(excluded,identity?.sources)
      for (const candidate of candidates) {
        params.set('languages', candidate)
        const response = await fetch('/api/opensubtitles/search?' + params, { signal: controller.signal }).catch(()=>null)
        if (controller.signal.aborted) return
        if (!response?.ok) {
          failed=true
          if (!response || response.status===429 || response.status===401 || response.status===403) break
          continue
        }
        const data = await response.json()
        if (controller.signal.aborted) return
        retainResolvedTitle(params, data.query)
        // Languages without a native provider filter skip the initial lookup.
        // In that case the first source response can resolve an original title.
        if (!identity && data.identity && !params.has('imdb_id') && !params.has('parent_imdb_id')) {
          params=sourceIdentity(params.toString(),data.identity)
          for(const hint of sourceLanguages(excluded,data.identity.sources)) {
            if(!candidates.includes(hint)) candidates.push(hint)
          }
        }
        if (data.incomplete) failed=true
        const matches = matchingSources(data.data, params, excluded).filter(item=>fromOpenSubtitlesLanguageCode(item.attributes.language).code!==language)
        if (!matches.length) continue
        const first = matches[0]
        setResults(matches)
        // A series requires an explicit episode choice, as do ambiguous movie years.
        const id = first.attributes.feature_details.imdb_id
        if (matches.every(item => (item.attributes.feature_details.feature_type === 'Movie' || params.has('episode_number'))
          && sourceTitle(item) === sourceTitle(first) && (!id || id === item.attributes.feature_details.imdb_id))) setChoice(first.id)
        setState('done')
        searchStep(finder,'offer')
        track('source_offer', { to: language, status: 'found', count: matches.length })
        return
      }
      if (failed) throw Error('Lookup failed')
      setState('done')
      track('source_offer', { to: language, status: 'empty' })
    }
    lookup().catch(() => {
      if (!controller.signal.aborted) {
        setState('error')
        track('source_offer', { to: language, status: 'error' })
      }
    })
    return () => controller.abort()
  }, [search, language, finder, identity, attempt])

  const selected = results.find(item => item.id === choice)
  const oneTitle = selected && results.every(r=>sourceTitle(r)===sourceTitle(selected))
  const manual = new URLSearchParams({ from: 'subtitle-search-missing', targetLanguage: language, title: query, manual: '1' })
  return (
    <section className="sb-missing my-6 space-y-3 rounded-2xl border bg-card p-4 sm:p-6">
      <h3 className="flex items-start gap-2 text-lg font-semibold [overflow-wrap:anywhere]">
        <Languages className="mt-1 h-5 w-5 shrink-0 text-primary" />
        <bdi>{selected ? sourceTitle(selected) : heading}</bdi>
      </h3>
      <div role="status" className="text-sm">
        {state === 'loading' ? (cs ? 'Hledám dostupný zdroj překladu…' : tr("Looking for a matching source…"))
          : state === 'error' ? (cs ? 'Dostupnost dalších verzí se nepodařilo ověřit.' : tr("Could not check other releases right now."))
          : !results.length ? (cs ? 'Nenašli jsme přesnou shodu. Zkontrolujte název a rok nebo vyberte vlastní soubor.' : tr("No exact match found. Check the title and year or use your own file."))
          : selected ? tr('No matching release in %1. Translate from %2 and keep the original timing.',label(language),label(selected.attributes.language))
          : tr('Choose the exact film or episode to translate into %1.',label(language))}
        {state==='error' && <button className="ms-2 min-h-11 underline" onClick={()=>setAttempt(n=>n+1)}>{tr('Retry')}</button>}
        {!!results.length && !user && !loading && <strong className="mt-1 block">{tr('5-minute sample · Standard or Premium · No card needed')}</strong>}
      </div>
      {results.length > 0 && (
        <label className="block text-sm font-medium">
          {cs ? 'Zdrojové titulky' : tr("Source subtitles")}
          <select className="mt-1 block min-h-11 w-full min-w-0 max-w-full rounded-md border bg-background px-2 text-base sm:text-sm"
            value={choice} onChange={event => setChoice(event.target.value)}>
            {!choice && <option value="">{cs ? 'Vyberte titul nebo díl' : tr("Select a title or episode")}</option>}
            {results.map(item => <option key={item.id} value={item.id}>
              {!oneTitle && sourceTitle(item) + ' · '}{label(item.attributes.language)} · {item.attributes.release || item.id}
            </option>)}
          </select>
          {selected?.attributes.release && <bdi className="mt-1 block text-xs font-normal text-muted-foreground [overflow-wrap:anywhere] sm:hidden">{selected.attributes.release}</bdi>}
        </label>
      )}
      {selected && <SourceActions key={selected.id} attributes={selected.attributes} title={sourceTitle(selected)}
        locale={locale} target={language} missing finder={finder}
        actionText={cs ? 'Vytvořit titulky · ' + label(language) : tr('Create %1 subtitles',label(language))} />}
      <div className="flex flex-wrap gap-3 text-sm">
        {language !== 'en' && new URLSearchParams(search).get('languages') !== 'en' && <Button variant="link" className="h-auto min-h-11 p-0" onClick={showEnglish}>
          {cs ? 'Procházet anglické titulky' : tr("Browse English subtitles")}
        </Button>}
        <a className="inline-flex min-h-11 items-center underline underline-offset-4"
          onClick={()=>{track('missing_file',{to:language});searchStep(finder,'own_file')}} href={localPath((cs ? '/cs' : '') + '/translate?' + manual)}>
          {cs ? 'Mám vlastní soubor' : tr("I have a subtitle file")}
        </a>
      </div>
    </section>
  )
}
