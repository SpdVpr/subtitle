'use client'

import { useEffect, useState } from 'react'
import { adminFetch } from '@/lib/admin-fetch'
import type { LiveSnapshot } from '@/lib/traffic/store'
import { countryName, duration, languageName } from './traffic-ui'

export const ACTIVITY: Record<string, string> = {
  translating: '⚙️ Právě překládá',
  translator: '📝 Na překladači',
  batch: '📚 Hromadný překlad',
  catalog_title: '🎬 Titulky k filmu / seriálu',
  catalog: '🗂️ Prochází katalog',
  search: '🔎 Hledá titulky',
  tool: '🛠️ Používá nástroj',
  video: '📺 Titulky k videu',
  editor: '✏️ Editor titulků',
  pricing: '💳 Ceník / nákup kreditů',
  paid: '✅ Právě zaplatil',
  auth: '🔑 Přihlášení / registrace',
  account: '👤 Ve svém účtu',
  guides: '📖 Čte návody',
  home: '🏠 Úvodní stránka',
  quiz_stream: '🎮 Kvízový stream',
  contact: '✉️ Kontakt / zpětná vazba',
  browsing: '🌐 Prohlíží web',
}

export const EVENT: Record<string, string> = {
  page_view: 'otevřel stránku',
  translator_open: 'otevřel překladač',
  translator_pause: 'skryl kartu překladače',
  translator_resume: 'vrátil se do překladače',
  translator_exit: 'opustil překladač',
  file_removed: 'odebral soubor z překladače',
  upload_error: 'soubor se nepodařilo otevřít',
  language_open: 'otevřel výběr jazyka',
  language_pick: 'vybral jazyk',
  language_dismiss: 'zavřel výběr bez volby',
  variant_change: 'změnil variantu jazyka',
  quality_change: 'změnil kvalitu překladu',
  signup_view: 'viděl registrační tlačítko',
  signup_click: 'klikl na registraci v překladači',
  signin_click: 'zvolil přihlášení v překladači',
  verify_view: 'viděl výzvu k ověření e-mailu',
  verify_click: 'pokračoval k ověření e-mailu',
  start_view: 'viděl tlačítko spuštění překladu',
  translator_nav: 'zvolil účet v záhlaví překladače',
  signup_form_start: 'začal vyplňovat registraci',
  signup_error: 'registrace se nezdařila',
  batch_ready: 'připravil dávku',
  batch_file_done: 'dokončil soubor v dávce',
  batch_file_fail: 'překlad souboru v dávce selhal',
  batch_download: 'stáhl soubor z dávky',
  quiz_view: 'viděl filmový kvíz',
  quiz_answer: 'odpověděl na filmový kvíz',
  quiz_next: 'vyžádal další otázku',
  quiz_click: 'klikl na odkaz UltiQuiz',
  anime_open: 'otevřel záložku Anime',
  anime_files: 'načetl přehled souborů anime',
  anime_download: 'klikl na stažení z Jimaku',
  pack_click: 'klikl na nákup balíčku',
  translate_intent: 'přišel na překladač',
  file_ready: 'připravil soubor k překladu',
  file_upload: 'nahrál soubor',
  translation_start: 'spustil překlad',
  translation_done: 'dokončil překlad',
  translation_fail: 'překlad selhal',
  download: 'stáhl překlad',
  batch_start: 'spustil hromadný překlad',
  search: 'hledal titulky',
  search_open: 'otevřel nalezené titulky',
  source_import: 'načítá titulky k překladu',
  locale_view: 'vidí nabídku jazyka webu', locale_accept: 'přijal nabídku jazyka webu',
  locale_dismiss: 'zavřel nabídku jazyka webu', locale_select: 'ručně změnil jazyk webu',
  os_target_open: 'vybírá cíl před načtením', os_target_pick: 'zvolil cíl před načtením', os_target_dismiss: 'zavřel výběr cíle',
  recovery_start: 'ověřuje stav překladu', recovery_done: 'obnovil hotový překlad', recovery_failed: 'nenašel hotový výsledek',
  recovery_unconfirmed: 'čeká na ověření výsledku',
  os_episode_start: 'spustil překlad načtené epizody',
  import_ready: 'načetl soubor k překladu',
  import_reused: 'pokračuje s rozpracovaným souborem',
  import_quota: 'narazil na limit načítání',
  import_failed: 'soubor se nepodařilo načíst',
  source_offer: 'zobrazila se nabídka překladu',
  archive_select: 'vybral titulky ze ZIPu',
  subtitle_share: 'předal titulky ke sdílení',
  subtitle_help: 'otevřel návod k použití titulků',
  catalog_check: 'zkontroloval jazyk titulků',
  catalog_open: 'otevřel titulky z katalogu',
  catalog_translate: 'klikl na Přeložit v katalogu',
  tool_use: 'použil nástroj',
  tool_export: 'exportoval z nástroje',
  video_tool: 'použil video nástroj',
  overlay_open: 'otevřel titulky přes video',
  signup_start: 'začal registraci',
  signup: 'zaregistroval se',
  email_verified: 'ověřil e-mail',
  login: 'přihlásil se',
  pricing_view: 'prohlíží ceník',
  checkout: 'šel k platbě',
  credit_shortfall: 'Na překlad chyběly kredity',
  pack_offer: 'Otevřeli nabídku kreditů v překladači',
  pack_selected: 'Vybrali balíček a pokračovali ke Stripe',
  checkout_error: 'Nepodařilo se otevřít platbu',
  payment_pending: 'Čekali přes 30 sekund na potvrzení platby',
  draft_resumed: 'Po platbě obnovili soubor',
  resumed_start: 'Po návratu spustili překlad',
  resumed_done: 'Po návratu dokončili překlad',
  next_file: 'Zvolili další soubor',
  next_episode: 'Vyhledali další epizodu',
  season_offer: 'Přešli na překlad série',
  title_follow: 'Začali sledovat titul',
  search_saved: 'Uložili hledání',
  saved_open: 'Vrátili se k uloženému titulu nebo hledání',
  purchase: 'zaplatil 🎉',
  feedback: 'poslal zpětnou vazbu',
}

const DEVICE: Record<string, string> = { mobile: '📱', tablet: '📲', desktop: '💻' }

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function doing(activity: string, detail: string | null): string {
  const label = ACTIVITY[activity] ?? activity
  if (!detail) return label
  if (activity === 'translating') return `${label} do: ${languageName(detail)}`
  if (activity === 'catalog_title') return `${detail.startsWith('tv/') ? '📺' : '🎬'} ${detail.replace(/^(movie|tv)\//, '')}`
  return `${label}: ${detail}`
}

/** One line of detail for an event in the feed. */
function eventDetail(type: string, path: string | null, props: Record<string, unknown>): string {
  const p = (key: string) => (props[key] === undefined || props[key] === null ? '' : String(props[key]))
  switch (type) {
    case 'page_view': return path ?? ''
    case 'quality_change': return p('model') + ' → ' + p('next')
    case 'language_pick': return languageName(p('code'))
    case 'quiz_click': return p('placement') + ' → ' + p('destination')
    case 'translator_exit':
    case 'signup_click':
    case 'signin_click': return p('step') + ' · ' + duration(Math.round(Number(props.ready_ms ?? props.ms ?? 0) / 1000))
    case 'translation_start': return `${languageName(p('from'))} → ${languageName(p('to'))}${p('kb') ? ` · ${p('kb')} kB` : ''}`
    case 'translation_done': return `→ ${languageName(p('to'))} · ${p('lines')} řádků · ${duration(Number(p('sec')))}${props.free ? ' · zdarma' : ''}`
    case 'translation_fail': return p('error')
    case 'download': return languageName(p('lang'))
    case 'search': return `${languageName(p('lang'))} · ${p('results')} výsledků`
    case 'catalog_check': return `${p('title')} · ${languageName(p('lang'))} · ${p('status')}`
    case 'catalog_open':
    case 'catalog_translate': return `${p('title')} · ${languageName(p('lang'))}`
    case 'tool_use':
    case 'tool_export': return p('tool')
    case 'checkout': return `${p('credits')} kreditů · $${p('price')}`
    case 'purchase': return `$${p('value')}`
    case 'signup':
    case 'signup_start':
    case 'login': return p('method')
    case 'translate_intent': return p('from')
    default: return ''
  }
}

export function TrafficLivePanel() {
  const [data, setData] = useState<LiveSnapshot | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    const load = () => {
      if (document.visibilityState === 'hidden') return
      adminFetch('/api/admin/traffic/live', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d: LiveSnapshot) => {
          if (!alive) return
          setData(d)
          setFailed(false)
        })
        .catch(() => { if (alive) setFailed(true) })
    }
    load()
    const id = setInterval(load, 20_000)
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  if (!data) {
    return failed
      ? <p className="rounded-xl border border-destructive/40 p-4 text-sm text-destructive">Živá data se nepodařilo načíst.</p>
      : <div className="h-40 animate-pulse rounded-xl border bg-card" />
  }
  const peak = Math.max(1, ...data.perMinute.map((p) => p.n))

  return (
    <section className="rounded-xl border bg-card p-4 sm:p-5" aria-live="polite">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <span className="relative flex h-2.5 w-2.5" aria-hidden>
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
          </span>
          Právě teď na webu
        </h2>
        <span className="text-xs text-muted-foreground">obnovuje se každých 20 s · {clock(data.now)}</span>
      </div>

      <div className="grid items-end gap-4 md:grid-cols-[auto_auto_minmax(0,1fr)]">
        <div>
          <div className="text-5xl font-bold tabular-nums leading-none">{data.active5}</div>
          <div className="mt-1 text-sm text-muted-foreground">lidí za posledních 5 min</div>
        </div>
        <div className="flex gap-4 text-sm md:flex-col md:gap-1">
          <span><b className="tabular-nums">{data.active2}</b> aktivních teď</span>
          <span><b className="tabular-nums">{data.active30}</b> za 30 min</span>
          <span><b className="tabular-nums">{data.today}</b> dnes</span>
        </div>
        <div className="flex h-16 items-end gap-px" title="Lidé na webu v každé minutě, posledních 60 minut">
          {data.perMinute.map((p) => (
            <span
              key={p.minute}
              className="flex-1 rounded-t-sm bg-emerald-500/70"
              style={{ height: `${p.n > 0 ? Math.max(6, (p.n / peak) * 100) : 2}%` }}
              title={`${clock(p.minute).slice(0, 5)}: ${p.n}`}
            />
          ))}
        </div>
      </div>

      {data.activities.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {data.activities.map((a) => (
            <span key={a.activity} className="rounded-full border bg-muted/40 px-3 py-1 text-sm">
              {ACTIVITY[a.activity] ?? a.activity} <b className="tabular-nums">{a.n}</b>
            </span>
          ))}
        </div>
      )}

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0">
          <h3 className="mb-2 text-sm font-semibold text-muted-foreground">Kdo tu je</h3>
          {data.visitors.length === 0 ? <p className="text-sm text-muted-foreground">Teď tu nikdo není.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="py-1 pr-3 font-medium">Odkud</th>
                    <th className="py-1 pr-3 font-medium">Co dělá</th>
                    <th className="py-1 pr-3 font-medium">Stránka</th>
                    <th className="py-1 pr-3 font-medium">Přišel z</th>
                    <th className="py-1 text-right font-medium">Na webu</th>
                  </tr>
                </thead>
                <tbody>
                  {data.visitors.map((v, i) => (
                    <tr key={i} className={`border-t ${v.idle > 120 ? 'opacity-50' : ''}`}>
                      <td className="whitespace-nowrap py-1.5 pr-3">{DEVICE[v.device ?? ''] ?? ''} {countryName(v.country)}{v.logged ? ' 👤' : ''}</td>
                      <td className="py-1.5 pr-3">{doing(v.activity, v.detail)}</td>
                      <td className="max-w-[16rem] truncate py-1.5 pr-3 font-mono text-xs" title={v.path ?? ''}>{v.path}</td>
                      <td className="py-1.5 pr-3">{v.ref ?? '–'}</td>
                      <td className="whitespace-nowrap py-1.5 text-right tabular-nums" title={`${v.pages} stránek`}>{duration(v.onSite)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="min-w-0">
          <h3 className="mb-2 text-sm font-semibold text-muted-foreground">Poslední dění</h3>
          {data.recent.length === 0 ? <p className="text-sm text-muted-foreground">Zatím nic.</p> : (
            <ul className="max-h-[26rem] space-y-1.5 overflow-y-auto pr-1 text-sm">
              {data.recent.map((e, i) => {
                const detail = eventDetail(e.type, e.path, e.props)
                return (
                  <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
                    <span className="tabular-nums text-muted-foreground">{clock(e.ts)}</span>
                    <span className="min-w-0">
                      <span className="text-muted-foreground">{countryName(e.country)}</span>{' '}
                      {EVENT[e.type] ?? e.type}{' '}
                      {detail && <span className={e.type === 'page_view' ? 'break-all font-mono text-xs' : 'font-medium'}>{detail}</span>}
                      {e.type === 'page_view' && e.ref ? <span className="text-muted-foreground"> z {e.ref}</span> : null}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}
