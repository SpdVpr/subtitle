'use client'

import {CheckoutPanel} from './checkout-report'
import { useEffect, useState } from 'react'
import { adminFetch } from '@/lib/admin-fetch'
import { OPT_OUT_KEY, isOptedOut } from '@/lib/traffic/client'
import type { Conv, TrafficDay } from '@/lib/traffic/core'
import type { TrafficStats } from '@/lib/traffic/store'
import { AccountOutcomes, ConversionPaths, PerformanceTable } from './traffic-outcomes'
import { SearchAnalytics } from './search-analytics'
import { ImportMonitor } from './import-monitor'
import { TrafficLivePanel } from './traffic-live-panel'
import { GenerationAnalytics } from './generation-analytics'
import {
  BarChart, Empty, InlineBar, Kpi, Panel, ShareList,
  countryName, dayLabel, duration, fmt, languageName, pct,
} from './traffic-ui'

const RANGES = [1, 7, 30, 90, 365]
const OTHER = '(ostatní)'
const DEVICE: Record<string, string> = { mobile: '📱 Mobil', tablet: '📲 Tablet', desktop: '💻 Počítač' }
const STATUS: Record<string, string> = {
  available: 'titulky v jazyce existují',
  'machine-only': 'jen strojové',
  missing: 'nejsou',
  unlisted: 'titul není na OpenSubtitles',
  error: 'chyba kontroly',
}
const googleIssueName = (value:string) => {
  const names:Record<string,string> = {
    login:'Přihlášení',register:'Registrace',record:'Záznam registrace',popup:'Okno Google',init:'Inicializace',check:'Kontrola účtu',
    profile:'Profil',legacy:'Starší měření',denied:'Zamítnuto',permissions:'Oprávnění',failed:'Blíže neurčeno',
    cancelled:'Zavření nebo zrušení',blocked:'Blokované okno',unsupported:'Nepodporovaný prohlížeč',storage:'Úložiště',
    throttled:'Časté pokusy',unavailable:'Nedostupnost',account:'Jiný způsob přihlášení',network:'Spojení',configuration:'Nastavení služby',
  }
  return [...new Set(value.split('/').map(k=>names[k] || k))].join(' · ')
}
const FEATURES: Array<[string, string]> = [
  ['os_manual_open','Otevření OpenSubtitles při omezení'],
  ['os_manual_ready','Náhradní soubor připravený u výsledku'],
  ['os_manual_done','Dokončený překlad náhradního souboru'],
  ['verify_restore','Obnovení souboru při návratu v jiné kartě'],
  ['verify_restore_miss','Chybějící nebo nedostupná záloha po návratu'],
  ['verify_same_tab','Soubor při návratu zůstal v kartě'],
  ['verify_no_session','Návrat k souboru bez přihlášení v prohlížeči'],
  ['google_login_start','Přihlášení přes Google zahájeno'],
  ['google_login_error','Chyba nebo zrušení při přihlášení přes Google'],
  ['google_email_fallback','Po potížích s Googlem zvolili e-mail'],
  ['rating_view', 'Hodnocení: zobrazení výzvy'],
  ['rating_saved', 'Hodnocení: uložené hvězdičky'],
  ['rating_reason', 'Hodnocení: výběr důvodu'],
  ['rating_comment', 'Hodnocení: odeslaný komentář'],
  ['generation_offer', 'Přepis ze zvuku: nabídka ve vyhledávání a katalogu'],
  ['generation_click', 'Přepis ze zvuku: proklik z nabídky'],
  ['generation_ready', 'Přepis ze zvuku: soubor připraven'],
  ['generation_preview', 'Přepis ze zvuku: spuštění ukázky'],
  ['generation_sample_done', 'Přepis ze zvuku: dokončená ukázka'],
  ['generation_start', 'Přepis ze zvuku: spuštění nebo pokračování'],
  ['generation_done', 'Přepis ze zvuku: dokončeno'],
  ['generation_download', 'Přepis ze zvuku: stažení SRT včetně ukázek'],
  ['generation_store', 'Přepis ze zvuku: otevření nákupu kreditů'],
  ['generation_translate', 'Přepis ze zvuku: předání SRT do překladače'],
  ['generation_translated', 'Přepis ze zvuku: automatický překlad dokončen'],
  ['generation_error', 'Přepis ze zvuku: chyba'],
  ['catalog_check', 'Katalog: kontrola jazyka titulků (automaticky)'],
  ['catalog_open', 'Katalog: otevřeli titulky ke stažení'],
  ['catalog_translate', 'Katalog: klikli na „Přeložit“'],
  ['search', 'Vyhledávání titulků'],
  ['search_open', 'Otevřeli nalezené titulky'],
  ['source_offer', 'Nabídka překladu při chybějících titulcích'],
  ['os_target_open', 'Otevřeli jazyky před načtením'],
  ['os_target_pick', 'Vybrali jazyk před načtením'],
  ['os_target_dismiss', 'Zavřeli výběr bez načtení'],
  ['source_import', 'Pokus o přímé načtení titulků včetně Anime'],
  ['import_ready', 'Přímé načtení dokončeno'],
  ['import_reused', 'Použit rozpracovaný soubor bez nového stažení'],
  ['import_quota', 'Načtení zastavil limit'],
  ['import_failed', 'Jiná chyba přímého načtení'],
  ['archive_select', 'Vybrali titulky ze ZIPu'],
  ['subtitle_share', 'Sdíleli titulky'],
  ['subtitle_help', 'Otevřeli návod k použití titulků'],
  ['translate_intent', 'Otevřeli překladač'],
  ['file_ready', 'Soubor připravený k překladu'],
  ['file_upload', 'Nahráli soubor do překladače'],
  ['translation_start', 'Spustili překlad'],
  ['translation_done', 'Dokončený překlad'],
  ['upload_error', 'Problém s nahráním nebo obnovením souboru'],
  ['recovery_start', 'Kontrola překladu po přerušení'],
  ['recovery_done', 'Obnovili dokončený překlad'],
  ['recovery_failed', 'Překlad se nepodařilo obnovit'],
  ['recovery_unconfirmed', 'Výsledek zatím nelze potvrdit'],
  ['locale_view', 'Viděli nabídku jazyka webu'],
  ['locale_accept', 'Přijali navržený jazyk webu'],
  ['locale_dismiss', 'Zavřeli nabídku jazyka webu'],
  ['locale_select', 'Změnili jazyk webu ručně'],
  ['signup_view', 'Viděli registraci v překladači'],
  ['signup_click', 'Klikli na registraci v překladači'],
  ['translation_fail', 'Překlad selhal'],
  ['download', 'Stáhli přeložený soubor'],
  ['batch_start', 'Hromadný překlad'],
  ['tool_use', 'Nástroje: načetli soubor'],
  ['tool_export', 'Nástroje: stáhli výsledek'],
  ['video_tool', 'Video nástroje'],
  ['overlay_open', 'Titulky přes video (okno)'],
  ['signup_start', 'Začali registraci'],
  ['signup', 'Zaregistrovali se'],
  ['email_verified', 'Ověřili e-mail'],
  ['login', 'Přihlásili se'],
  ['pricing_view', 'Viděli ceník'],
  ['checkout', 'Šli k platbě'],
  ['purchase', 'Zaplatili'],
  ['purchase_visible','Nákupní tlačítko viditelné alespoň sekundu u souboru'],
  ['credit_shortfall', 'Na překlad chyběly kredity'],
  ['pack_offer', 'Otevřeli nabídku kreditů v překladači'],
  ['pack_selected', 'Vybrali balíček a pokračovali ke Stripe'],
  ['checkout_error', 'Nepodařilo se otevřít platbu'],
  ['payment_pending', 'Čekali přes 30 sekund na potvrzení platby'],
  ['draft_resumed', 'Po platbě obnovili soubor'],
  ['resumed_start', 'Po návratu spustili překlad'],
  ['resumed_done', 'Po návratu dokončili překlad'],
  ['next_file', 'Zvolili další soubor'],
  ['next_episode', 'Vyhledali další epizodu'],
  ['season_offer', 'Přešli na překlad série'],
  ['title_follow', 'Začali sledovat titul'],
  ['search_saved', 'Uložili hledání'],
  ['saved_open', 'Vrátili se k uloženému titulu nebo hledání'],
  ['feedback', 'Poslali zpětnou vazbu'],
]

const entries = (record: Record<string, number> | undefined) =>
  Object.entries(record ?? {}).sort((a, b) => (a[0] === OTHER ? 1 : b[0] === OTHER ? -1 : b[1] - a[1]))
const shares = (record: Record<string, number> | undefined, label: (key: string) => string = (k) => k) =>
  entries(record).map(([key, value]) => ({ label: label(key), value }))
const convRows = (record: Record<string, Conv> | undefined) =>
  Object.entries(record ?? {}).sort((a, b) => (a[0] === OTHER ? 1 : b[0] === OTHER ? -1 : b[1].v - a[1].v))
const sourceLabel = (key: string) => (key === '(direct)' ? 'Přímo / neznámo' : key.startsWith('utm:') ? `kampaň ${key.slice(4)}` : key)

export function TrafficDashboard() {
  const [days, setDays] = useState(30)
  const [stats, setStats] = useState<TrafficStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [optedOut, setOptedOut] = useState(false)
  const [reload, setReload] = useState(0)

  useEffect(() => { setOptedOut(isOptedOut()) }, [])

  useEffect(() => {
    let alive = true
    setBusy(true)
    setError(null)
    adminFetch(`/api/admin/traffic?days=${days}`, { cache: 'no-store' })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(body.error ?? `http_${response.status}`)
        return body as TrafficStats
      })
      .then((data) => { if (alive) setStats(data) })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : 'error') })
      .finally(() => { if (alive) setBusy(false) })
    return () => { alive = false }
  }, [days, reload])

  // Past days the server had no time to summarise in one go: fetch again to catch up.
  useEffect(() => {
    if (!stats?.pending) return
    const id = setTimeout(() => setReload((n) => n + 1), 1500)
    return () => clearTimeout(id)
  }, [stats])

  const toggleOptOut = () => {
    try {
      if (optedOut) localStorage.removeItem(OPT_OUT_KEY)
      else localStorage.setItem(OPT_OUT_KEY, '1')
    } catch {
      // private mode
    }
    setOptedOut(!optedOut)
  }

  const t: TrafficDay | undefined = stats?.totals
  const daily = stats?.daily ?? []
  const labels = daily.map((d) => dayLabel(d.day))
  const series = (key: keyof (typeof daily)[number]) => daily.map((d) => Number(d[key]) || 0)
  const measuredDays = stats?.trackingSince
    ? Math.max(1, daily.filter((d) => d.day >= stats.trackingSince!).length)
    : 1
  const u = (type: string) => t?.uniq?.[type] ?? 0
  const c = (type: string) => t?.counts?.[type] ?? 0
  const visitors = t?.visitors ?? 0
  const signups = t?.db ? t.db.signups : c('signup')
  const purchases = t?.db ? t.db.purchases : c('purchase')

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold">📈 Návštěvnost a co lidé na webu dělají</h2>
          <p className="text-sm text-muted-foreground">
            {stats ? `${dayLabel(stats.from)} až ${dayLabel(stats.to)}` : '…'}
            {stats?.trackingSince
              ? ` · měření všech návštěvníků od ${dayLabel(stats.trackingSince)}${stats.trackingSince.slice(0, 4) !== stats.to.slice(0, 4) ? ` ${stats.trackingSince.slice(0, 4)}` : ''}`
              : ' · měření se právě spouští, data se objeví s prvními návštěvami'}
            {busy && stats ? ' · načítám…' : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border p-0.5" role="radiogroup" aria-label="Období">
            {RANGES.map((range) => (
              <button
                key={range}
                type="button"
                role="radio"
                aria-checked={days === range}
                onClick={() => setDays(range)}
                className={`rounded-md px-3 py-1 text-sm ${days === range ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              >
                {range === 1 ? 'Dnes' : range === 365 ? 'Rok' : `${range} dní`}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={toggleOptOut}
            title="Tvoje vlastní návštěvy se do statistik nepočítají"
            className={`rounded-lg border px-3 py-1.5 text-sm ${optedOut ? 'border-emerald-500/50 text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground hover:text-foreground'}`}
          >
            {optedOut ? '✓ Tento prohlížeč se neměří' : 'Neměřit tento prohlížeč'}
          </button>
        </div>
      </div>

      <TrafficLivePanel />
      {t && <CheckoutPanel/>}
      {t?.generation && <GenerationAnalytics report={t.generation} />}
      <SearchAnalytics />
      <ImportMonitor />
      <AccountOutcomes />

      {error && <p className="rounded-xl border border-destructive/40 p-4 text-sm text-destructive">Statistiky se nepodařilo načíst ({error}).</p>}
      {busy && !stats && <div className="h-64 animate-pulse rounded-xl border bg-card" />}
      {stats?.pending ? <p className="text-sm text-muted-foreground">Dopočítávám souhrny {stats.pending} starších dní…</p> : null}

      {stats && t && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Denní ID návštěvníků" value={fmt(visitors)} hint={`Ø ${fmt(Math.round(visitors / measuredDays))} denně · ${fmt(t.logged)} přihlášených`} />
            <Kpi label="Zobrazení stránek" value={fmt(t.pageViews)} hint={visitors ? `Ø ${(t.pageViews / visitors).toFixed(1).replace('.', ',')} na návštěvníka` : ''} />
            <Kpi label="Čas na webu" value={visitors ? duration(t.activeSec / visitors) : '–'} hint={`průměr · déle než 30 s: ${pct(t.engaged, visitors)}`} />
            <Kpi label="Odešli hned" value={pct(t.bounced, visitors)} hint="1 stránka a méně než 10 s" />
            <Kpi label="Něco vyzkoušeli" value={fmt(t.acted)} hint={`${pct(t.acted, visitors)} návštěvníků (hledání, nástroj, překlad…)`} />
            <Kpi label="Spustili překlad" value={fmt(u('translation_start'))} hint={`${pct(u('translation_start'), visitors)} návštěvníků · ${fmt(t.db?.jobsDone ?? c('translation_done'))} hotových překladů`} />
            <Kpi label="Registrace" value={fmt(signups)} hint={`${pct(signups, visitors)} návštěvníků`} />
            <Kpi label="Nákupy" value={fmt(purchases)} hint={t.db ? `$${fmt(t.db.revenue)} · ${fmt(t.db.buyers)} kupujících v součtu po dnech` : ''} />
          </section>

          <section className="grid gap-3 lg:grid-cols-2">
            <BarChart title="Návštěvníci za den" labels={labels} values={series('visitors')} tone="blue" />
            <BarChart title="Zobrazení stránek za den" labels={labels} values={series('pageViews')} tone="violet" />
            <BarChart title="Lidé, kteří něco vyzkoušeli" labels={labels} values={series('acted')} tone="amber" />
            <BarChart title="Ø čas na webu (s)" labels={labels} values={series('activeAvg')} tone="violet" average format={(n) => duration(n)} />
            <BarChart title="Lidé, kteří spustili překlad" labels={labels} values={series('translators')} tone="amber" />
            <BarChart title="Dokončené překlady" labels={labels} values={series('translations')} tone="green" />
            <BarChart title="Registrace za den" labels={labels} values={series('signups')} tone="green" />
            <BarChart title="Nákupy za den" labels={labels} values={series('purchases')} tone="rose" />
          </section>

          <ConversionPaths journeys={t.journeys} />
          <PerformanceTable performance={t.performance} />
          <Panel title="Registrace a přihlášení" note="Samostatné počty denních ID bez ohledu na pořadí">
            <div className="grid gap-3 text-sm sm:grid-cols-3">
              <span>Začali registraci · {fmt(u('signup_start'))}</span>
              <span>Zaregistrovali se · {fmt(u('signup'))}</span>
              <span>Ověřili e-mail · {fmt(u('email_verified'))}</span>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Nové účty podle databáze · {fmt(t.db?.signups)} · přihlášení {fmt(c('login'))}×
              {entries(t.signupMethods).map(([k, v]) => ' · ' + k + ' ' + fmt(v))}
            </p>
            {!!Object.keys(t.restoreIssues??{}).length && <details className="mt-4 border-t pt-2">
              <summary className="cursor-pointer py-2 text-sm font-medium">Obnova souboru po návratu podle zařízení</summary>
              <table className="w-full text-right text-sm tabular-nums">
                <thead><tr><th className="text-start">Důvod neúspěšné obnovy</th><th>Mobil</th><th>Ostatní</th></tr></thead>
                <tbody>{[
                  ['expired','Vypršela platnost zálohy'],['replaced','V kartě je vybraný jiný soubor'],
                  ['storage','Nedostupné úložiště'],['owner','Účet nebo zálohu nelze ověřit'],
                  ['unreadable','Nečitelný soubor'],['missing','Soubor ani záloha nenalezeny'],['other','Jiná příčina'],
                ].map(([key,label])=><tr key={key} className="border-t"><th className="py-1 text-start font-normal">{label}</th>
                  <td>{fmt(t.restoreIssues?.[key+'/mobile']??0)}</td><td>{fmt(t.restoreIssues?.[key+'/other']??0)}</td></tr>)}</tbody>
              </table>
              <p className="mt-2 text-xs text-muted-foreground">Počítáme pokusy. Pokud prohlížeč data už smazal, starší odkaz a prázdné úložiště nelze zpětně rozlišit.</p>
            </details>}
            {!!Object.keys(t.googleIssues??{}).length && <details className="mt-4 border-t pt-2">
              <summary className="cursor-pointer py-2 text-sm font-medium">Google · chyby a zrušené pokusy</summary>
              <ShareList rows={shares(t.googleIssues || {},googleIssueName)} limit={24}/>
              <p className="text-xs text-muted-foreground">Počítáme jednotlivé události. Jeden člověk může zkusit registraci vícekrát. Chyba zápisu po přihlášení nemusí znamenat neúspěšné přihlášení.</p>
            </details>}
          </Panel>
          <Panel title="Pokračování po stažení překladu zdarma" note="Od zavedení měření">
            <FeatureTable counts={t.counts} uniq={t.uniq} features={[
              ['continue_view','Zobrazila se možnost pokračovat'],['continue_browse','Otevřeli výběr souboru'],
              ['continue_selected','Vybrali soubor'],['continue_cancel','Potvrdili zrušení výběru v prohlížeči'],
              ['continue_media','Vybrali zvuk nebo video'],['continue_archive','Vybírali uvnitř ZIPu'],['continue_invalid','Soubor se nepodařilo načíst'],
              ['continue_visible','Viděli tlačítko nákupu alespoň sekundu'],['continue_episode','Vyhledali další epizodu'],['continue_prices','Prohlédli si balíčky u výsledku'],
              ['continue_ready','Připravili další soubor'],['continue_search','Přešli na vyhledávání'],
              ['continue_cost','Viděli nabídku kreditů k dalšímu souboru'],['continue_pack','Zvolili doporučený balíček'],
            ]}/>
            <p className="mt-2 text-xs text-muted-foreground">Zrušení hlásí podporované prohlížeče. Viditelnost vyžaduje alespoň polovinu tlačítka a nezakrytý střed. Volba balíčku neznamená zaplacení. Dokončené nákupy a překlady za kredity jsou v porovnání účtů a tržeb.</p>
          </Panel>

          <Panel title="🌐 Odkud lidé chodí a co pak udělají" note="Zdroj první stránky dne">
            <ConvTable rows={convRows(t.sources)} label={sourceLabel} />
          </Panel>

          <Panel title="🚪 Vstupní stránky" note="První stránka dne; tituly katalogu jsou sloučené">
            <ConvTable rows={convRows(t.landings)} label={(k) => k} mono />
          </Panel>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="🧭 Co lidé na webu dělají" note="Události · unikátní lidé">
              <FeatureTable counts={t.counts} uniq={t.uniq} />
            </Panel>
            <div className="space-y-4">
              <Panel title="🎬 Nejnavštěvovanější tituly katalogu" note="Zobrazení stránky titulu">
                <ShareList rows={shares(t.titles, (k) => k.replace(/^movie\//, '🎬 ').replace(/^tv\//, '📺 '))} limit={15} />
              </Panel>
              <Panel title="🕳️ Titulky, které lidem chybí" note="Katalog nenašel titulky v jazyce návštěvníka (nebo jen strojové)">
                <ShareList rows={shares(t.catalogMissing, (k) => {
                  const [title, lang] = k.split(' · ')
                  return k === OTHER ? k : `${title.replace(/^(movie|tv)\//, '')} · ${languageName(lang)}`
                })} limit={15} />
                {Object.keys(t.catalogStatus ?? {}).length > 0 && (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Výsledky kontrol: {entries(t.catalogStatus).map(([k, v]) => `${STATUS[k] ?? k} ${fmt(v)}`).join(' · ')}
                  </p>
                )}
              </Panel>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="🌍 Do jakých jazyků překládají" note="Spuštěné překlady">
              <ShareList rows={shares(t.targets, languageName)} />
            </Panel>
            <Panel title="🔎 Hledání titulků podle jazyka" note={c('search') ? `${pct(t.searchEmpty, c('search'))} hledání bez výsledku` : undefined}>
              <ShareList rows={shares(t.searchLangs, languageName)} />
            </Panel>
            <Panel title="🛠️ Nástroje" note="Načtený soubor v nástroji">
              <ShareList rows={shares(t.tools)} />
            </Panel>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="⏱️ Jak dlouho zůstávají" note="Aktivní čas s viditelnou stránkou">
              <ShareList rows={['0–10 s', '10–30 s', '30 s–2 min', '2–5 min', '5–15 min', '15+ min'].map((k) => ({ label: k, value: t.activeBuckets?.[k] ?? 0 })).filter((r) => r.value > 0)} />
            </Panel>
            <Panel title="📱 Zařízení a jazyk webu">
              <ShareList rows={shares(t.devices, (k) => DEVICE[k] ?? k)} />
              <div className="h-4" />
              <ShareList rows={shares(t.langs, (k) => (k === 'cs' ? 'Česká verze webu' : k === 'en' ? 'Anglická verze webu' : k === 'pt-br' ? 'Brazilská portugalština' : languageName(k)))} />
            </Panel>
            <Panel title="🗣️ Jazyk prohlížeče" note="Jakou řečí mluví návštěvníci">
              <ShareList rows={shares(t.blangs, languageName)} />
            </Panel>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="🗺️ Země">
              <ShareList rows={shares(t.countries, countryName)} limit={15} />
            </Panel>
            <div className="lg:col-span-2">
              <BarChart title="🕐 Během dne: zobrazení stránek podle hodiny (Praha)" labels={Array.from({ length: 24 }, (_, h) => `${h}:00`)} values={(t.hours ?? []).map(Number)} tone="blue" />
            </div>
          </div>

          <Panel title="📄 Nejnavštěvovanější stránky" note="Tituly katalogu sloučené do jednoho řádku">
            {Object.keys(t.pages ?? {}).length === 0 ? <Empty /> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr><th className="py-1 pr-3 font-medium">Stránka</th><th className="py-1 pr-3 text-right font-medium">Zobrazení</th><th className="py-1 text-right font-medium">Návštěvníci</th></tr>
                  </thead>
                  <tbody>
                    {Object.entries(t.pages).sort((a, b) => (a[0] === OTHER ? 1 : b[0] === OTHER ? -1 : b[1].n - a[1].n)).slice(0, 30).map(([page, stat], _i, all) => (
                      <tr key={page} className="border-t">
                        <td className="max-w-[28rem] truncate py-1.5 pr-3 font-mono text-xs" title={page}>{page}</td>
                        <td className="whitespace-nowrap py-1.5 pr-3 text-right tabular-nums"><InlineBar value={stat.n} max={all[0]?.[1].n ?? 1} />{fmt(stat.n)}</td>
                        <td className="py-1.5 text-right tabular-nums">{fmt(stat.v)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          {Object.keys(t.failReasons ?? {}).length > 0 && (
            <Panel title="❌ Proč překlady selhaly" note="Chybová hláška v prohlížeči">
              <ShareList rows={shares(t.failReasons)} />
            </Panel>
          )}

          <p className="text-xs text-muted-foreground">
            Měření je bez cookies a běží i bez souhlasu s cookies (na rozdíl od Google Analytics): návštěvník se pozná jen podle otisku,
            který se každý den mění, takže „návštěvníci“ jsou unikátní lidé za den a v delším období se sčítají. Roboti, stránky /admin
            a lokální vývoj se nepočítají. Registrace a nákupy v KPI jsou z databáze, ostatní z událostí v prohlížeči.
          </p>
        </>
      )}
    </div>
  )
}

function ConvTable({ rows, label, mono = false }: { rows: Array<[string, Conv]>; label: (key: string) => string; mono?: boolean }) {
  if (rows.length === 0) return <Empty />
  const max = Math.max(1, ...rows.map(([, r]) => r.v))
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            <th className="py-1 pr-3 font-medium">{mono ? 'Stránka' : 'Zdroj'}</th>
            <th className="py-1 pr-3 text-right font-medium">Návštěvníci</th>
            <th className="py-1 pr-3 text-right font-medium">Něco vyzkoušeli</th>
            <th className="py-1 pr-3 text-right font-medium">Spustili překlad</th>
            <th className="py-1 text-right font-medium">Registrace</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 20).map(([key, r]) => (
            <tr key={key} className="border-t">
              <td className={`max-w-[24rem] truncate py-1.5 pr-3 ${mono ? 'font-mono text-xs' : ''}`} title={key}>{label(key)}</td>
              <td className="whitespace-nowrap py-1.5 pr-3 text-right tabular-nums"><InlineBar value={r.v} max={max} />{fmt(r.v)}</td>
              <td className="whitespace-nowrap py-1.5 pr-3 text-right tabular-nums">{fmt(r.act)} <small className="text-muted-foreground">{pct(r.act, r.v)}</small></td>
              <td className="whitespace-nowrap py-1.5 pr-3 text-right tabular-nums">{fmt(r.tr)} <small className="text-muted-foreground">{pct(r.tr, r.v)}</small></td>
              <td className="whitespace-nowrap py-1.5 text-right tabular-nums">{fmt(r.su)} <small className="text-muted-foreground">{pct(r.su, r.v)}</small></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function FeatureTable({ counts, uniq, features=FEATURES }: { counts: Record<string, number>; uniq: Record<string, number>; features?:Array<[string,string]> }) {
  const rows = features.filter(([type]) => (counts?.[type] ?? 0) > 0)
  if (rows.length === 0) return <Empty>Zatím žádné akce, objeví se s prvními návštěvníky.</Empty>
  const max = Math.max(1, ...rows.map(([type]) => uniq?.[type] ?? 0))
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-muted-foreground">
        <tr><th className="py-1 pr-3 font-medium">Akce</th><th className="py-1 pr-3 text-right font-medium">Lidí</th><th className="py-1 text-right font-medium">Celkem</th></tr>
      </thead>
      <tbody>
        {rows.map(([type, label]) => (
          <tr key={type} className="border-t">
            <td className="py-1.5 pr-3">{label}</td>
            <td className="whitespace-nowrap py-1.5 pr-3 text-right tabular-nums"><InlineBar value={uniq?.[type] ?? 0} max={max} />{fmt(uniq?.[type] ?? 0)}</td>
            <td className="py-1.5 text-right tabular-nums">{fmt(counts[type])}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
