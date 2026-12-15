# Jazykové verze SubtitleBotu

Hlavní anglická verze zůstává bez předpony. Čeština používá stávající stránky pod /cs a společné slovníky ve sdílených komponentách. Indonéština, arabština, španělština, francouzština a brazilská portugalština používají společné stránky pod src/app/[locale]. Administrace zůstává samostatná.

## Údržba textů

- Klíčem je anglický text. Funkce tr nahradí značky %1, %2 a další předanými hodnotami. Věty překládejte jako celek. Nepřekládejte hodnoty formulářů, API kódy, názvy filmů ani obsah souborů.
- Na serveru používejte serverSite, v klientských komponentách useSite. Nové texty přidejte do každého jazykového slovníku v messages. Pro klientské komponenty zařaďte klíče i do messages/browser.json. Do stránky se posílá pouze klientská část vybraného jazyka.
- Interní odkazy a návraty po přihlášení procházejí localPath. Jazyk rozhraní je nezávislý na sourceLanguage a targetLanguage. Změnu jazyka webu řeší switchPath.
- U nové stránky zkontrolujte seznam veřejných nebo soukromých adres v site.ts, směrování v src/app/[locale]/[...segments]/page.tsx a případné doplnění sitemapy.
- Po změnách spusťte npm run test:locales, npm run test:traffic a npm run build. Při kontrole nové lokalizace projděte i návrat po přihlášení, mobilní zobrazení a ceník. Modelové překlady vznikly lokálně pomocí modelů OPUS-MT a byly částečně ručně upraveny. Delší texty včetně právních dokumentů vyžadují jazykovou kontrolu.

## Import z OpenSubtitles

Hledání a kontrola dostupnosti pracují s metadaty. Teprve uživatelův požadavek na import vyvolá pokus o stažení. U vyhledávače server ověřuje podepsaný identifikátor souboru, u katalogu ověřuje příslušnost souboru ke konkrétnímu titulu v aktuálním vzorku. Při změně vzorku může být potřeba obnovit stránku.

Souběžné žádosti o stejný soubor se slučují v jedné instanci serveru. Po dokončení se odpověď ani dočasná adresa na serveru neuchovávají. Prohlížeč může znovu použít rozpracovaný soubor ve stejné kartě. Při vyčerpání kvóty server zohledňuje údaj o obnovení vrácený poskytovatelem. Tato úspora nezvyšuje smluvní kvótu. Počet pokusů, opětovných použití a nedostupných importů je ve statistikách administrace.

Pro ověření bez volání poskytovatele spusťte npm run test:import a npm run test:catalog.

Domovská stránka, překladač, vyhledávání a katalog mají vlastní stránky ve složce [locale], aby na mobilu nestahovaly kód ostatních nástrojů. Po sestavení lze porovnat velikosti úvodních souborů příkazem `node scripts/measure-initial-load.mjs`.
