'use client'

import { useEffect, useState } from 'react'
import { RefreshCw, Star } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'
import { names, surfaces, summarizeVotes, type Vote, type Reason } from '@/lib/result-feedback'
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

export function ResultRatings() {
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
      if(!controller.signal.aborted){setVotes(data.votes);setLimited(data.limited);setState('ready')}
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
        {[...new Set(votes.map(v=>v.target).filter(Boolean))].sort().map(t=><option key={t} value={t}>{t}</option>)}
      </select>
    </div>
    {state==='loading'?<p role="status">Načítám hodnocení…</p>:state==='error'?<p role="alert">Hodnocení se nepodařilo načíst.</p>:
      !report.count?<p>Za zvolené období a filtry nejsou k dispozici žádná hodnocení.</p>:<>
        <div className="flex flex-wrap gap-x-6 gap-y-2 border-y py-4">
          <strong>{average(report.average)} / 5</strong><span>Hodnocení <b>{report.count}</b></span>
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
        <p className="text-muted-foreground">{limited && 'Zobrazeno jen posledních 3 000 hodnocení. '}Komentáře najdete níže mezi zprávami. U vyhledávání se počítá poslední hodnocení návštěvníka za den a typ výsledku.</p>
      </>}
  </section>
}
