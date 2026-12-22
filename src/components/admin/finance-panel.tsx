'use client'

import {useEffect, useRef, useState} from 'react'
import {ArrowDownToLine, Loader2, RefreshCw} from 'lucide-react'
import {adminFetch} from '@/lib/admin-fetch'
import {paymentMethods, resultFor, type FinanceReport, type PaymentMethod, type Reason} from '@/lib/finance'
import {Button} from '@/components/ui/button'

const periods=[['measured','Měřené dny'],['today','Dnes'],['yesterday','Včera'],['7','7 dní'],['30','30 dní'],['month','Tento měsíc'],['custom','Vlastní období']]
const money=new Intl.NumberFormat('cs-CZ',{style:'currency',currency:'USD',currencyDisplay:'code'})
const small=new Intl.NumberFormat('cs-CZ',{style:'currency',currency:'USD',currencyDisplay:'code',minimumFractionDigits:2,maximumFractionDigits:5})
const local=new Intl.NumberFormat('cs-CZ',{style:'currency',currency:'CZK'})
const number=new Intl.NumberFormat('cs-CZ',{maximumFractionDigits:2})
const date=(day:string)=>day.split('-').reverse().map(v=>String(Number(v))).join('. ')
const time=(ms:number)=>new Date(ms).toLocaleString('cs-CZ',{timeZone:'Europe/Prague',dateStyle:'short',timeStyle:'short'})
const usd=(n?:number|null)=>n==null?'—':(Math.abs(n)>0&&Math.abs(n)<0.01?small:money).format(n)
const pct=(n?:number|null)=>n==null?'—':number.format(n)+' %'
const tone=(n?:number|null)=>n==null||n===0?'':n>0?'text-emerald-700 dark:text-emerald-400':'text-rose-700 dark:text-rose-400'
type Total=FinanceReport['total']
const methodNames:Record<PaymentMethod,string>={
  google_pay:'Google Pay', apple_pay:'Apple Pay', link:'Link', card:'Karta přímo', other:'Ostatní metody', unknown:'Nezjištěno',
}

function PaymentMethods({report}:{report:FinanceReport}){
  const {total,mobile}=report
  const rows=total.methods.filter(row=>row.orders || (row.method!=='other' && row.method!=='unknown'))
  const periods=[['Před úpravou',mobile?.before],['Po úpravě',mobile?.after]] as const
  return <section className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5" aria-labelledby="finance-methods">
    <h3 id="finance-methods" className="font-bold">Platební metody</h3>
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="min-w-0">
        <h4 className="mb-2 text-sm font-semibold">Ověřené nákupy na všech zařízeních</h4>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm tabular-nums">
            <thead className="text-muted-foreground"><tr>
              <th className="py-2 text-left">Metoda</th><th>Platby</th><th className="ps-2">Podíl</th><th className="ps-2">Tržby</th>
            </tr></thead>
            <tbody>{rows.map(row=><tr key={row.method} className="border-t">
              <th scope="row" className="py-2 pe-2 text-left font-medium">{methodNames[row.method]}</th>
              <td>{row.orders}</td>
              <td className="whitespace-nowrap ps-2">{total.orders?pct(100*row.orders/total.orders):'—'}</td>
              <td className="whitespace-nowrap ps-2 font-semibold">{usd(row.revenue)}</td>
            </tr>)}</tbody>
            <tfoot><tr className="border-t font-semibold"><th className="py-2 text-left">Celkem</th>
              <td>{total.orders}</td><td/><td className="whitespace-nowrap ps-2">{usd(total.revenue)}</td>
            </tr></tfoot>
          </table>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          Metodu určuje Stripe u zaplacené transakce. Podíl vychází z počtu nákupů. Tržby jsou před vratkami a poplatky.
        </p>
      </div>
      <div className="min-w-0">
        <h4 className="text-sm font-semibold">Dokončení platby na telefonu</h4>
        {mobile ? <>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Od {time(mobile.change)} se na telefonu otevírá pokladna bez předvolby Link.</p>
          <div className="my-3 grid gap-2 sm:grid-cols-2">
            {periods.map(([label,group])=>group && <div key={label} className="rounded-lg bg-muted/50 p-3">
              <div className="text-sm font-medium">{label}</div>
              <div className="my-1 text-xl font-bold tabular-nums">{group.opened?pct(100*group.paid/group.opened):'—'}</div>
              <p className="text-sm">{group.opened ? 'Zaplaceno '+group.paid+' z '+group.opened : 'Žádné měřené pokladny'}</p>
              {group.paid>0 && <p className="mt-1 text-xs text-muted-foreground">
                {group.methods.filter(row=>row.orders).map(row=>methodNames[row.method]+' '+row.orders).join(' · ')}
              </p>}
            </div>)}
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Počítáme podíl zaplacených pokladen ze všech měřených mobilních pokladen vytvořených od {time(mobile.start)} do {time(mobile.end)}.
            Úhrady počítáme do konce zvoleného období. Měření zařízení uchováváme 31 dní.
            {mobile.excluded>0 && <> Vynechané interní kontroly · {mobile.excluded}.</>}
          </p>
        </> : <p className="mt-2 text-sm text-muted-foreground">Pro toto období nejsou data o mobilních pokladnách k dispozici.</p>}
      </div>
    </div>
  </section>
}

function Stat({title,value,note,profit}:{title:string;value:string;note:string;profit?:number}){
  return <div className="min-w-0 rounded-xl border bg-card p-4">
    <div className="text-sm font-medium text-muted-foreground">{title}</div>
    <div className={'my-1 text-2xl font-bold tracking-tight tabular-nums '+tone(profit)}>{value}</div>
    <div className="text-xs leading-relaxed text-muted-foreground">{note}</div>
  </div>
}
function Details({rows}:{rows:[string,string][]}){
  return <dl className="mt-2 divide-y text-sm">
    {rows.map(([name,value])=><div key={name} className="flex flex-wrap justify-between gap-1 py-2">
      <dt>{name}</dt><dd className="ms-auto text-end font-semibold tabular-nums">{value}</dd>
    </div>)}
  </dl>
}
function CostCalculation({total:t}:{total:Total}){
  const [extra,setExtra]=useState('')
  const clean=extra.trim()
  const valid=!clean||/^\d{1,9}([,.]\d{1,4})?$/.test(clean)
  const amount=Number(clean.replace(',','.'))
  const adjusted=valid&&t.totals&&resultFor(t.revenue,t.refunds,t.fee,t.ai,amount)
  return <div className="rounded-xl border bg-card p-4 sm:p-5">
    <h3 className="font-bold">Výpočet za období</h3>
    <Details rows={[
      ['Prodej kreditů',usd(t.revenue)],
      ['Vratky k těmto prodejům',usd(t.missingFees?null:t.refunds)],
      ['Poplatky Stripe',usd(t.missingFees?null:t.fee)],
      ['Po poplatcích a vratkách',usd(t.missingFees||t.unmatched?null:t.revenue-t.fee-t.refunds)],
      ['Vercel AI Gateway · vykázáno',usd(t.reported||t.afterAI?t.ai:null)],
      ['Výsledek po AI a Stripe',usd(t.totals?.result)],
    ]}/>
    {t.converted>0&&<p className="mt-2 text-xs leading-relaxed text-muted-foreground">
      Počet plateb zúčtovaných v CZK · {number.format(t.converted)}. Poplatky {local.format(t.feeCzk)} přepočítáváme kurzem jednotlivých plateb.
    </p>}
    <label className="mt-4 block text-sm font-medium">Další náklady za období v USD
      <input className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3 text-base tabular-nums" inputMode="decimal" placeholder="Volitelné" maxLength={14}
        value={extra} onChange={e=>setExtra(e.target.value)} aria-invalid={!valid}/>
    </label>
    {!valid&&<p role="alert" className="mt-1 text-sm text-destructive">Zadejte nezápornou částku v USD.</p>}
    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Například přepis DeepInfra, OpenSubtitles nebo hosting. Částka je pouze pro tento výpočet a při změně období se vymaže.</p>
    {clean&&valid&&<p aria-live="polite" className="mt-3 text-sm font-bold">{adjusted?
      'Po dalších nákladech '+usd(adjusted.result)+' · marže '+pct(adjusted.margin):'Výpočet čeká na úplná data.'}</p>}
  </div>
}
function UsageDetails({total:t}:{total:Total}){
  const cost=(n:number)=>usd(t.reported||t.afterAI?n:null)
  const groups:[string,number,string][]=[['Zdarma',t.free,'bg-blue-600'],['Za kredity',t.paid,'bg-emerald-600'],['Ostatní',t.other,'bg-amber-500']]
  return <div className="min-w-0 rounded-xl border bg-card p-4 sm:p-5">
    <h3 className="font-bold">Za co platíme Vercelu</h3>
    <p className="mt-1 text-xs text-muted-foreground">Ceny z odpovědí AI Gateway · {number.format(t.reported)} oceněných volání · {number.format(t.operations)} operací</p>
    {t.ai>0&&<div className="mt-4 flex h-3 overflow-hidden rounded-full bg-muted" aria-hidden="true">
      {groups.map(([name,n,color])=><span key={name} className={color} style={{width:100*n/t.ai+'%'}}/>)}
    </div>}
    <dl className="mt-2 space-y-2 text-sm">
      {groups.map(([name,n,color])=><div key={name} className="flex flex-wrap items-center justify-between gap-2">
        <dt><span className={'me-2 inline-block size-2.5 rounded-full '+color}/>{name}</dt>
        <dd className="ms-auto tabular-nums">{t.ai>0&&<span className="me-3 text-muted-foreground">{pct(100*n/t.ai)}</span>}<b>{cost(n)}</b></dd>
      </div>)}
    </dl>
    <h4 className="mt-5 text-sm font-semibold">Stejné náklady podle režimu</h4>
    <Details rows={[['Standard',cost(t.standard)],['Premium',cost(t.premium)],['Editor',cost(t.editor)]]}/>
    <div className="mt-3 rounded-lg bg-muted/50 p-3 text-xs leading-relaxed">
      Zahrnujeme také ukázky, kontext a nedokončené operace. Na nedokončené operace připadá {cost(t.failed)}.
      {t.estimatedCount>0&&<> Odhad z tokenů {usd(t.estimate)} za {t.estimatedCount} dalších volání je mimo vykázané částky.</>}
    </div>
  </div>
}
function gaps(t:Total,first:string|null):Record<Reason,string>{
  return {
    before:first?'Celé dny s měřením máme od '+date(first)+'. Zvolte kratší období.':'Zatím nemáme celé období s měřením spotřeby.',
    unpriced:'Volání bez potvrzené ceny '+(t.estimatedCount+t.unknown)+', nezařazené operace '+t.unclassified+'.',
    missing:'Počet dokončených překladů převyšuje záznamy o využití AI o '+t.missingJobs+'.',
    stripe:'U '+t.missingFees+' plateb nelze ověřit poplatek nebo vypořádání Stripe.',
    unmatched:'Počet nesrovnalostí mezi úhradou a připsáním kreditů je '+t.unmatched+'.'
  }
}
function csv(report:FinanceReport){
  const decimal=(n:number|null|undefined)=>n==null?'':n.toFixed(6).replace('.',',')
  const rows=[['Den','Nákupy','Tržby USD','Vratky USD','Stripe USD','Vercel USD – vykázáno','Výsledek USD','Marže %','Překlady','Za kredity','Pokrytí',
      ...paymentMethods.flatMap(method=>[methodNames[method]+' nákupy',methodNames[method]+' tržby USD'])],
    ...report.daily.map(r=>[r.day,r.orders,decimal(r.revenue),decimal(r.refunds),decimal(r.fee),decimal(r.reported||!r.gaps.length?r.ai:null),
      decimal(r.totals?.result),decimal(r.totals?.margin),r.files,r.paidFiles,r.gaps.length?'Neúplné':r.day===report.today?'Dnes průběžně':'Zaznamenáno',
      ...r.methods.flatMap(row=>[row.orders,decimal(row.revenue)])])]
  const link=document.createElement('a')
  link.download='subtitlebot-finance-'+report.from+'-'+report.to+'.csv'
  link.href=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(row=>row.join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}

function Dashboard({report:r}:{report:FinanceReport}){
  const t=r.total
  const warnings=gaps(t,r.firstCompleteDay)
  const scale=Math.max(.01,...r.daily.map(d=>Math.abs(d.totals?.result||0)))
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
      <span>{date(r.from)} – {date(r.to)} · Praha · {r.today===r.to?'včetně dneška do '+time(r.asOf):'uzavřené dny'}</span>
      <button type="button" className="inline-flex min-h-11 items-center gap-2 font-semibold text-foreground underline underline-offset-4" onClick={()=>csv(r)}>
        <ArrowDownToLine size={16}/>Denní data CSV
      </button>
    </div>
    {!!t.gaps.length&&<div role="status" className="space-y-1 rounded-xl border border-amber-500/60 bg-amber-500/10 p-4 text-sm">
      <strong>Neúplná data · výsledek a marži za celé období nelze určit</strong>
      {t.gaps.map(k=><p key={k}>{warnings[k]}</p>)}
      <p>V denním rozpisu zůstávají dostupné dny s ověřenými údaji.</p>
    </div>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Stat title="Tržby za kredity" value={usd(t.revenue)} note={'Ověřené nákupy '+t.orders+' · kupující '+t.buyers}/>
      <Stat title="Vercel AI Gateway" value={usd(t.reported||t.afterAI?t.ai:null)}
        note={t.reported?number.format(t.reported)+' volání s cenou v USD':'Žádná zaznamenaná cena'}/>
      <Stat title="Zisk po AI a Stripe" value={usd(t.totals?.result)} profit={t.totals?.result}
        note={t.totals?'Před dalšími výdaji a daněmi':'Čeká na úplné podklady'}/>
      <Stat title="Marže po AI a Stripe" value={pct(t.totals?.margin)} profit={t.totals?.result}
        note={t.totals?.margin==null?'Bez tržeb či úplných dat není definována':'Z tržeb po vratkách'}/>
    </div>
    {t.afterAI&&!t.totals&&<p className="text-sm font-medium">Před poplatky a vratkami zbývá po odečtení AI {usd(t.afterAI.result)}.</p>}
    <p className="text-sm leading-relaxed text-muted-foreground">
      Porovnáváme prodej kreditů a spotřebu API ve stejném období. Zákazníci mohou čerpat i dříve nakoupené kredity.
      Přepis zvuku, OpenSubtitles, hosting a daně nejsou v těchto částkách zahrnuty.
    </p>
    <PaymentMethods report={r}/>
    {r.samples ? <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
      <h3 className="font-bold">Ukázky titulků a nákupy</h3>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-4">
        {[
          ['Nabídka před registrací',r.samples.invited],['Následné registrace',r.samples.registered],
          ['Účty s ukázkou',r.samples.accounts],['Z toho Premium',r.samples.premium],
          ['Stažení ukázky',r.samples.downloads],['Viděli nákup',r.samples.offers],
          ['Klikli na nákup po ukázce',r.samples.checkout],['Návraty k ukázce',r.samples.returns],
          ['Kupující po ukázce',r.samples.buyers],['Konverze na nákup',r.samples.accounts?pct(100*r.samples.buyers/r.samples.accounts):'—'],
          ['Tržby po ukázce',usd(r.samples.gross)],['Náklady na ukázky',usd(r.samples.spend)],
          ['Dokončení s využitím začátku',r.samples.finished],
          ['Změřené soubory',r.samples.files],['Stejný obsah a cílový jazyk',r.samples.repeats],['Shody importů do 48 h',r.samples.hits],
        ].map(([label,value])=><div key={label} className="min-w-0 border-t pt-2"><dt className="text-muted-foreground">{label}</dt><dd className="text-lg font-bold">{value}</dd></div>)}
      </dl>
      <p className="text-sm">Do 7 dnů nakoupilo {r.samples.weekBuyers} z {r.samples.matured} účtů s celým týdnem na rozhodnutí. Dokončení souboru po ukázce v prohlížeči zaznamenáno u {r.samples.full} lidí.</p>
      <p className="text-xs leading-relaxed text-muted-foreground">Od nasazení ukázek. Registrace se párují v témže prohlížeči a dni. Kroky v prohlížeči mohou chybět. Kupující a hrubé tržby zahrnují ověřené nákupy po ukázce ve zvoleném období. Shody importů mají stejná nastavení i rozsah překladu. Jejich vykázaná cena {usd(r.samples.potential)} je možná úspora před ověřením podmínek sdílení.</p>
    </section> : r.samples===null ? <p>Data o ukázkách se nepodařilo načíst.</p> : null}
    <div className="grid gap-4 lg:grid-cols-2">
      <CostCalculation key={r.from+r.to} total={t}/>
      <UsageDetails total={t}/>
    </div>
    <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
      <h3 className="font-bold">Výsledek po dnech</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[790px] text-end text-sm tabular-nums">
          <thead><tr className="text-right text-muted-foreground">{['Den','Platby','Tržby','Vratky','Stripe','Vercel','Výsledek','Marže','Překlady'].map(k=><th className="pb-3 ps-2 first:ps-0 first:text-left" key={k}>{k}</th>)}</tr></thead>
          <tbody>{[...r.daily].reverse().map(d=>{
            const profit=d.totals?.result
            return <tr key={d.day} className="border-t text-right">
              <th className="py-3 text-left font-medium">{d.day===r.today?'Dnes':date(d.day)}{d.gaps.length>0&&<small className="block text-muted-foreground">Neúplné</small>}</th>
              {[number.format(d.orders),usd(d.revenue),usd(d.refunds),usd(d.fee),usd(d.reported||!d.gaps.length?d.ai:null)].map((s,i)=><td key={i} className="whitespace-nowrap py-3 ps-2">{s}</td>)}
              <td className={'min-w-32 whitespace-nowrap py-3 ps-3 font-semibold '+tone(profit)}>
                {usd(profit)}
                {profit!=null&&<div aria-hidden="true" className="relative mt-1 h-1 rounded bg-muted">
                  <div className="absolute -top-0.5 left-1/2 h-2 w-px bg-foreground/30"/>
                  <div className={'absolute h-1 rounded '+(profit<0?'right-1/2 bg-rose-500':'left-1/2 bg-emerald-500')}
                    style={{width:(50*Math.abs(profit)/scale)+'%'}}/>
                </div>}
              </td>
              <td className="ps-2">{pct(d.totals?.margin)}</td><td className="ps-2">{d.files}</td>
            </tr>
          })}</tbody>
        </table>
      </div>
    </section>
    <section className="grid gap-4 sm:grid-cols-2">
      <div className="rounded-xl border bg-card p-4">
        <h3 className="font-bold">Prodeje a čerpání</h3>
        <Details rows={[
          ['Po odečtení samotného API',usd(t.afterAI?.result)],['Marže po odečtení samotného API',pct(t.afterAI?.margin)],
          ['Průměrná objednávka',usd(t.orderValue)],['Prodáno kreditů',number.format(t.sold)],
          ['Čerpání za překlady',number.format(t.spent)],['Přeložené soubory',number.format(t.files)],
          ['Z toho zdarma / za kredity',t.freeFiles+' / '+t.paidFiles],
          ['Průměrná cena API na placený překlad',usd(t.afterAI&&t.paidFiles?t.paid/t.paidFiles:null)]
        ]}/>
      </div>
      <div className="rounded-xl border bg-card p-4">
        <h3 className="font-bold">Jak čísla číst</h3>
        <p className="mt-2 text-sm leading-relaxed">Zisk po AI a Stripe tvoří tržby z potvrzených plateb po odečtení vratek, poplatků a cen z odpovědí Vercelu. Vratky patří ke dni prodeje. Případné kurzové rozdíly při vrácení peněz nejsou součástí výpočtu.</p>
        <p className="mt-2 text-sm leading-relaxed">Vercel zahrnuje jen zaznamenané operace SubtitleBotu. Odhady nezapočítáváme. Průměrná cena API je podíl nákladů operací za kredity a počtu dokončených placených překladů.</p>
        <p className="mt-3 text-xs text-muted-foreground">Poslední záznam AI v období · {r.latestUsage?time(r.latestUsage):'žádný'}<br/>Data k {time(r.asOf)} · výpočet až 1 min starý, poplatky Stripe až 5 min.</p>
      </div>
    </section>
  </>
}

export function FinancePanel({refresh}:{refresh:number}){
  const [period,setPeriod]=useState('measured')
  const [range,setRange]=useState({from:'',to:''})
  const [selected,setSelected]=useState('measured')
  const [data,setData]=useState<FinanceReport>()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [reload,setReload]=useState(0)
  const initial=useRef(false)
  useEffect(()=>{
    const controller=new AbortController()
    setBusy(true);setError('');setData(undefined)
    adminFetch('/api/admin/finance?period='+period,{cache:'no-store',signal:controller.signal})
      .then(async res=>{
        if(!res.ok)throw Error(String(res.status))
        const data:FinanceReport=await res.json()
        if(controller.signal.aborted)return
        setData(data)
        if(!initial.current){initial.current=true;setRange({from:data.from,to:data.to})}
      }).catch(e=>{
        if(!controller.signal.aborted)setError(e.message==='400'||e.message==='413'?'Vyberte platné období do 93 dní včetně dneška.':'Přehled se nepodařilo načíst. Zkuste obnovit data.')
      }).finally(()=>{if(!controller.signal.aborted)setBusy(false)})
    return ()=>controller.abort()
  },[period,reload,refresh])
  return <section className="min-w-0 space-y-4" aria-labelledby="finance-heading">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-2xl font-bold" id="finance-heading">Finance SubtitleBotu</h2>
      <Button variant="outline" type="button" disabled={busy} onClick={()=>setReload(n=>n+1)}><RefreshCw className="me-2 size-4"/>Obnovit data</Button>
    </div>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Období">
      {periods.map(([k,label])=><button type="button" key={k} aria-pressed={selected===k}
        onClick={()=>{setSelected(k);if(k!=='custom')setPeriod(k)}}
        className="min-h-11 rounded-lg border px-3 text-sm font-medium aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground">{label}</button>)}
    </div>
    {selected==='custom'&&<form className="flex flex-wrap items-end gap-3" onSubmit={e=>{
      e.preventDefault()
      setPeriod('custom&'+new URLSearchParams(range));setReload(n=>n+1)
    }}>
      {(['from','to'] as const).map(k=><label key={k} className="text-sm">{k==='from'?'Od':'Do'}
        <input required type="date" value={range[k]} max={data?.today} onChange={e=>setRange({...range,[k]:e.target.value})}
          className="mt-1 block min-h-11 rounded-lg border bg-background px-2 text-base"/></label>)}
      <Button type="submit" className="min-h-11">Zobrazit</Button>
    </form>}
    <p className="text-xs text-muted-foreground">Měřené dny zahrnují až sedm dní včetně dneška.{data?.firstCompleteDay?' První celý den měření byl '+date(data.firstCompleteDay)+'.':''}</p>
    {data?.total.gaps.includes('before')&&data.firstCompleteDay&&data.firstCompleteDay<=data.to&&<button type="button" className="min-h-11 font-medium text-primary underline" onClick={()=>{
      const covered={from:data.firstCompleteDay!,to:data.to}
      setRange(covered);setSelected('custom');setPeriod('custom&'+new URLSearchParams(covered))
    }}>Spočítat pouze pokryté dny od {date(data.firstCompleteDay)}</button>}
    {busy&&<p role="status" className="flex items-center gap-2 py-8"><Loader2 className="size-5 animate-spin"/>Ověřuji tržby, poplatky a náklady AI…</p>}
    {error&&<p role="alert" className="rounded-lg border border-destructive/50 p-4 text-sm">{error}</p>}
    {data&&<Dashboard report={data}/>}
  </section>
}
