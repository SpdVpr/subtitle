'use client'

import { useEffect, useState } from 'react'
import { adminFetch } from '@/lib/admin-fetch'
import type { ImportReport } from '@/lib/traffic/import-report'
import { fmt, pct, Panel } from './traffic-ui'

const when = (ms: number) => new Date(ms).toLocaleString('cs-CZ', {
  timeZone: 'Europe/Prague', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit',
})

export function ImportMonitor() {
  const [hours, setHours] = useState(24)
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState('')
  const [report, setReport] = useState<ImportReport>()
  useEffect(() => {
    let alive = true
    setReport(undefined)
    setError('')
    adminFetch('/api/admin/traffic/imports?hours=' + hours, { cache: 'no-store' }).then(async response => {
      if (!response.ok) throw Error(response.status === 413 ? 'Zvolte kratší období.' : 'Načtení přehledu se nezdařilo.')
      const data = await response.json()
      if (alive) setReport(data)
    }).catch(error => { if (alive) setError(error.message || 'Přehled není dostupný.') })
    return () => { alive = false }
  }, [hours, refresh])

  const balance = report?.latest
  const level = report?.quota?.level
  return <Panel title="OpenSubtitles · přímé načtení k překladu" note={report ? 'Do ' + when(report.at) + ' · Praha' : ''}>
    <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
      <span>Poslední období</span>
      {[1, 24, 48, 168].map(value => <button key={value} type="button" aria-pressed={hours === value}
        className="rounded-md border px-3 py-1.5 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
        onClick={() => setHours(value)}>{value === 168 ? '7 dní' : value + ' h'}</button>)}
      <button type="button" className="rounded-md border px-3 py-1.5 hover:bg-muted" onClick={() => setRefresh(n => n + 1)}>Obnovit</button>
    </div>
    {!report ? <p role="status">{error || 'Načítám…'}</p> : <>
      {level && level !== 'normal' && balance && <p role="status" className="mb-3 rounded-lg border border-amber-500/60 bg-amber-500/10 p-3 text-sm">
        {level === 'empty' ? 'Poslední odpověď hlásí vyčerpanou kvótu pro danou IP.' :
          level === 'low' ? 'Na poslední IP zbývá jen ' + balance.remaining + ' stažení.' :
          level === 'risk' ? 'Při stejném tempu může kvóta dojít před obnovením.' :
          'Zůstatek už není aktuální. Čekáme na další odpověď OpenSubtitles.'}
        {' '}Poslední měření {when(balance.at)}. {balance.reset && balance.reset > report.at && <>Obnovení {when(balance.reset)}.</>}
      </p>}
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {([
          ['Klikli na načtení', report.visitors], ['Načetli soubor', report.ready],
          ['Spustili překlad', report.started], ['Dokončili překlad', report.done],
          ['Narazili na limit', report.blocked],
        ] as const).map(([label, count]) => <div key={label} className="rounded-lg bg-muted/50 p-3">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="mt-1 text-xl font-bold">{fmt(count)}
            {label !== 'Klikli na načtení' ? <small className="ms-2 text-xs font-medium text-muted-foreground">{pct(count, report.visitors)}</small> : null}
          </dd>
        </div>)}
      </dl>
      <div className="mt-3 space-y-1 text-sm">
        {!!report.prompted && <p>Výběr cíle před načtením · otevření {fmt(report.prompted)}, zvoleno {fmt(report.picked || 0)} ({pct(report.picked || 0, report.prompted)})</p>}
        {!!report.searchers && <p>Návštěvníci s výsledky hledání · {fmt(report.searchers)}, z nich dokončili překlad z hledání {fmt(report.converted || 0)} ({pct(report.converted || 0, report.searchers)}). Pouze od zavedení měření výsledků.</p>}
        {!!report.grants && <p>Dokončených souborů na 100 vydaných odkazů · {(100 * report.completedFiles / report.grants).toFixed(1)}. Zahrnuje i opětovná použití.</p>}
      </div>
      {report.unavailableFiles && <details className="mt-3 border-t py-2 text-sm">
        <summary className="cursor-pointer font-semibold">Nedostupné soubory · {report.unavailableFiles.people} návštěvníků · {report.unavailableFiles.attempts} pokusů</summary>
        <p className="my-2">Číslo verze odpovídá hlášením návštěvníků. Samotné odmítnutí souboru nepotvrzuje odstranění ani vyčerpání denní kvóty.</p>
        <div className="overflow-x-auto"><table className="w-full min-w-[400px] text-end tabular-nums"><thead><tr>
          <th>Verze</th><th>Soubor API</th><th>Odstranění</th><th>Odmítnutí</th>
        </tr></thead><tbody>{report.unavailableFiles.rows.map(r=><tr key={r.file+'/'+r.release} className="border-t text-center">
          <td>{r.release||'—'}</td><td>{r.file||'—'}</td><td>{r.removed}</td><td>{r.refused}</td>
        </tr>)}</tbody></table></div>
      </details>}
      <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <h3 className="font-semibold">Koho zastavil limit</h3>
          <dl className="mt-1 divide-y">
            {([
              ['Potvrzená denní kvóta', report.daily], ['Omezení do obnovy bez údaje o zůstatku', report.reset ?? 0], ['Krátkodobý limit OpenSubtitles', report.rate],
              ['Ochranný limit SubtitleBotu', report.local], ['Nerozlišený limit', report.unknown],
              ['Zasažení bez přímého načtení', report.blockedOnly], ['Jiné chyby načítání', report.otherFailures],
            ] as const).map(([label, n]) => <div key={label} className="flex justify-between gap-2 py-1">
              <dt>{label}</dt><dd className="font-semibold">{fmt(n)}</dd>
            </div>)}
          </dl>
        </div>
        <div className="space-y-2">
          <h3 className="font-semibold">Soubory a kvóta</h3>
          <p>Kliknutí {fmt(report.clicks)} · načtených souborů {fmt(report.files)} · z toho z rozpracovaného překladu {fmt(report.reused)}</p>
          <p>Odpovědí na žádost o stažení {fmt(report.providerCalls)} · vydaných odkazů {fmt(report.grants)} · sdílených požadavků {fmt(report.shared)}</p>
          <p>Pokusů zastavených limitem {fmt(report.rejected)} · z toho během čekání na obnovení {fmt(report.cooldown)}</p>
          <p>Po omezení · otevřeli zdroj {fmt(report.external || 0)} · vložili stažený soubor {fmt(report.manual || 0)} · přeložili jej {fmt(report.manualDone || 0)}</p>
          {balance ? <p className="rounded-md bg-muted/50 p-3">
            <strong>Poslední hlášený zůstatek {fmt(balance.remaining)}</strong> · {when(balance.at)}
            {report.quota && 'rate' in report.quota && report.quota.rate && <span className="block">Orientační úbytek {report.quota.rate.toFixed(1)} za hodinu</span>}
            {balance.reset && <span className="block">Obnovení podle API {when(balance.reset)}{balance.reset <= report.at ? ' (již uplynulo)' : ''}</span>}
            <span className="mt-1 block text-xs text-muted-foreground">Platí pro konkrétní odpověď serveru. Různé odchozí IP mohou mít jiné kvóty.</span>
          </p> : <p className="text-muted-foreground">Zatím nemáme údaj o zbývající kvótě.</p>}
        </div>
      </div>
      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        Návštěvníky počítáme jednou za pražský den. Procenta vycházejí z těch, kteří klikli.
        Počítají se pouze importy zahájené v období od zavedení měření, včetně dílů seriálů, bez Jimaku a vlastních souborů.
        Limity se mohou překrývat s úspěchem. Provozní počty serveru zahrnují i požadavky bez měření návštěvníka.
      </p>
    </>}
  </Panel>
}
