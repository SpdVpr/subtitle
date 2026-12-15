# Přepis zvuku na titulky

Stránka `/generate-subtitles` má sedm jazykových variant. Česká je na `/cs/generate-subtitles`. Odkaz v navigaci a návod fungují i bez klíče.

## Zprovoznění

1. V [DeepInfra](https://deepinfra.com/dash/keys) vytvořte klíč pro SubtitleBot. Zkontrolujte zůstatek a limity projektu. Model [Whisper Large V3 Turbo](https://deepinfra.com/openai/whisper-large-v3-turbo/api) používá rozhraní OpenAI Speech-to-Text provozované službou DeepInfra.
2. Nastavte serverovou proměnnou `DEEPINFRA_API_KEY` v lokálním souboru `.env.local` nebo v prostředí projektu ve Vercelu. Klíč nepatří do proměnných s předponou NEXT_PUBLIC. Restartujte lokální server nebo nasaďte novou verzi po změně prostředí.
3. `GET /api/generate-subtitles` vrací příznak `available`. Oznamuje přítomnost klíče, jeho platnost a zůstatek ověří až skutečný požadavek. Bez klíče stránka umožní pouze místní kontrolu souboru a ukáže cenu. Prázdné výsledky hledání nabízejí přechod na stránku. Pro automatický překlad se samostatně kontroluje `GET /api/translate-stream` a konfigurace běžného překladače.
4. Bez přihlášení zkuste minutovou ukázku na vlastní krátké nahrávce s řečí. Uložte SRT a ověřte text a časování. Ukázka nečerpá uživatelské kredity, požadavek u poskytovatele se účtuje. Přihlášení a ověření e-mailu se vyžadují při zpracování celého videa.

## Průběh

Prohlížeč přes Mediabunny a WebCodecs čte místní soubor po částech. Pokud neumí sám dekódovat AC-3 nebo E-AC-3, načte pro tyto stopy [rozšíření Mediabunny](https://mediabunny.dev/guide/extensions/ac3). Dekodér používá WebAssembly v místním web workeru. Při změnách zásad CSP zkontrolujte možnost spuštění tohoto workeru a WebAssembly. Pokud rozšíření není dostupné, ostatní podporované stopy zůstávají volitelné. Pro výstup je nutná podpora kódování do Opusu.

Po potvrzení odešle prohlížeč jen vybranou stopu v mono WebM/Opus. Server kontroluje délku a počet stop. Obraz, metadata a název původního souboru se neposílají. První rozpoznaný jazyk řeči se předává dalším částem téže stopy i po obnovení přerušeného přepisu v kartě. Titulky v původním jazyce lze stáhnout a otevřít v překladači. Překlad má vlastní cenu.

Minutová ukázka používá zvolený cílový jazyk, variantu a kvalitu Standard nebo Premium. Pokud se jazyk shoduje s rozpoznanou řečí, stačí přepis. Jinak prohlížeč automaticky požádá `POST /api/generate-subtitles/preview` o bezplatný překlad. Ten pracuje výhradně s přepisem první minuty uloženým pro konkrétního hosta nebo přihlášený účet. U ověřeného účtu čte dostupný kontext seriálu, ale krátkou ukázkou nepřepisuje poznámky k epizodě. Výsledek zachovává časování, je ke stažení vedle originálu a vyprší spolu se zdrojovou ukázkou. Neodečítá kredity ani nárok na první soubor. Při chybě překladu lze pokus zopakovat bez nového přepisu zvuku.

Host může během klouzavých 24 hodin vyzkoušet jednu novou nahrávku a dvě varianty jejího překladu. Dočasný náhodný klíč vyprší po 24 hodinách. Server v transakci kontroluje klíč, kombinaci sítě a prohlížeče i síťový limit tří hostů. Pro IPv6 se používá prefix /64. Identifikátory limitů jsou odvozené pomocí HMAC, bez uložení přímé IP v záznamech ukázek. Limity se čistí stejnou úlohou jako ostatní záznamy přepisů. Stejné prohlížeče ve sdílené síti se mohou překrývat. Ověřený účet používá původní denní limit na účet.

Dlouhé soubory se zpracovávají v pětiminutových částech, každá má až sekundu kontextu na obou koncích. Rozhoduje střed časového intervalu slova. Kontext se neúčtuje. Při 1,5 kreditu za započatou minutu stojí plná část nejvýše 7,5 kreditu. Dokončené úseky s řečí se účtují samostatně. Chyba poskytovatele nebo prázdný výsledek kredit neodečte. Při přerušení ponechte kartu otevřenou, abyste mohli pokračovat nebo si uložit získanou část.

Úspěšný výsledek se uloží ve stejné transakci jako odečet z `users.creditsBalance` a zápis do `credit_transactions`. Pro opakované požadavky uchovává server v soukromé kolekci `transcription_cache` časované úseky a zámek účtu. Shodné zakódované audio stejné části a účtu lze znovu načíst po 24 hodin od uložení bez dalšího odečtu. Vypršené záznamy maže stávající denní úloha `/api/cron/traffic-rollup`. Ověřte její běh po nasazení. Zvuk se v databázi ani v úložišti aplikace neukládá.

## První soubor zdarma

Nárok se ověřuje podle serverového záznamu registrace při zobrazení zůstatku i v transakci pro uplatnění výhody. Nové záznamy mají ID účtu. Původní záznamy se načítají podle userId. Chybějící ověření lze po přihlášení doplnit. Opakovaná registrace se shodným otiskem prohlížeče nedostane další bezplatný soubor. Samotná shoda IP nestačí. Shoda otisku může ovlivnit i různé osoby na stejném zařízení. U nových registrací se porovnávají i normalizované adresy Gmailu. Placené zpracování zůstává dostupné.

Ověřený účet se stejnou způsobilostí jako pro první překlad titulků má na výběr jedno zpracování zdarma. První možnost je překlad vlastního souboru titulků. Druhá je celý přepis videa včetně jednoho případného překladu Standard nebo Premium. Minutová ukázka je samostatná. Účtování dalších souborů se nemění.

Bezplatný režim vydává titulky po dokončení celého souboru. Do té doby server ukládá dílčí výsledky do neveřejné mezipaměti. Při dokončení přepisu obsahujícího řeč server v transakci znovu ověří nárok a označí stejný příznak `freeTranslationUsed` jako u běžného překladače. Dokončený přepis lze v rámci tohoto zpracování jednou přeložit zdarma. Server porovnává otisk SRT se záznamem daného účtu a po úspěšném překladu označí tuto možnost za využitou. Při závadě lze překlad v původní kartě zopakovat, dokud platí záznam v mezipaměti (24 hodin od zahájení videa).

## Překlad po přepisu

Po výběru jiného jazyka zpracuje generátor celé hotové SRT jednou přes `/api/translate-stream`. Sdílí s překladačem volbu Standard a Premium, jazykové varianty, paměť seriálu, účtování a obnovu přerušeného požadavku. Překladač obdrží přepis a volitelný název pro kontext. Rozpozná-li v něm epizodu, automaticky použije paměť seriálu pro daný účet a jazyk včetně varianty. Smazáním názvu před spuštěním lze epizodu přeložit samostatně. Pokud jazyk řeči odpovídá cíli nebo jde o minutovou ukázku, překlad se nespustí.

Překladač účtuje za každých započatých 20 titulků 0,5 kreditu v režimu Standard a 1,5 kreditu v režimu Premium. Pro výpočet stropu se předem počítá se 40 titulky za minutu. Pokud cena po přepisu překročí schválený limit, zůstane k dispozici původní SRT a možnost zkontrolovat novou cenu v překladači. První překlad zdarma platí pro obě kvality. Při ztrátě nároku mezi načtením a odesláním server nepovolí placený překlad s nulovým limitem.

## Měření používání

V administraci otevřete Návštěvnost a pod živým provozem najdete Titulky z videa. Přepínač Dnes nebo zvolené období platí pro celý přehled. Denní souhrn se přepočítá na vyžádání nejvýše jednou za 10 minut.

- Návštěvníka počítáme jednou za pražský den. Za vyzkoušení považujeme spuštění ukázky nebo celého přepisu. Nabídka ve vyhledávání se počítá při zobrazení alespoň poloviny tlačítka.
- Výběr souboru dostane náhodné ID v paměti stránky. Ukázka, změna stopy, přihlášení v jiné kartě i pokračování po chybě patří ke stejnému výběru. Nový výběr začíná znovu. Název souboru, titul, zvuk, dialogy ani text chyby do událostí nepatří.
- Přehled sleduje pořadí kroků ve stejném dni a pro stejný výběr. Při přechodu přes půlnoc nebo při ztrátě událostí může být postup neúplný. Starší události bez ID započítáváme jen do souhrnných počtů. Stažení znamená kliknutí na stažení SRT.
- Po 30 minutách bez další akce se u výběrů bez stažení požadovaného výsledku zobrazí poslední krok. Ten neurčuje důvod odchodu. Samostatně jsou vidět technické chyby, omezení, zastavení a pokračování po chybě.
- Skutečné odečty za zvuk čteme z deníku credit_transactions. Nezahrnují překlad ani nákup kreditů. Ostatní kroky jsou události prohlížeče a respektují vypnuté měření.

## Kontrola změn

- `npm run test:generation-analytics` ověřuje souhrn, pořadí kroků, přerušení, měření ukázky, soukromí i rozlišení originálu a překladu.

- `npm run test:registration-feedback` ověřuje ochranu při registraci, způsobilost starších účtů, souběh registrací, hodnocení, aktualizaci hlasů, soukromí komentářů a výpočet statistik.

- `npm run test:first-video` ověřuje společný nárok a bezplatné zpracování videa včetně přerušení, ticha, souběhu s překladem titulků, opakování a vazby na konkrétní SRT.

- `node --no-warnings --experimental-strip-types scripts/test-recovery.mjs` ověřuje předání vygenerovaného SRT do běžného překladače, volbu modelu, varianty, rozbor scén, paměť seriálu, cenový limit a opakování. Odpovědi poskytovatelů a databáze jsou simulované.

- `npm run test:generation` testuje výběr dekodéru, shodné časové značky slov, krátké repliky, předávání jazyka, hranice částí, fakturaci, chyby a opakované požadavky na náhradní databázi a simulovaném API.
- Po aktualizaci kodeků ověřte v Chromu MKV se zvukem E-AC-3 5.1, běžné MP4 s AAC a soubor s více stopami. Zkontrolujte náhled, délku, možnost přepnout stopu a časování po pěti minutách.
- `npm run test:locales`, `npm run test:traffic` a `npm run build` kontrolují lokalizaci, analytiku a produkční sestavení.
- V administraci v Návštěvnosti sledujte nabídku, proklik, přípravu souboru, ukázku, start, dokončení, stažení a chyby. Zobrazený počet spuštění zahrnuje i pokračování. Pro skutečné účtování je směrodatný záznam o odečtu kreditů.
