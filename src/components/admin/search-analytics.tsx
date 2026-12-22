'use client'

import { useEffect, useState } from 'react'
import { ChevronDown, ChevronUp, Search } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'
import type { FinderReport } from '@/lib/traffic/finder'
import { fmt, languageName, Panel, pct } from './traffic-ui'

const tabs = {terms:'Hledané výrazy',titles:'Filmy a seriály',issues:'Bez shody',variants:'Varianty a opravy',languages:'Jazyky',origins:'Odkud hledali'}
const origins:Record<string,string> = {premiere:'Filmové novinky',next_episode:'Další epizoda po překladu',next_search:'Další hledání po překladu',typed:'Ruční zadání',link:'Odkaz / uložené',suggestion:'Oprava',choice:'Výběr dílu',anime:'Přechod z anime',shelf:'Tip na anime',english:'Přejít na angličtinu'}
const sorts = {searches:'Hledání',noResults:'Prázdné',loose:'Nepřesné',offered:'Nabídka AI',ownFile:'Vlastní soubor',video:'Přechod k videu',external:'Otevření zdroje',imported:'Načteno',started:'Spuštěno',
  done:'Přeloženo',downloaded:'Stažení SRT',signups:'Registrace',orders:'Nákupy',cents:'Tržby USD',suggested:'Návrhy oprav',accepted:'Přijaté opravy'}
type Report = FinderReport & {languagesAvailable:string[]; until:number}
const date=(t:number)=>new Date(t).toLocaleString('cs-CZ',{timeZone:'Europe/Prague',day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'})
const field='rounded-md border bg-background px-3 py-2 text-sm'
export function SearchAnalytics(){
  const [open,setOpen]=useState(false)
  const [hours,setHours]=useState(24)
  const [kind,setKind]=useState('')
  const [language,setLanguage]=useState('')
  const [tab,setTab]=useState<keyof typeof tabs>('terms')
  const [sort,setSort]=useState<keyof typeof sorts>('searches')
  const [refresh,setRefresh]=useState(0)
  const [error,setError]=useState('')
  const [loading,setLoading]=useState(false)
  const [report,setReport]=useState<Report>()
  const [filter,setFilter]=useState('')
  const [limit,setLimit]=useState(20)
  useEffect(()=>{
    if(!open) return
    let current=true
    setLoading(true)
    setError('')
    const query=new URLSearchParams({hours:String(hours),kind,language})
    adminFetch('/api/admin/traffic/search?'+query,{cache:'no-store'}).then(async response=>{
      if(!response.ok) throw Error(response.status===413?'Zvolte kratší období.':'Přehled nyní není dostupný.')
      const data=await response.json()
      if(current) setReport(data)
    }).catch(e=>{if(current)setError(e.message)}).finally(()=>{if(current)setLoading(false)})
    return ()=>{current=false}
  },[hours,language,kind,refresh,open])
  const t=report?.total
  const label=(s:string)=>tab==='languages'?languageName(s):tab==='origins'?origins[s]||s:s
  const rows=(report?.[tab]||[]).filter(r=>label(r.label).toLowerCase().includes(filter.trim().toLowerCase()))
    .sort((a,b)=>b[sort]-a[sort] || b.searches-a.searches)
  return <Panel title="Search Analytics · hledání titulků" note={open && report?'Do '+date(report.until)+' · Praha':''}>
    <button className="flex min-h-11 w-full items-center gap-2 text-start font-semibold text-primary" aria-expanded={open} onClick={()=>setOpen(!open)}>
      <Search size={18}/>{open?'Skrýt přehled':'Prozkoumat názvy, hledání bez shody a nákupy'}{open?<ChevronUp size={18}/>:<ChevronDown size={18}/>}
    </button>
    {open && <div className="min-w-0 space-y-4 pb-2 pt-3">
      <div className="flex flex-wrap gap-2">
        <select className={field} aria-label="Období hledání" value={hours} onChange={e=>{setHours(Number(e.target.value));setLanguage('')}}>
          {[1,24,48,168].map(h=><option key={h} value={h}>{h===168?'7 dní':h+' h'}</option>)}
        </select>
        <select className={field} aria-label="Zdroj titulků" value={kind} onChange={e=>{setKind(e.target.value);setLanguage('')}}>
          <option value="">Všechny zdroje</option><option value="os">Filmy a seriály</option><option value="anime">Anime</option>
        </select>
        <select className={field} aria-label="Požadovaný jazyk" value={language} onChange={e=>setLanguage(e.target.value)}>
          <option value="">Všechny jazyky</option>
          {Array.from(new Set([...(report?.languagesAvailable||[]),language])).filter(Boolean).map(l=><option value={l} key={l}>{languageName(l)}</option>)}
        </select>
        <button className={field} onClick={()=>setRefresh(i=>i+1)}>Obnovit</button>
      </div>
      {loading || error ? <p role="status">{error||'Načítám přehled…'}</p> : !t?.searches ?
        <p role="status">Za vybrané období zatím nemáme žádná nově měřená hledání.</p> : <>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {([['Hledání',t.searches],['Bez výsledku',t.noResults],['Bez přesnější shody',t.loose],
            ['Překlad dokončen',t.done],['Ověřené nákupy',t.orders]] as const).map(([key,v])=>
            <div key={key} className="rounded-lg bg-muted/50 p-3"><dt className="text-sm text-muted-foreground">{key}</dt>
              <dd className="text-xl font-bold">{fmt(v)} <small className="text-xs font-normal">
                {key==='Ověřené nákupy'?(t.cents/100).toLocaleString('cs-CZ')+' USD':key!=='Hledání'&&pct(v,t.searches)}
              </small></dd></div>)}
        </dl>
        <p className="text-sm">Otevření zdroje {fmt(t.external)} · přímé načtení {fmt(t.imported)} · registrace {fmt(t.signups)} · spuštění překladu {fmt(t.started)} · stažení překladu {fmt(t.downloaded)} · přijaté opravy {fmt(t.accepted)} z {fmt(t.suggested)} · přechody z anime {fmt(t.switches)}</p>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(tabs) as (keyof typeof tabs)[]).map(k=><button key={k} className={field+' aria-pressed:bg-primary aria-pressed:text-primary-foreground'} aria-pressed={tab===k}
            onClick={()=>{setTab(k);setFilter('');setLimit(20);setSort('searches')}}>{tabs[k]}</button>)}
        </div>
        <div className="flex flex-wrap gap-2">
          <input type="search" className={field+' max-w-full'} placeholder="Filtrovat řádky…" aria-label="Filtrovat řádky" value={filter} onChange={e=>setFilter(e.target.value)}/>
          <select className={field} value={sort} aria-label="Řadit sestupně" onChange={e=>setSort(e.target.value as keyof typeof sorts)}>
            {Object.entries(sorts).map(([k,v])=><option key={k} value={k}>Řadit · {v}</option>)}
          </select>
        </div>
        {!rows.length?<p className="text-sm text-muted-foreground">Žádné odpovídající řádky. Texty zobrazujeme od tří výskytů v daném výběru.</p>:
          <div className="max-h-[28rem] max-w-full overflow-auto rounded-lg border" tabIndex={0} role="region" aria-label="Podrobnosti vyhledávání">
            <table className="w-full text-end text-sm tabular-nums">
              <thead className="sticky top-0 z-10 bg-muted"><tr>
                <th scope="col" className="sticky left-0 bg-muted p-3 text-start">{tabs[tab]}</th>
                {(Object.keys(sorts) as (keyof typeof sorts)[]).map(k=><th key={k} className="whitespace-nowrap px-3 py-2" aria-sort={sort===k?'descending':'none'}>
                  <button className={sort===k?'text-primary':''} onClick={()=>setSort(k)}>{sorts[k]}{sort===k?' ↓':''}</button></th>)}
              </tr></thead>
              <tbody>{rows.slice(0,limit).map(r=><tr key={r.label} className="border-t hover:bg-muted/40">
                <th scope="row" className="sticky left-0 min-w-36 max-w-48 bg-card p-3 text-start font-medium [overflow-wrap:anywhere]"><bdi>{label(r.label)}</bdi></th>
                {(Object.keys(sorts) as (keyof typeof sorts)[]).map(k=><td className="px-3 py-2 text-end" key={k}>{k==='cents'?(r.cents/100).toLocaleString('cs-CZ'):fmt(r[k])}</td>)}
              </tr>)}</tbody>
            </table>
          </div>}
        {limit<rows.length && <button className={field} onClick={()=>setLimit(n=>n+40)}>Další řádky · {limit} z {rows.length}</button>}
        <p className="text-xs leading-relaxed text-muted-foreground">
          Jedna odeslaná fráze se počítá jednou bez automatických kontrol a stránkování. Prázdné hledání nemělo výsledky, nepřesné mělo pouze jiné názvy.
          Otevření cizího webu nepotvrzuje stažení. SRT znamená zahájení stažení přeloženého souboru.
          Registrace a zahájení platby se přiřazují až 30 minut po přímém načtení v téže kartě. U nákupů musí být do 24 hodin od hledání potvrzená platba i připsané kredity.
          Textové řádky zobrazujeme od tří výskytů. Do součtů vstupují i skryté výrazy. U anime je jazyk cílem překladu. Data jsou dostupná od nasazení.
        </p>
      </>}
    </div>}
  </Panel>
}
