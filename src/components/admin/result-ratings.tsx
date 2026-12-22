'use client'

import { useEffect, useState } from 'react'
import { RefreshCw, Star } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'
import { names, surfaces, summarizeVotes, voteCategory, releasePath, linkAnswers, type LinkReport, type Vote, type Reason } from '@/lib/result-feedback'
import { Button } from '@/components/ui/button'

export const reasonLabels:Record<Reason,string>={
  episode:'Chybějící díl',match:'Neshodná verze',download:'Stažení',language:'Jazyk',
  timing:'Časování',missing:'Chybějící dialog',accuracy:'Formulace',context:'Jména a kontext',
  speed:'Rychlost',ease:'Ovládání',quality:'Kvalita titulků',price:'Cena',other:'Jiné',
}
const average=(value:number)=>value.toLocaleString('cs-CZ',{maximumFractionDigits:2})
function Topics({title,counts}:{title:string;counts:Partial<Record<Reason,number>>}) {
  const values=Object.entries(counts).sort((a,b)=>b[1]-a[1])
  return <section><h4 className="font-semibold">{title}</h4>
    {values.length ? <ul className="mt-2 space-y-1">
      {values.map(([k,n])=><li key={k} className="flex items-center justify-between gap-2"><span>{reasonLabels[k as Reason]}</span><b>{n}</b></li>)}
    </ul> : <p className="text-muted-foreground">Zatím bez důvodů.</p>}
  </section>
}

const sections=[
  ['completed','Hotové titulky'],['preview','Ukázky'],['search','Užitečnost hledání'],['errors','Průběh při chybě']
] as const
const labels:Record<string,string>={
  desktop:'Počítač',mobile:'Telefon',tablet:'Tablet',reading:'Načtení souboru',encoding:'Převod zvuku',
  transcribing:'Přepis',translating:'Překlad',download:'Stažení',done:'Hotovo',preview:'Ukázka',search:'Hledání',
  external:'Otevření zdroje',network:'Síť',decode:'Načtení zvukové stopy',encode:'Převod zvuku',track:'Bez zvuku',
  codec:'Kodek',format:'Formát',other:'Jiné',duration:'Délka',provider:'Služba přepisu',storage:'Úložiště',
  trial:'Nárok zdarma',restart:'Nutný restart',account:'Přihlášení',busy:'Obsazeno',expired:'Platnost vypršela',
  audio:'Zvuk',offline:'Nedostupná služba',credits:'Kredity',translation:'Chyba překladu',unconfirmed:'Nepotvrzeno',
  versions:'Limit verzí',limit:'Limit',free:'Zdarma',paid:'Kredity',
}
const label=(v?:string)=>v?(labels[v]||v):''
const when=(ms:number)=>new Date(ms).toLocaleString('cs-CZ',{timeZone:'Europe/Prague',dateStyle:'short',timeStyle:'short'})
function LinkSummary({links,limited}:{links:LinkReport[];limited:boolean}){
  const groups=new Map<string,LinkReport[]>()
  for(const row of links){
    const key=row.ref==='unknown'?row.page||row.ref:row.ref
    if(!groups.has(key))groups.set(key,[])
    groups.get(key)!.push(row)
  }
  const bad=(items:LinkReport[])=>items.filter(s=>s.answer!=='ok').length
  const sorted=[...groups].sort((a,b)=>bad(b[1])-bad(a[1]))
  return <section className="space-y-2 border-t pt-4">
    <h3 className="text-base font-semibold">Stažení na OpenSubtitles</h3>
    <p>{links.length ? <>Potvrzená uživateli <b>{links.length-bad(links)}</b> · Nahlášené potíže <b>{bad(links)}</b></>:'Zatím bez odpovědí.'}</p>
    <p className="text-muted-foreground">Jedna odpověď na verzi a návštěvníka za den. Zohledňuje období a jazyk. Hlášení vyžaduje kontrolu před vyřazením odkazu. {limited && 'Pouze posledních 3 000 odpovědí.'}</p>
    {sorted.length>0&&<div className="overflow-x-auto"><table className="w-full min-w-[560px] text-right tabular-nums">
      <thead><tr>{['Verze','Jazyk','Staženo','Odstraněno','Ověření','Jiná verze','Jiné'].map(t=><th key={t} className="py-2">{t}</th>)}</tr></thead>
      <tbody>{sorted.map(([ref,items])=><tr key={ref} className="border-t"><th className="py-2">{items[0].ref==="unknown"?"Bez čísla":"#"+items[0].ref}
        {items.find(row=>releasePath(row.page))&&<a className="ms-2 underline" target="_blank" rel="noopener noreferrer"
          href={'https://www.opensubtitles.com'+releasePath(items.find(row=>releasePath(row.page))?.page)}>Ověřit</a>}</th>
        <td>{items[0].language}</td>
        {linkAnswers.map(k=><td key={k}>{items.filter(i=>i.answer===k).length}</td>)}
      </tr>)}</tbody>
    </table></div>}
  </section>
}

function Details({rows}:{rows:Vote[]}){
  return <details className="border-t pt-3">
    <summary className="cursor-pointer py-2 font-semibold">Jednotlivá hodnocení a příčiny chyb ({rows.length})</summary>
    <p className="mb-3 text-muted-foreground">Pražský čas poslední změny, pokud je znám. U starších hlasů nebyly technické údaje zaznamenány.</p>
    <div className="max-h-96 overflow-auto"><table className="w-full min-w-[680px] text-left text-xs">
      <thead className="sticky top-0 bg-card"><tr>{['Čas a pokus','Služba','Známka','Zařízení','Jazyk a režim','Krok a stav','Důvod od uživatele'].map(t=><th key={t} className="p-2">{t}</th>)}</tr></thead>
      <tbody>{[...rows].sort((a,b)=>(b.changedAt||b.at)-(a.changedAt||a.at)).map((row,i)=>{
        const d=row.details
        return <tr className="border-t" key={i}>
          <td className="p-2">{when(row.changedAt||row.at)}<br/><code>{d?.reference}</code></td>
          <td className="p-2">{names[row.source]}</td><td className="p-2 font-bold">{row.stars} ★</td>
          <td className="p-2">{label(row.device)}</td><td className="p-2">{[row.target,row.model,label(d?.mode)].filter(Boolean).join(' · ')||'—'}</td>
          <td className="p-2">{[label(d?.step),label(d?.reason),d?.format,d?.codec,d?.release?'#'+d.release:'',
            d?.part&&d.parts?d.part+'/'+d.parts:'',d?.found!==undefined?'Shody '+d.found:''].filter(Boolean).join(' · ')||'—'}</td>
          <td className="p-2">{row.reason?reasonLabels[row.reason]:'—'}</td>
        </tr>
      })}</tbody>
    </table></div>
  </details>
}

export function ResultRatings() {
  const [links,setLinks]=useState<LinkReport[]>([])
  const [linksLimited,setLinksLimited]=useState(false)
  const [votes,setVotes]=useState<Vote[]>([])
  const [limited,setLimited]=useState(false)
  const [days,setDays]=useState('30')
  const [kind,setKind]=useState('')
  const [model,setModel]=useState('')
  const [target,setTarget]=useState('')
  const [version,setVersion]=useState(0)
  const [state,setState]=useState<'loading'|'ready'|'error'>('loading')
  useEffect(()=>{
    const controller=new AbortController()
    setState('loading')
    adminFetch('/api/result-feedback?days='+days,{signal:controller.signal,cache:'no-store'}).then(async response=>{
      if(!response.ok)throw Error()
      const data=await response.json()
      if(!controller.signal.aborted){setLinks(data.links||[]);setLinksLimited(!!data.linksLimited);setVotes(data.votes);setLimited(data.limited);setState('ready')}
    }).catch(()=>{if(!controller.signal.aborted)setState('error')})
    return ()=>controller.abort()
  },[days,version])
  const visible=votes.filter(v=>(!kind||v.source===kind)&&(!model||v.model===model)&&(!target||v.target===target))
  const report=summarizeVotes(visible)
  const select='min-h-10 rounded-lg border bg-background px-3 text-sm'
  return <section className="space-y-5 rounded-xl border bg-card p-4 text-sm sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-xl font-bold"><Star size={20}/> Hodnocení výsledků</h2>
      <Button variant="outline" type="button" className="gap-2" onClick={()=>setVersion(n=>n+1)}><RefreshCw size={15}/>Obnovit</Button>
    </div>
    <div className="flex flex-wrap gap-2">
      <select aria-label="Období" value={days} className={select} onChange={e=>{setDays(e.target.value);setTarget('')}}>
        {[7,30,90].map(n=><option key={n} value={n}>{n} dní</option>)}
      </select>
      <select aria-label="Služba" value={kind} className={select} onChange={e=>setKind(e.target.value)}>
        <option value="">Všechny služby</option>{surfaces.map(s=><option key={s} value={s}>{names[s]}</option>)}
      </select>
      <select aria-label="Kvalita" value={model} className={select} onChange={e=>setModel(e.target.value)}>
        <option value="">Všechny kvality</option><option value="standard">Standard</option><option value="premium">Premium</option>
      </select>
      <select aria-label="Jazyk titulků" value={target} className={select} onChange={e=>setTarget(e.target.value)}>
        <option value="">Všechny jazyky</option>
        {[...new Set([...votes.map(v=>v.target),...links.map(l=>l.language)].filter(Boolean))].sort().map(t=><option key={t} value={t}>{t}</option>)}
      </select>
    </div>
    {state==='loading'?<p role="status">Načítám hodnocení…</p>:state==='error'?<p role="alert">Hodnocení se nepodařilo načíst.</p>:
      !report.count?<p>Za zvolené období a filtry nejsou k dispozici žádná hodnocení.</p>:<>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {sections.map(([key,title])=>{
            const group=summarizeVotes(visible.filter(r=>voteCategory(r.source)===key))
            return <div key={key} className="border-s-2 border-primary/40 ps-3">
              <h3 className="font-semibold">{title}</h3>
              <p className="text-lg font-bold tabular-nums">{group.count?average(group.average)+' / 5':'—'}</p>
              <p className="text-xs text-muted-foreground">{group.count} hodnocení · {group.low} s 1–3 ★</p>
            </div>
          })}
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2 border-y py-4">
          <span>Hodnocení <b>{report.count}</b></span>
          <span>1–3 hvězdičky <b>{report.low}</b></span><span>Komentáře <b>{report.comments}</b></span>
        </div>
        <div className="grid gap-6 md:grid-cols-3">
          <div className="space-y-2">{[5,4,3,2,1].map(n=><div key={n} className="flex items-center gap-2">
            <span>{n} ★</span><div className="h-2 flex-1 rounded bg-muted"><div className="h-full rounded bg-amber-500" style={{width:100*report.distribution[n-1]/report.count+'%'}}/></div><b>{report.distribution[n-1]}</b>
          </div>)}</div>
          <Topics title="Co zlepšit (1–3)" counts={report.issues}/>
          <Topics title="Co funguje (4–5)" counts={report.strengths}/>
        </div>
        <div className="overflow-x-auto"><table className="w-full text-start">
          <thead><tr className="text-start"><th className="text-start">Služba</th><th>Počet</th><th>Průměr</th><th>1–3 ★</th></tr></thead>
          <tbody>{report.bySource.map(s=><tr key={s.source} className="border-t text-center">
            <td className="py-2 text-start">{names[s.source]}</td><td>{s.count}</td><td>{average(s.average)}</td><td>{s.low}</td>
          </tr>)}</tbody>
        </table></div>
        <Details rows={visible}/>
        <p className="text-muted-foreground">{limited && 'Zobrazeno jen posledních 3 000 hodnocení. '}Komentáře najdete níže mezi zprávami. U vyhledávání se počítá poslední hodnocení návštěvníka za den a typ výsledku.</p>
      </>}
      {state==='ready'&&<LinkSummary links={links.filter(r=>!target||r.language===target)} limited={linksLimited}/>}
  </section>
}
