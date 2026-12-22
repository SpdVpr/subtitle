'use client'
import {useState} from 'react'
import {adminFetch} from '@/lib/admin-fetch'
import {exitReasons, type CheckoutReport, type ExitReason} from '@/lib/traffic/checkout'
import {Panel} from './traffic-ui'

const devices=['Telefon','Počítač','Tablet','Neurčeno']
const sources=['Obchod','Překladač','Po výsledku','Dávka']
const reasons:Record<ExitReason,string>={
  exit_price:'Cena', exit_method:'Chybějící platební metoda', exit_loading:'Pokladna se nenačetla',
  exit_declined:'Platba zamítnuta', exit_later:'Nákup později', exit_other:'Jiné',
}
export function CheckoutPanel(){
  const [data,setData]=useState<CheckoutReport>()
  const [period,setPeriod]=useState(7)
  const [status,setStatus]=useState<'idle'|'busy'|'failed'>('idle')
  async function load(days:number){
    setPeriod(days);setStatus('busy');setData(undefined)
    try{
      const response=await adminFetch('/api/admin/traffic/checkout?days='+days,{cache:'no-store'})
      if(!response.ok)throw Error()
      setData(await response.json());setStatus('idle')
    }catch{setStatus('failed')}
  }
  return <Panel title="Cesta k platbě ve Stripe" note="Od zavedení měření">
    <div className="flex flex-wrap gap-2">
      {[1,7,30].map(days=><button type="button" className="rounded-lg border px-3 py-2 aria-pressed:bg-muted"
        disabled={status==='busy'} aria-pressed={!!data&&days===period} key={days} onClick={()=>void load(days)}>
        {days===1?'Posledních 24 hodin':days+' dní'}
      </button>)}
    </div>
    {status==='busy'&&<p role="status">Načítám přehled…</p>}
    {status==='failed'&&<p role="alert">Přehled se nepodařilo načíst. Zkuste kratší období.</p>}
    {data&&<>
      <div className="my-3 overflow-x-auto">
        <table className="w-full min-w-[790px] text-right text-sm tabular-nums">
          <thead><tr>{['Způsob','Kliknutí','Pokladna','Přijata','Přechod','Odchod','Zpět','Zrušení','Návrat','Zaplaceno'].map(k=><th className="p-1 first:text-left" key={k}>{k}</th>)}</tr></thead>
          <tbody>{[data.total,...data.devices,...data.sources].map((r,i)=><tr className="border-t first:font-semibold" key={i}>
            <th className="py-2 text-left">{['Celkem',...devices,...sources][i]}</th>
            {[r.intent,r.created,r.received,r.redirect,r.left,r.back,r.cancel,r.returned,r.paid].map((n,j)=><td key={j}>{n}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <p className="text-sm">Opakovaný požadavek {data.total.retry} · Blokované okno {data.total.popup} · Ruční pokračování {data.total.fallback} · Chyba {data.total.errors} · Čekání na potvrzení {data.total.pending}</p>
      <h3 className="mt-5 font-semibold">Proč lidé nedokončili platbu</h3>
      <div className="my-2 overflow-x-auto">
        <table className="w-full min-w-[510px] text-right text-sm tabular-nums">
          <thead><tr>{['Důvod',...devices,'Celkem'].map(label=><th className="p-1 first:text-left" key={label}>{label}</th>)}</tr></thead>
          <tbody>
            <tr className="border-t font-semibold"><th className="py-2 text-left">Zobrazení otázky</th>
              {[...data.devices,data.total].map((row,i)=><td key={i}>{row.surveyed}</td>)}
            </tr>
            {exitReasons.map(reason=><tr key={reason} className="border-t">
              <th className="py-1 text-left font-normal">{reasons[reason]}</th>
              {[...data.devices,data.total].map((row,i)=><td key={i}>{row.reasons[reason]}</td>)}
            </tr>)}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Dobrovolné odpovědi po návratu nebo zrušení. Počítáme první odpověď u každé vytvořené pokladny bez ověřené úhrady. Důvod uvádí uživatel.</p>
      <p className="mt-2 text-xs text-muted-foreground">Každý pokus počítáme jednou v každém kroku. Pokladnu vytvořil server, přijetí odkazu hlásí prohlížeč. Odchod ze stránky sledujeme ve stejné kartě. Nemáme potvrzení načtení formuláře Stripe. Zpět znamená návrat přes historii. Zrušení a návrat jsou samostatné cíle přesměrování. Zaplacení dokládá platba s připsanými kredity. Zařízení a zdroje jsou dva pohledy na stejné pokusy.</p>
    </>}
  </Panel>
}
