'use client'

import { useState } from 'react'
import type { GenerationReport } from '@/lib/traffic/generation'
import { Panel, Kpi, Empty, fmt, pct, duration, languageName } from './traffic-ui'

const placements:Record<string,string>={
  search:'Hledání bez výsledků',results:'Výsledky hledání',catalog:'Katalog bez titulků',
  'catalog-results':'Katalog s titulky','season-results':'Seznam dílů',anime:'Anime bez titulků','anime-results':'Výsledky anime',
}
const labels:Record<string,string>={
  reading:'Načítání souboru',signin:'Výzva k přihlášení',verify:'Ověření e-mailu',quote:'Zobrazená cena',
  credits:'Nedostatek kreditů',ready:'Výběr jazyka',balance:'Načítání zůstatku',offline:'Nedostupný přepis',
  translator_offline:'Nedostupný překlad',store:'Přechod k nákupu',preview:'Spuštění ukázky',
  started:'Spuštění přepisu',encoding:'Příprava zvuku',transcribing:'Přepis zvuku',translating:'Překlad',
  afterPreview:'Hotová ukázka',silentPreview:'Ukázka bez řeči',silent:'Přepis bez řeči',translationPending:'Před překladem',
  notDownloaded:'Hotové titulky bez stažení',download:'Stažení nebo předání',remove:'Odebrání souboru',
  stopped:'Ruční zastavení',error:'Chyba',unknown:'Neurčený krok',
  desktop:'Počítač',mobile:'Mobil',tablet:'Tablet',other:'Jiné',short:'Do 10 minut',episode:'11 až 60 minut',
  film:'61 až 120 minut',long:'Přes 120 minut',
}
const reasons:Record<string,string>={
  ...labels,track:'Chybí zvuková stopa',format:'Nečitelný formát',codec:'Nepodporovaný kodek',duration:'Neplatná délka',
  audio:'Zpracování zvuku',account:'Přihlášení nebo ověření',provider:'Služba přepisu',preview:'Denní limit ukázky',
  limit:'Překročení schválené ceny',translation:'Chyba překladu',unconfirmed:'Nepotvrzený výsledek',
  trial:'Nárok zdarma vyčerpán',restart:'Nutný nový začátek',busy:'Služba je vytížená',
  storage:'Úložiště prohlížeče',network:'Spojení se serverem',
  expired:'Platnost ukázky vypršela',
  versions:'Vyčerpané překlady ukázky',
}
function problem(key:string){
  const [phase,reason]=key.split('-')
  return (labels[phase]??'Neurčený krok')+' · '+(reasons[reason]??'Jiná chyba')
}
function List({title,items}:{title:string;items:[string,number|string][]}) {
  return <section className="min-w-0">
    <h3 className="mb-2 font-semibold">{title}</h3>
    {!items.length ? <Empty>Zatím bez záznamu.</Empty> :
      <dl className="divide-y text-sm">{items.map(([name,value],i)=>
        <div className="flex items-start justify-between gap-3 py-1.5" key={i}>
          <dt>{name}</dt><dd className="text-right font-medium tabular-nums">{typeof value==='number'?fmt(value):value}</dd>
        </div>)}</dl>}
  </section>
}
const ordered=(data:Record<string,number>,label=(s:string)=>labels[s]??s.toUpperCase()):[string,number][] =>
  Object.entries(data).sort((a,b)=>b[1]-a[1]).map(([k,n])=>[label(k),n])
const tabs=['Průchod generátorem','Překážky a chyby','Zdroje a zařízení','Přepis a překlad']

export function GenerationAnalytics({report:g}:{report:GenerationReport}) {
  const [tab,setTab]=useState(0)
  const p=(key:string)=>g.people[key]??0
  const f=(key:string)=>g.files[key]??0
  const a=(key:string)=>g.actions[key]??0
  const funnel=[
    ['selected','Vybrali soubor'],['ready','Podařilo se načíst zvuk'],['started','Spustili celý přepis'],
    ['speech','Vznikl přepis s řečí'],['finished','Titulky ve zvoleném jazyce'],['downloaded','Stažení požadovaného SRT'],
  ]
  const bill=g.billing
  return <Panel title="Titulky z videa" note={g.days===1?'1 den měření':fmt(g.days)+' dní měření'}>
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi label="Otevřeli generátor" value={fmt(p('opened'))} hint={fmt(p('ready'))+' načetlo soubor'} />
      <Kpi label="Vyzkoušeli ukázku nebo přepis" value={fmt(p('tried'))} hint={fmt(p('preview'))+' spustilo ukázku'} />
      <Kpi label="Spustili celý přepis" value={fmt(p('start'))} hint={fmt(p('speech'))+' získalo přepis s řečí'} />
      <Kpi label="Narazili na chybu" value={fmt(p('error'))} hint={fmt(a('error'))+' chyb včetně ukázek'} />
    </div>
    <p className="mt-3 text-sm">Automatický překlad získalo <b>{fmt(p('translated'))}</b> návštěvníků. Celé SRT si stáhlo <b>{fmt(p('fullDownload'))}</b>.</p>
    <p className="my-3 text-xs text-muted-foreground">Nahoře počítáme návštěvníky jednou za den. Stejný člověk se může započítat v dalších dnech znovu. Data se obnovují při načtení přehledu nejvýše jednou za 10 minut.</p>
    <div className="mb-5 flex flex-wrap gap-1 border-b pb-3" role="group" aria-label="Přehled titulků z videa">
      {tabs.map((name,i)=><button type="button" key={name} aria-pressed={tab===i} onClick={()=>setTab(i)}
        className={'rounded-lg px-3 py-2 text-sm font-medium '+(tab===i?'bg-primary text-primary-foreground':'bg-muted hover:bg-muted/70')}>{name}</button>)}
    </div>
    {tab===0 && <div className="grid gap-6 lg:grid-cols-2">
      <section>
        <h3 className="mb-3 font-semibold">Od výběru souboru ke stažení</h3>
        <ol className="space-y-3">{funnel.map(([key,label],i)=>
          <li key={key}>
            <div className="mb-1 flex justify-between gap-2 text-sm"><span>{label}</span>
              <span className="shrink-0 tabular-nums"><b>{fmt(f(key))}</b>{i>0 && <span className="ml-3 text-muted-foreground">{pct(f(key),f(funnel[i-1][0]))}</span>}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{width:pctWidth(f(key),f('selected'))}}/></div>
          </li>)}</ol>
        <p className="mt-3 text-xs text-muted-foreground">Počítáme výběry souboru od začátku podrobného měření. Podíl je z předchozího kroku pro tentýž výběr během dne. Opakování přepisu nezvyšuje počet souborů.</p>
      </section>
      <List title="Ukázky a pokračování" items={[
        ['Spustili minutovou ukázku',f('preview')],['Dokončili ukázku',f('previewDone')],
        ['Získali ukázku s překladem',f('translatedPreview')],['Stáhli ukázku',f('sampleDownload')],
        ['Po ukázce spustili celý přepis',fmt(f('previewToFull'))+' · '+pct(f('previewToFull'),f('previewDone'))],
        ['Bez přihlášení spustili ukázku',f('guestPreview')],['Bez přihlášení získali titulky',f('guestDone')],
        ['Po ukázce bez přihlášení požádali o celé video',f('guestRequested')],
        ['Po ukázce bez přihlášení spustili celý přepis',fmt(f('guestToFull'))+' · '+pct(f('guestToFull'),f('guestDone'))],
        ['Spuštění celého přepisu včetně opakování',a('start')],['Výběry s opakováním',f('retry')],
        ['Stáhli část přepisu',f('partialDownload')],['Stáhli celý originál',f('originalDownload')],['Stáhli překlad',f('translatedDownload')],
      ]}/>
    </div>}
    {tab===1 && <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <List title="Poslední krok bez stažení výsledku" items={ordered(g.last)}/>
        <p className="text-xs text-muted-foreground">Po 30 minutách bez další akce. Poslední krok sám o sobě neříká, proč člověk nepokračoval. Zatím čekáme u {fmt(f('recent'))} výběrů.</p>
        <List title="Přístup a cena · počty výběrů" items={[
          ['Výzva k přihlášení',f('signin')],['Kliknutí na registraci',f('register')],['Kliknutí na přihlášení',f('login')],
          ['Výzva k ověření e-mailu',f('verify')],['Po výzvě se vrátili s ověřeným účtem',f('signedBack')],
          ['Chyběly kredity',f('credits')],['Otevřeli nákup',f('store')],['Po nedostatku kreditů spustili přepis',f('afterCredits')],
          ['Nepodařilo se načíst zůstatek',f('balance')],['Nedostupný přepis · návštěvníci',p('offline')],['Nedostupný překlad',f('translator_offline')],
        ]}/>
      </div>
      <div className="space-y-5">
        <List title="Chyby podle kroku a příčiny" items={ordered(g.problems,problem)}/>
        <List title="Co se stalo při zpracování" items={[
          ['Chyby během ukázky',a('previewError')],['Chyby po první části',a('laterPart')],['Výběry s chybou',f('error')],
          ['I přes chybu získali výsledek',f('recovered')],['Ruční zastavení',f('stopped')],['Přepis bez rozpoznané řeči',f('silent')],
        ]}/>
        <List title="Výběry s chybou podle formátu" items={ordered(g.errorFormats)}/>
      </div>
    </div>}
    {tab===2 && <div className="grid gap-6 lg:grid-cols-2">
      <section>
        <h3 className="font-semibold">Odkud přicházejí</h3>
        <p className="my-2 text-xs text-muted-foreground">Nabídku vidělo {fmt(p('offer'))} návštěvníků, kliklo na ni {fmt(p('click'))}. U každého umístění uvádíme návštěvníky, kteří ji viděli a poté na ni klikli.</p>
        <div className="overflow-x-auto"><table className="w-full text-right text-sm tabular-nums">
          <thead><tr><th className="text-left">Umístění</th><th>Viděli</th><th>Klikli</th><th>Podíl</th></tr></thead>
          <tbody>{Object.entries(g.placements).map(([k,s])=><tr key={k} className="border-t"><td className="py-2 text-left">{placements[k]}</td>
            <td>{fmt(s.seen)}</td><td>{fmt(s.clicked)}</td><td>{pct(s.clicked,s.seen)}</td></tr>)}</tbody>
        </table></div>
      </section>
      <section><h3 className="mb-3 font-semibold">Zařízení · počty výběrů</h3>
        <div className="overflow-x-auto"><table className="w-full text-right text-sm tabular-nums">
          <thead><tr><th className="text-left">Zařízení</th><th>Vybrali</th><th>Spustili</th><th>Hotovo</th><th>S chybou</th></tr></thead>
          <tbody>{Object.entries(g.devices).map(([k,d])=><tr key={k} className="border-t"><td className="py-2 text-left">{labels[k]}</td>
            <td>{fmt(d.selected)}</td><td>{fmt(d.started)}</td><td>{fmt(d.finished)}</td><td>{fmt(d.errors)}</td></tr>)}</tbody>
        </table></div>
      </section>
      <List title="Vybrané formáty" items={ordered(g.formats)}/>
      <List title="Kodek načtené zvukové stopy" items={ordered(g.codecs)}/>
    </div>}
    {tab===3 && <div className="grid gap-6 lg:grid-cols-2">
      <List title="Celé přepisy a kredity" items={[
        ['První soubor zdarma',f('free')],['Spuštěno v placeném režimu',f('paid')],
        ['Odečtené kredity jen za zvuk',bill.days===g.days?fmt(bill.credits):'Neúplná data'],
        ['Součet denních počtů účtů s odečtem',bill.days===g.days?fmt(bill.accounts):'Neúplná data'],
        ['Průměrný čas přepisu bez opakování',duration(a('timed')?a('seconds')/a('timed'):null)],
        ['Hodnocení celých výsledků',g.ratings.n?fmt(Math.round(10*g.ratings.sum/g.ratings.n)/10)+' / 5 · '+fmt(g.ratings.n)+'×':'–'],
      ]}/>
      <List title="Výběr jazyka a automatický překlad" items={[
        ['Změnili jazyk po načtení',f('language')],['Změnili kvalitu',f('quality')],['Jen původní jazyk',f('original')],
        ['Zvolili Standard',f('standard')],['Zvolili Premium',f('premium')],['Jazyk se shodoval',f('matched')],
        ['Překlad spuštěn',f('translating')],['Překlad dokončen',f('translated')],
      ]}/>
      <List title="Požadované jazyky při spuštění" items={ordered(g.targets,languageName)}/>
      <List title="Rozpoznané jazyky přepisu" items={ordered(g.languages,languageName)}/>
      <List title="Délka načtených souborů" items={ordered(g.lengths)}/>
    </div>}
  </Panel>
}

function pctWidth(n:number,total:number) {
  return (total?100*n/total:0)+'%'
}
