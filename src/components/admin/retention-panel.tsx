'use client'

import { useState } from 'react'
import { countryName, fmt, languageName, pct } from './traffic-ui'
import type { RetentionReport } from '@/lib/retention'

const names: Record<string, string> = {
  movie: 'Film', series: 'Seriál', unknown: 'Nezjištěno', mobile: 'Telefon', desktop: 'Počítač', tablet: 'Tablet',
}
const reasonLabels = ['Další epizody', 'Později', 'Jediný film', 'Kvalita', 'Cena', 'Návod k použití', 'Jiné']
const groupName = (key: string) => {
  const [dimension, value] = key.split('/')
  if (value === 'unknown') return 'Nezjištěno'
  if (dimension === 'country') return countryName(value)
  if (dimension === 'language' || dimension === 'locale') return languageName(value)
  return names[value] || value
}
const duration = (days: number) => days <= 2 ? (days * 24) + ' hodin' : days + ' dní'
const ratio = (value: number, total: number) => total ? fmt(value) + ' · ' + pct(value, total) : '–'

export function RetentionPanel({ data }: { data: RetentionReport }) {
  const [dimension, setDimension] = useState('device')
  const [windowDays, setWindowDays] = useState(7)
  const [group, setGroup] = useState('')
  const period = data.periods.find(p => p.days === windowDays)!
  const feedback = data.breakdown[group] || data.feedback
  const responses = feedback.answers.reduce((n, count) => n + count, 0)
  const votes = feedback.stars.reduce((n, count) => n + count, 0)
  const average = votes ? feedback.stars.reduce((n, count, i) => n + count * (i + 1), 0) / votes : 0
  const row = (key: string, label: string, m: typeof period.total) =>
    <tr key={key} className="border-t">
      <th className="py-2 text-start font-medium">{label}</th>
      <td>{fmt(m.accounts)}</td><td>{fmt(m.measured)}</td>
      <td>{ratio(m.returns, m.measured)}</td><td>{ratio(m.seconds, m.measured)}</td>
      <td>{ratio(m.completed, m.accounts)}</td><td>{ratio(m.converted, m.accounts)}</td><td>{ratio(m.paidAfterSecond, m.seconds)}</td>
    </tr>
  const header = <thead><tr className="text-muted-foreground"><th className="text-start">Skupina</th>
    <th>Účty</th><th>S měřením</th><th>Návrat</th><th>Další soubor připraven</th><th>Další překlad za kredity</th><th>Nákup</th><th>Nákup po dalším souboru</th></tr></thead>
  const groups = Object.entries(period.groups).filter(([k]) => k.startsWith(dimension + '/')).sort((a, b) => b[1].accounts - a[1].accounts)
  return <section className="mt-6 space-y-4 border-t pt-5">
    <h3 className="font-semibold">Po prvním překladu zdarma · posledních 60 celých dní</h3>
    <p className="text-sm text-muted-foreground">Účty s potvrzeným bezplatným překladem · {fmt(data.enrolled)}. Návraty a přípravu dalšího souboru počítáme jen z účtů s měřením v prohlížeči. Pomlčka znamená, že pro výpočet chybí data. Do každého řádku vstupují jen účty, u kterých už uběhlo celé sledované období.
      Návrat znamená novou aktivitu přihlášeného uživatele alespoň po 30 minutách nečinnosti. Další překlad za kredity a nákup počítáme ze všech účtů v řádku. Nákupy ověřujeme podle plateb, poslední sloupec počítáme z účtů s dalším souborem.</p>
    {!data.enrolled ? <p className="rounded-lg bg-muted p-3 text-sm">První výsledky budou k dispozici po nasazení a dokončení bezplatných překladů.</p> : <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] text-right text-sm tabular-nums">{header}
          <tbody>{data.periods.map(p => row(String(p.days), duration(p.days), p.total))}</tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <select className="min-h-11 rounded-lg border bg-background px-3" value={dimension} onChange={e => setDimension(e.target.value)} aria-label="Rozdělení účtů">
          <option value="device">Zařízení</option><option value="content">Film nebo seriál</option>
          <option value="language">Jazyk webu</option><option value="country">Země</option>
        </select>
        <select className="min-h-11 rounded-lg border bg-background px-3" value={windowDays} onChange={e => setWindowDays(Number(e.target.value))} aria-label="Doba od prvního překladu">
          {data.periods.map(p => <option key={p.days} value={p.days}>{duration(p.days)}</option>)}
        </select>
      </div>
      {groups.length ? <div className="max-h-80 overflow-auto">
        <table className="w-full min-w-[980px] text-right text-sm tabular-nums">{header}
          <tbody>{groups.map(([k, m]) => row(k, groupName(k), m))}</tbody>
        </table>
      </div> : <p className="text-sm">Zatím žádné účty s celou dobou sledování.</p>}
    </>}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">Hodnocení překladů a plány po stažení</h3>
      <select aria-label="Filtr zpětné vazby" value={group} onChange={e => setGroup(e.target.value)} className="min-h-11 rounded-lg border bg-background px-3">
        <option value="">Všechny odpovědi</option>
        {Object.keys(data.breakdown).sort().map(k => <option key={k} value={k}>{groupName(k)}</option>)}
      </select>
    </div>
    <div className="grid gap-4 text-sm sm:grid-cols-2">
      <div>
        <p className="mb-2 font-semibold">{votes ? fmt(Number(average.toFixed(2))) + ' / 5 · ' + fmt(votes) + ' hodnocení' : 'Zatím žádná hodnocení'}</p>
        {feedback.stars.map((n,i) => <div key={i} className="flex justify-between border-t py-1"><span>{'★'.repeat(i + 1)}</span><span>{fmt(n)}</span></div>)}
      </div>
      <div>
        <p className="mb-2 font-semibold">Odpovědělo {fmt(responses)} z {fmt(feedback.offered)} oslovených</p>
        {feedback.answers.map((n,i) => <div key={i} className="flex justify-between border-t py-1"><span>{reasonLabels[i]}</span><span>{ratio(n, responses)}</span></div>)}
      </div>
    </div>
    <p className="text-xs text-muted-foreground">Otázku nabízíme přibližně polovině účtů po stažení prvního překladu zdarma. Hodnocení se počítá jednou za soubor. Zařízení a jazyk odpovídají prvnímu výsledku u dotazníku a odeslání u hvězdiček. Důvody vycházejí z dobrovolných odpovědí.</p>
  </section>
}
