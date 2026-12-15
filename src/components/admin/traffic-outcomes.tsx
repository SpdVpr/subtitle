'use client'

import { RetentionPanel } from './retention-panel'
import { useState } from 'react'
import { adminFetch } from '@/lib/admin-fetch'
import type { TrafficDay, Journey } from '@/lib/traffic/core'
import type { Comparison, Outcome } from '@/lib/traffic/outcomes'
import { Panel, Kpi, Funnel, fmt, dayLabel } from './traffic-ui'

const percent = (n: number, d: number) => d ? (100 * n / d).toLocaleString('cs-CZ', { maximumFractionDigits: 2 }) + ' %' : '–'
const money = (usd: number) => usd.toLocaleString('cs-CZ', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 })
const labels = {
  translate: ['Otevřeli překladač', 'Připravili soubor', 'Spustili překlad', 'Dokončili překlad', 'Stáhli výsledek'],
  buy: ['Viděli nabídku kreditů', 'Otevřeli platbu', 'Viděli potvrzení platby'],
  resume: ['Obnovili soubor po platbě', 'Spustili překlad', 'Dokončili překlad'],
  saved: ['Otevřeli uloženou položku', 'Spustili překlad', 'Dokončili překlad'],
}

export function ConversionPaths({ journeys }: Pick<TrafficDay, 'journeys'>) {
  const [device, setDevice] = useState('all')
  const steps = (flow: keyof Journey) => labels[flow].map((label, i) => ({
    label, value: journeys?.devices[device]?.[flow]?.[i] ?? 0,
  }))
  return <section className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">Kde lidé přestávají pokračovat</h3>
      <select aria-label="Zařízení" value={device} onChange={event => setDevice(event.target.value)}
        className="min-h-11 rounded-lg border bg-background px-3 text-sm">
        <option value="all">Všechna zařízení</option><option value="mobile">Telefony</option>
        <option value="desktop">Počítače</option><option value="tablet">Tablety</option><option value="unknown">Nezjištěno</option>
      </select>
    </div>
    {!journeys?.days ? <p className="text-sm text-muted-foreground">Ve vybraném období ještě nemáme data o pořadí kroků.</p> : <>
      <p className="text-sm text-muted-foreground">Dní s novým měřením ve vybraném období je {journeys.days}.
        Počítáme jen kroky ve správném pořadí u stejného denního ID. Přechod přes půlnoc nebo na jiné zařízení cestu přeruší.
        Potvrzení v prohlížeči nemusí vidět každý platící.</p>
      <div className="grid gap-3 md:grid-cols-2">
        <Panel title="Od souboru ke stažení"><Funnel steps={steps('translate')} /></Panel>
        <Panel title="Od nabídky k potvrzení"><Funnel steps={steps('buy')} /></Panel>
        <Panel title="Rozpracovaný soubor po nákupu"><Funnel steps={steps('resume')} /></Panel>
        <Panel title="Návrat k uloženým titulům a hledáním"><Funnel steps={steps('saved')} /></Panel>
      </div>
    </>}
  </section>
}

const metrics: Array<[string, (o: Outcome) => string]> = [
  ['Nové účty', o => fmt(o.registrations)],
  ['Z nich dokončily překlad', o => fmt(o.activated) + ' · ' + percent(o.activated, o.registrations)],
  ['Z nich koupily kredity', o => fmt(o.converted) + ' · ' + percent(o.converted, o.registrations)],
  ['Účty s překladem', o => fmt(o.translators)],
  ['Překládaly ve více dnech', o => fmt(o.returning) + ' · ' + percent(o.returning, o.translators)],
  ['Nákup po překladu zdarma', o => o.free ? fmt(o.afterFree) + ' / ' + fmt(o.free) + ' · ' + percent(o.afterFree, o.free) : '–'],
  ['Dokončené překlady', o => fmt(o.translations)],
  ['Překlady za kredity', o => fmt(o.paidJobs)],
  ['Podíl titulků přeložených zdarma', o => percent(o.freeLines, o.lines)],
  ['Vyčerpané kredity za překlady', o => fmt(o.usedCredits)],
  ['Neúspěšné překlady', o => fmt(o.failed)],
  ['Ověřené nákupy', o => fmt(o.purchases)],
  ['Kupující účty', o => fmt(o.buyers)],
  ['Z nich nakoupily vícekrát', o => fmt(o.repeatBuyers)],
  ['Prodané kredity', o => fmt(o.credits)],
  ['Tržby před poplatky', o => money(o.revenue)],
  ['Průměrný nákup', o => o.purchases ? money(o.revenue / o.purchases) : '–'],
]

function CostReport({ current: o }: { current: Outcome }) {
  const [inputs, setInputs] = useState(['', '', ''])
  const values = inputs.map(text => /^\d+([.,]\d+)?$/.test(text.trim()) ? Number(text.replace(',', '.')) : NaN)
  const [bill, fees, other] = values
  const cost = o.ai.total
  const perCredit = o.credits && Number.isFinite(fees) && fees <= o.revenue ? (o.revenue - fees) / o.credits : null
  return <div className="mt-5 space-y-3">
    <h3 className="font-semibold">Náklady AI · {dayLabel(o.from)} – {dayLabel(o.to)}</h3>
    {cost.calls ? <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi label="Cena od poskytovatele" value={cost.reported ? money(cost.reportedUsd) : '–'} hint={fmt(cost.reported) + ' volání'} />
        <Kpi label="Odhad z tokenů" value={cost.estimated ? money(cost.estimatedUsd) : '–'} hint={fmt(cost.estimated) + ' volání'} />
        <Kpi label="Volání bez ceny" value={fmt(cost.unknown)} hint={'Z celkem ' + fmt(cost.calls) + ' volání'} />
      </div>
      <p className="text-sm text-muted-foreground">Vstup {fmt(cost.input)} tokenů · výstup {fmt(cost.output)} tokenů · {o.ai.models.join(', ')}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-right text-sm tabular-nums">
          <thead><tr><th className="text-left">Skupina</th><th>Úlohy</th><th>Známé a odhadnuté náklady</th><th>Na úlohu</th></tr></thead>
          <tbody>{([['standard','Standard'], ['premium','Premium'], ['editor','Editor'], ['free','Zdarma'], ['credits','Za kredity'], ['failed','Nedokončené AI překlady']] as const).map(([k, label]) => {
            const row = o.ai[k]
            const sum = row.reportedUsd + row.estimatedUsd
            return <tr className="border-t" key={k}><td className="py-2 text-left">{label}</td><td>{fmt(row.operations)}</td>
              <td>{row.reported + row.estimated ? money(sum) : '–'}</td>
              <td>{row.operations && !row.unknown ? money(sum / row.operations) : '–'}</td></tr>
          })}</tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Skupiny se překrývají. Měření začíná nasazením a zahrnuje jen zaznamenaná volání.
        Odhady vycházejí z ceníku ke 14. 12. 2026. Účtované částky ověřte ve vyúčtování.</p>
    </> : <p className="text-sm text-muted-foreground">U starších překladů se spotřeba AI neukládala. Náklady zatím nelze určit.</p>}
    <h3 className="font-semibold">Kolik zbývá z prodeje kreditů</h3>
    <p className="text-sm">Zadejte výdaje za stejné období v USD. Skutečné nulové výdaje označte nulou. Hodnoty zůstanou jen v otevřené stránce.</p>
    <div className="grid gap-3 sm:grid-cols-3">
      {['AI podle vyúčtování', 'Poplatky a vratky', 'Provoz a další výdaje'].map((label, i) =>
        <label key={label} className="text-sm">{label}
          <input inputMode="decimal" placeholder="USD" value={inputs[i]} maxLength={14}
            className="mt-1 min-h-11 w-full rounded-lg border bg-background p-2 text-base"
            aria-invalid={!!inputs[i] && !Number.isFinite(values[i])}
            onChange={e => setInputs(inputs.map((v, j) => i === j ? e.target.value : v))} />
        </label>)}
    </div>
    <p aria-live="polite" className="font-semibold">Tržby po odečtení výdajů · {values.every(Number.isFinite) ? money(o.revenue - fees - bill - other) : 'Doplňte všechny tři částky'}</p>
    {perCredit !== null && o.usedCredits > 0 && <p className="text-sm">
      Hodnota vyčerpaných kreditů při průměrné ceně po poplatcích za toto období vychází na {money(perCredit * o.usedCredits)}.
      Jde o orientační přepočet, část kreditů mohla pocházet ze starších nákupů nebo poukazů.
    </p>}
    <p className="text-xs text-muted-foreground">Jde o peněžní bilanci před zdaněním. Kredity zakoupené dnes lze vyčerpat později, takže náklady mohou vzniknout v jiném období.</p>
  </div>
}

export function AccountOutcomes() {
  const [report, setReport] = useState<Comparison>()
  const [days, setDays] = useState(14)
  const data = days === 30 ? report : report && { current: report.fortnight, previous: report.previousFortnight }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const range = (o: Outcome) => dayLabel(o.from) + ' – ' + dayLabel(o.to) + ' ' + o.to.slice(0, 4)
  async function load() {
    setBusy(true)
    setError(false)
    try {
      const response = await adminFetch('/api/admin/traffic/outcomes', { cache: 'no-store' })
      if (!response.ok) throw new Error()
      setReport(await response.json())
    } catch { setError(true) } finally { setBusy(false) }
  }
  return <Panel title="Nákupy, návraty a náklady AI" note="Dvě stejně dlouhá období do včerejška">
    {!data && <button className="min-h-11 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground" disabled={busy} onClick={load}>
      {busy ? 'Počítám výsledky…' : 'Porovnat účty, tržby a náklady'}
    </button>}
    {error && <p role="alert">Výsledky se nepodařilo načíst. Zkuste to znovu.</p>}
    {data && <>
      <div className="mb-3 inline-flex rounded-lg border p-1" role="group" aria-label="Délka porovnání účtů">
        {[14, 30].map(n => <button key={n} type="button" className="min-h-10 rounded-md px-4 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          aria-pressed={days === n} onClick={() => setDays(n)}>{n} dní</button>)}
      </div>
      <div className="overflow-x-auto"><table className="w-full text-right text-sm tabular-nums">
        <thead><tr><th className="text-left">Ukazatel</th><th className="px-2">{range(data.current)}</th><th>{range(data.previous)}</th></tr></thead>
        <tbody>{metrics.map(([label, fn]) => <tr key={label} className="border-t">
          <td className="py-2 text-left">{label}</td><td className="whitespace-nowrap px-2 font-semibold">{fn(data.current)}</td>
          <td className="whitespace-nowrap text-muted-foreground">{fn(data.previous)}</td></tr>)}</tbody>
      </table></div>
      <p className="mt-3 text-xs text-muted-foreground">Účty počítáme jednou za období. U nových účtů sledujeme dokončení a nákup od registrace do konce stejného období.
        Započítáváme produkční platby Stripe spárované s připsáním kreditů a všechny evidované překlady včetně testů.
        U starších překladů odvozujeme způsob úhrady z času dokončení zdarma nebo z odpisu kreditů na stejném účtu podle času a délky souboru.
        V posledním období je takto přiřazeno {fmt(data.current.inferred)} překladů, neurčeno zůstává {fmt(data.current.unclassified)}.</p>
      {report?.retention && <RetentionPanel data={report.retention} />}
      <CostReport key={days} current={data.current} />
    </>}
  </Panel>
}

export function PerformanceTable({ performance }: Pick<TrafficDay, 'performance'>) {
  return <Panel title="Rychlost webu na telefonech" note="Podíl měření v dobrém rozmezí · počet měření">
    {performance && Object.keys(performance).length ? <div className="overflow-x-auto">
      <table className="w-full text-right text-sm tabular-nums">
        <thead><tr><th className="text-left">Vstupní stránka</th><th>Obsah do 2,5 s</th><th>Odezva do 200 ms</th><th>Posuny do 0,1</th></tr></thead>
        <tbody>{Object.entries({ translate: 'Překladač', search: 'Hledání', catalog: 'Katalog', other: 'Ostatní' }).map(([key, title]) =>
          <tr className="border-t" key={key}><td className="py-2 text-left">{title}</td>
            {['lcp', 'inp', 'cls'].map(k => {
              const m = performance[key]?.[k]
              return <td key={k} className="whitespace-nowrap px-2">{m?.n ? percent(m.good, m.n) + ' · ' + fmt(m.n) : '–'}</td>
            })}
          </tr>)}</tbody>
      </table>
    </div> : <p className="text-sm">Zatím nejsou k dispozici měření z telefonů.</p>}
    <p className="mt-2 text-xs text-muted-foreground">Vzorek přibližně 10 % mobilních načtení. LCP měří načtení hlavního obsahu, INP odezvu po interakci a CLS stabilitu rozložení. Bez interakce se odezva nepočítá. Údaje patří první stránce otevřené v daném dokumentu.</p>
  </Panel>
}
