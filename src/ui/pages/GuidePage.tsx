import { Fragment, useEffect, useRef, useState } from 'react';
import { MIN_TRAININGS as MIN } from '../../domain/ladder';
import { isShamed, Medal, Progress, ShameRank, Snail } from '../components/Rank';
import { BrandMark, NAV_ICONS, VersionTag } from '../components/MainNav';
import { ThemeSwitch } from '../components/ThemeSwitch';
import { MatchTimeline, TimelineBox } from '../components/GameTimeline';
import type { GameEvent, Match } from '../../domain/types';
import { toHash } from '../useHashRoute';

/**
 * Návod pro hráče (landing page, 10. 11. 2026): jak s appkou pracovat na telefonu u stolu – od přihlášení
 * po žebříček, s ukázkou zápisu skóre a cvičení na zkoušku. Vidí ho i nepřihlášený (`#/guide`).
 * Jména jsou z klubu, čísla ukázková. Ukázky jsou jen v prohlížeči, nic se neukládá.
 */
export function GuidePage({ signedIn, onBack }: { signedIn: boolean; onBack(): void }) {
  return (
    <main className="guide" aria-label="Návod pro hráče">
      <div className="g-wrap">
        <header className="g-top">
          <span className="g-brand-group">
            <a className="g-brand" href={toHash({ page: 'trainings' })} aria-label="Foos Lab – úvodní stránka">
              <BrandMark />
              Foos Lab
            </a>
            <VersionTag />
          </span>
          <span className="g-top-right">
            <span className="g-tag">Návod pro hráče · telefon u stolu</span>
            <ThemeSwitch />
            <button type="button" className="g-back" onClick={onBack}>
              {signedIn ? 'Zpět do appky' : 'Přihlásit se'}
            </button>
          </span>
        </header>

        <section className="g-hero" aria-labelledby="g-hero-title">
          <div>
            <p className="g-eyebrow">Trénink v telefonu</p>
            <h1 id="g-hero-title">
              Ťukni gól.
              <br />
              <em>Zbytek pohlídá appka.</em>
            </h1>
            <p className="g-lead">
              Foos Lab ti řekne, u kterého stolu hraješ, s kým a proti komu. Skóre zapisuješ ťuknutím přímo u stolu a po tréninku vidíš, jak jsi
              na tom v žebříčku.
            </p>
            <div className="g-facts">
              <span className="g-fact">
                <b>leg</b> do 6 gólů
              </span>
              <span className="g-fact">
                <b>Připraven?</b> před každou hrou
              </span>
              <span className="g-fact">
                <b>forma</b> za 28 dní
              </span>
            </div>
          </div>
          <div>
            <MirrorDemo />
            <p className="g-hint">Vyzkoušej si to: ťukej do polí. Konec legu appka pozná sama, ty ho jen potvrdíš.</p>
          </div>
        </section>

        <Toc />

        <div className="g-steps">
          <h2 className="g-group">Než začneš</h2>
          <Step n={1} label="Přihlášení" title="Přihlas se přezdívkou ze soupisky" phone={<LoginPhone />}>
            <p>Účet nezakládáš, už ho máš. Stačí znát svoji přezdívku přesně tak, jak je na soupisce klubu.</p>
            <ul className="g-list">
              <Li i="1">
                Napiš přezdívku a jako heslo <b>tu samou přezdívku</b>.
              </Li>
              <Li i="2">
                Appka tě hned požádá o <b>nové heslo</b>. Bez něj dál nepustí.
              </Li>
              <Li i="?">Neznáš svou přezdívku? Zeptej se admina nebo organizátora tréninku. Musí sedět přesně, i s velkými písmeny.</Li>
              <Li i="3">Zapomeneš heslo? Admin ho vrátí na přezdívku a ty si nastavíš nové.</Li>
              <Li i="☰">
                Vpravo nahoře je tvoje jméno: <b>menu účtu</b> s Můj profil, Návod, Tmavý režim, Změnit heslo a Odhlásit.
              </Li>
            </ul>
          </Step>

          <Step n={2} label="Moje hry" title="Kde hraješ, s kým a proti komu" phone={<MyGamesPhone />}>
            <p>
              Když trénink běží a hraješ na něm, otevře se appka rovnou v <b>Moje hry</b>: kolo, které je na řadě, jinak poslední dohrané. Mezi koly
              listuješ šipkami nebo ťuknutím na časovou osu, celý rozpis je v záložce Tréninky.
            </p>
            <ul className="g-list">
              <Li i="●">
                <b>Červená tečka</b> u Moje hry znamená, že jsi na řadě: stůl je volný a hráči jsou tu. Telefon jednou zavibruje a nezhasne, dokud neťukneš
                Připraven? (iPhone vibrovat neumí).
              </Li>
              <Li i="Z">
                Kolo vypadá jako v Rozpisu: čas, <b>název disciplíny</b>, do kolika se hraje, velké číslo tvého stolu a zápas. Pod tím proužek se stavem:
                „Na řadě“, „Hraje se“, „Dohráno“. Rámeček karty má barvu druhu kola (cvičení modře, zápasy a scénáře zeleně, simulace fialově): čárkovaný,
                když je kolo na řadě, plný, když se hraje. Časová osa nahoře má stejné barvy: odehraná kola plně, další světle, aktuální kolo je vyšší
                (na řadě čárkované) a ▼ ukazuje, které máš otevřené. Pravidla jsou pod otazníkem v kartě.
              </Li>
              <Li i="–">
                Když v kole nehraješ, je v kartě „Volno“. Po dohraném utkání je nad ním karta <b>Další kolo</b> (stůl, soupeři, nápověda pod otazníkem):
                buď „Na řadě · stůl N“ se zlatým tlačítkem <b>Otevřít ›</b> (ťuknout jde i kamkoli na kartu), nebo na co se čeká – „Čeká se na stůl“, „Čeká se na soupeře (jména)“.
              </Li>
              <Li i="❚❚">
                <b>Pauza</b> vypadá jako kolo, jen šedě a šrafovaně. Začne sama, jakmile se dohrají všechna utkání před ní. Do té doby je místo Dalšího kola
                karta „Další · Pauza“; když běží, je nahoře karta Pauza s odpočtem a s tím, co hraješ potom. Poslední minutu zezlátne: „Jdi ke stolu“.
              </Li>
              <Li i="★">
                Po tvém posledním kole ukáže karta <b>Tvůj trénink</b> dnešní místo, rozdíl skóre, legy, cvičení a posun v žebříčku.
              </Li>
              <Li i="?">
                Nevidíš Moje hry? Ukáže se, jen když běží trénink a jsi mezi přítomnými. Trénink zahajuje organizátor.
              </Li>
            </ul>
          </Step>

          <h2 className="g-group">U stolu</h2>
          <Step n={3} label="Hra" title="Připraven, zapisovat, potvrdit konec" phone={<FinishPhone />}>
            <p>
              Každé utkání má stejný průběh. Když je ťukaný výsledek dohraný, máš 15 s na kontrolu: potvrď konec hned, nebo výsledek oprav. Jinak utkání
              skončí samo. Rozcvička a výsledek zadaný číslem na notebooku samy neskončí, tam konec potvrď vždy.
            </p>
            <div className="g-flow">
              <div>
                <b>Připraven</b>Jakmile tvoje strana stojí u stolu, ťukni na „Připraven?“ ve velkém tlačítku své strany pod kartou kola – zezelená. Na koho
                se ještě čeká, je šedě čárkovaně. Až jsou připravení všichni, stejné tlačítko začne počítat góly.
              </div>
              <div>
                <b>Ťukat</b>Góly (v Dani za ztrátu i ztráty), kdo z vás zrovna má ruku volnou.
              </div>
              <div>
                <b>Potvrdit konec</b>Hned, nebo samo po 15 s. Průběh hry se ukáže hned po dohrání.
              </div>
              <div>
                <b>Otevřít</b>Po konci zůstane dohrané kolo s výsledkem a Průběhem; karta Další kolo nabídne Otevřít. Samo se nic nepřepne.
              </div>
            </div>
            <ul className="g-list">
              <Li i="!" red>
                Čas od chvíle, kdy jsi na řadě, do <span className="g-kbd">Připraven?</span> tvé strany se počítá do <b>Zdržovačů</b> (krok 10). Kdo je
                připravený dřív, nečeká na úkor sebe. U cvičení může Připraven? ťuknout kdokoli ze skupiny u stolu i za ostatní, stačí jeden telefon; rozhodčí
                může ohlásit kteroukoli stranu. Ťukl jsi omylem? Ťukni na zelené ✓ Připraven a ohlášení se zruší.
              </Li>
            </ul>
          </Step>

          <Step n={4} label="Rozcvička" title="Timer vede rozcvičku za tebe" phone={<WarmupPhone />}>
            <p>
              Když je Rozcvička v tréninku, bývá prvním kolem. Až jsou všichni u stolu připravení, běží odpočet 8:35 na všech telefonech stejně. Před každou ze sedmi fází máš 5 s
              na přípravu a appka ukáže, co přijde dál. Nic se nezapisuje.
            </p>
            <ul className="g-list">
              <Li i="1">Kroužení kolem míčku na dvojce: pravá a levá ruka, po směru i proti směru.</Li>
              <Li i="2">Na pětce absorbování, tic-tac nahrávky a postupka.</Li>
              <Li i="~">Na Androidu telefon na začátku fáze zavibruje. Safari na iPhonu vibrace neumí.</Li>
              <Li i="■">
                Rozcvička sama neskončí. Po odpočtu ťukni <b>Potvrdit konec</b>, jinak další utkání u stolu čeká.
              </Li>
            </ul>
          </Step>

          <Step n={5} label="Cvičení" title="Po každém pokusu ✓ nebo ✗" phone={<DrillDemo />}>
            <p>U cvičení se nepočítají góly, ale pokusy. Po každém ťukneš, jestli se povedl. Appka hlídá, kolikátý pokus to je, a po posledním ukáže výsledek.</p>
            <ul className="g-list">
              <Li i="✓">Popisky se mění podle cvičení: přihrávka povedená / nepovedená, střela gól / vedle, udržení bez ztráty / ztráta.</Li>
              <Li i="↶">
                Ťukl jsi vedle? <b>Zpět</b> vrátí poslední vlastní ťuknutí.
              </Li>
              <Li i="2">Ve dvojici se rozdělí obrazovka na dvě poloviny, každý hráč má svou.</Li>
              <Li i="20">Po konci cvičení je u stolu (v Moje hry i v rozpisu) výsledek každého hráče, třeba „14/20“.</Li>
              <Li i="#1">Po celé sérii appka ukáže, jestli je to tvůj nový osobní rekord nebo rekord klubu, jinak tvoje maximum. Rekordy najdeš i na svém profilu.</Li>
            </ul>
          </Step>

          <Step n={6} label="Zápasy" title="Každé kolo má svoje pravidlo" phone={<RulesPhone />}>
            <p>
              Zápas je leg do 6 gólů. Pravidlo kola uvidíš v Moje hry nad stolem. Pořadí dělá <b>rozdíl skóre</b>, takže se počítá každý gól, ne jen vyhraný
              leg.
            </p>
            <ul className="g-list">
              <Li i="D">
                <b>Daň za ztrátu:</b> ztráta z kontrolované pozice je zároveň gól soupeře. Ťukneš jen ztrátu, gól se soupeři přičte sám. Jen tady se zapisují ztráty a u stolu je vždy rozhodčí.
              </Li>
              <Li i="Z">
                <b>Zeď:</b> jeden tým nesmí riskovat (drží, nespěchá, střílí jen z jistoty), druhý ho musí prolomit. Kdo drží, má štítek „Zeď“.
              </Li>
              <Li i="0:3">
                <b>Scénářové starty</b> jako 0:3, 4:4 nebo 5:5: leg nezačíná od nuly. Ťukáš stav na stole, appka započítá jen
                odehrané góly. Ze 5:5 se hraje o 2 góly, nejvýš do 10. Při nerovném startu má strana s náskokem štítek „start 3“, ať je i po dohrání
                vidět, kdo začínal s kolika.
              </Li>
              <Li i="S">
                <b>Simulace</b> ligového kola: dva týmy, zápas na dva vítězné legy do 6 (BO3, třetí o 2 góly, nejvýš do 10), nebo na tři vítězné do 5
                (BO5, pátý o 2 góly, nejvýš do 8). Ťukají se góly v každém legu, ztráty se nezapisují.
              </Li>
              <Li i="R">
                <b>Rozhodčí</b> je ten, kdo v kole nehraje: hlídá Zeď a čas. <b>Daň za ztrátu</b> má rozhodčího u každého stolu vždy – čárkuje ztráty
                a rozhoduje sporné. Ztráty se zapisují jen v Dani.
              </Li>
              <Li i="▤">
                Celá pravidla kol i cvičení najdeš v záložce <b>Disciplíny</b>.
              </Li>
            </ul>
          </Step>

          <h2 className="g-group">Přehled a výsledky</h2>
          <Step n={7} label="Trénink" title="Celý trénink na jedné stránce" phone={<TrainingPhone />}>
            <p>
              Když trénink probíhá, záložka <b>Tréninky</b> ho otevře rovnou; jinak ukáže seznam. Přepínač <b>Klubové / Vlastní</b> nahoře: vlastní trénink
              (sám nebo ve dvou) založíš v části Vlastní tlačítkem <b>+ Vlastní trénink</b>. V tréninku je nahoře souhrn (Pořadí, Zdržovači, Simulace), pod ním
              celý rozpis kol.
            </p>
            <ul className="g-list">
              <Li i="✓">
                <b>Časová osa kol:</b> v kolečku je číslo kola v barvě druhu kola (cvičení, zápasy a scénáře, simulace); odehrané je plné s ✓, kolo, které se
                hraje, má plný kroužek a rámeček, kolo na řadě čárkovaný, další jsou světlé. Pauza má ❚❚ a šrafovaný pruh. Během tréninku se odehraná kola
                sbalí do řádku „Odehráno 3 kola“, ťuknutím je zase uvidíš.
              </Li>
              <Li i="▣">
                <b>Tvoje jméno</b> je tučně zlatě; odehraná a právě hraná kola, kde hraješ nebo rozhoduješ, mají vlevo zlatou čárku. Rozpis je jen ke čtení, výsledky zapisuješ v Moje
                hry. Na telefonu má každé kolo dlaždici se všemi stoly; velké číslo vlevo je číslo stolu. <b>Zlatě</b> je jen to, co se týká tebe, a úspěchy: vítězné skóre, vyhrané legy a tlačítko grafu s průběhem hry.
              </Li>
              <Li i="Σ">
                <b>Souhrn tréninku</b> řadí hráče jen podle tohoto tréninku: rozdíl skóre (G±), pak vyhrané legy (L+), góly (G+) a výhry v simulaci. Počítají se všechny legy včetně simulace. L− jsou
                prohrané legy; od +10 je rozdíl zeleně.
              </Li>
            </ul>
          </Step>

          <Step n={8} label="Průběh" title="Jak šel leg gól po gólu" phone={<ProgressPhone />}>
            <p>
              Každá ťuknutá hra má <b>Průběh</b>. V Moje hry je rozbalený hned po dohrání, v Trénincích ho otevře zlatá ikonka grafu u stolu.
            </p>
            <ul className="g-list">
              <Li i="↗">
                <b>Zápas:</b> čára jde nahoru, když dá gól levá strana, a dolů, když pravá. Tečka má barvu strany, která skórovala.
                V Dani je gól ze ztráty soupeře červený čárkovaný schod.
              </Li>
              <Li i="→">
                <b>Krátký scénář</b> (4:4, 4:5, 5:5) ukáže místo křivky stav gól po gólu, třeba 4:5 → 5:5 → 6:5, s časem každého gólu.
              </Li>
              <Li i="BO">
                Zápas na víc legů má nad grafem přepínač <b>Leg 1 · Leg 2 …</b>, vidíš vždy jeden graf.
              </Li>
              <Li i="✓">
                <b>Cvičení</b> porovná hráče u stolu: čára roste s každým povedeným pokusem (tečka v barvě hráče), nepovedený je červené kolečko.
              </Li>
            </ul>
          </Step>

          <Step n={9} label="Žebříčky" title="Jak jsi na tom napříč tréninky" phone={<LadderPhone />}>
            <p>
              Žebříčky mají tři části: <b>Zápasy</b>, <b>Cvičení</b> a <b>Zdržovači</b> (krok 10). Výchozí období je <b>forma</b>: tréninky za posledních
              28 dní.
            </p>
            <ul className="g-list">
              <Li i="1">
                <b>Zápasy</b> řadí rozdíl skóre (G±), pak vyhrané legy, góly a výhry v simulaci; sloupec, podle kterého se řadí, je podbarvený. První tři mají zlatou, stříbrnou a bronzovou medaili.
                Rozdíl je v Průměru zeleně při výrazném náskoku (od +1,5 na leg), jinak v plusu zlatě a v minusu červeně.
              </Li>
              <Li i="Ø">
                <b>Průměr</b> přepočítá na leg (znak ⌀ v záhlaví, např. G± ⌀ +0,4 na leg) a výhry na procenta – G± v souhrnu tréninku je naproti tomu rozdíl gólů za celý trénink; <b>Celkem</b> sčítá rozdíl a vyhrané / prohrané legy (L+ a L−, na telefonu v jednom sloupci „6 / 4“). Na
                telefonu jsou jen G± a výhry, všechny sloupce na notebooku a na stránce hráče.
              </Li>
              <Li i="▲">
                Šipka u pořadí ukazuje <b>posun po posledním tréninku</b>: ▲2 o dvě místa výš, ▼1 o místo níž. Své jméno najdeš zlatě.
              </Li>
              <Li i={<Progress have={2} need={MIN} />}>
                Pořadí dostaneš, až se zúčastníš aspoň <b>3 tréninků</b> v období. Do té doby jsi šedě pod čárou a tečky ukazují, kolik už jich máš.
              </Li>
              <Li i="⌖">
                <b>Cvičení</b> mají žebříček pro každé cvičení zvlášť: <b>Týmové</b> z klubových tréninků (a stejných cvičení ve dvou), <b>Solo/Duo</b> z vlastních tréninků. <b>Zápasy podle disciplín</b> (2v2, 1v1, Zeď …) jsou v Zápasech pod hlavní tabulkou: přepínač Vše / 2 na 2 / 1 na 1, pořadí stejně jako nahoře podle rozdílu skóre, pak vyhraných zápasů; Z+ / Z− a L+ / L− jsou vyhrané / prohrané zápasy a legy (na telefonu vždy v jednom sloupci).
              </Li>
              <Li i="›">
                Ťukni na jméno a uvidíš <b>stránku hráče</b>: umístění ve všech žebříčcích, rekordy a jak se mu dařilo trénink po tréninku. Svoji
                otevřeš v menu účtu přes Můj profil.
              </Li>
              <Li i="◉">
                <b>Profilová fotka</b>: v menu účtu otevři Můj profil a ťukni na Přidat fotku. Vyber jakoukoli fotku, posuň a přibliž ji, aby v kroužku bylo, co chceš, a ulož. Fotka se pak ukazuje u tvého jména v žebříčcích, v souhrnu tréninku a v Moje hry. Kdo fotku nemá, má v kroužku první písmeno jména.
              </Li>
            </ul>
          </Step>

          <Step n={10} label="Zdržovači" title="Kdo nechá ostatní čekat" phone={<LadderPhone start="delays" label="Ukázka: Zdržovači" />}>
            <p>
              Zdržovači měří, jak dlouho kdo nechá ostatní čekat: od chvíle, kdy jsou volní hráči i stůl a utkání je na řadě, do ťuknutí na{' '}
              <b>Připraven?</b>. Každý hráč dostane čekání své strany (u cvičení svoje), takže připravený tým nepyká za soupeře.
            </p>
            <ul className="g-list">
              <Li i="Σ">
                Najdeš je pod souhrnem tréninku a jako třetí část žebříčku. V Průměru se řadí podle čekání na utkání, v Celkem podle součtu čekání.
              </Li>
              <Li i={<Snail />} red>
                Ten úplně první dostane červený kroužek, šneka a štítek <b>Brzda</b>, ale jen když se na něj čekalo průměrně aspoň 2 minuty. V žebříčku platí jako jinde: pořadí až od 3 tréninků.
              </Li>
              <Li i="⏱">
                Jak se šnekovi vyhnout: jakmile je tvoje utkání na řadě, jdi ke stolu a ťukni <b>Připraven?</b> v Moje hry.
              </Li>
            </ul>
          </Step>
        </div>

        <section className="g-faq" aria-labelledby="g-faq">
          <h2 id="g-faq">Když něco nejde</h2>
          <dl>
            <dt>Ťukl jsem gól na špatnou stranu.</dt>
            <dd>↶ Zpět vrátí tvoje poslední ťuknutí. Když už je leg dohraný, dej Opravit a zápis se znovu odemkne.</dd>
            <dt>Ťukl jsem Připraven? omylem.</dt>
            <dd>Ťukni na zelené ✓ Připraven, ohlášení se zruší. Jde to, dokud se nezačne hrát.</dd>
            <dt>Zapisujeme dva najednou, nepřepíšeme se?</dt>
            <dd>Ne. Každé ťuknutí se přičte, telefony se mezi sebou hned srovnají. Zapisovat smí kdokoli z hráčů u stolu i rozhodčí.</dd>
            <dt>Nahoře svítí „Bez spojení“.</dt>
            <dd>
              Vidíš poslední uložený stav. Ťukej dál: telefon si zápisy pamatuje a odešle je, až se spojení vrátí, i když appku mezitím zavřeš. Zápisy
              starší než den se už neodešlou a appka na to upozorní.
            </dd>
            <dt>Píše to „Neuloženo – zkouším znovu“.</dt>
            <dd>Zápis se zatím nepodařilo odeslat a appka to zkouší sama. Nic neopakuj, hraj dál.</dd>
            <dt>Objevilo se „Je k dispozici nová verze appky“.</dt>
            <dd>
              Ťukni <b>Obnovit</b>. Když appka napíše, že bez obnovení nejde pokračovat, obnov ji hned. Neodeslané změny zůstanou v telefonu a odešlou se
              po obnovení.
            </dd>
          </dl>
        </section>

        <footer className="g-foot">
          <span>Foos Lab · trénink, rozpis a žebříček klubu</span>
          <span>Jména z klubu, čísla jsou ukázková</span>
        </footer>
      </div>
    </main>
  );
}

/** Rozcestník pod úvodem: skupiny a kroky jako v návodu. */
const TOC: [string, [number, string][]][] = [
  ['Než začneš', [[1, 'Přihlášení'], [2, 'Moje hry']]],
  ['U stolu', [[3, 'Hra'], [4, 'Rozcvička'], [5, 'Cvičení'], [6, 'Zápasy']]],
  ['Přehled a výsledky', [[7, 'Trénink'], [8, 'Průběh'], [9, 'Žebříčky'], [10, 'Zdržovači']]],
];

/** Posun na krok bez změny adresy (adresy appky jsou v #, kotva by otevřela „Stránka nenalezena“). */
function scrollToId(id: string) {
  const el = document.getElementById(id);
  const target = el?.closest('section') ?? el;
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target?.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
}

const TOC_IDS = [...TOC.flatMap(([, steps]) => steps.map(([n]) => `g-s${n}`)), 'g-faq'];

/** Který krok právě čteš: poslední, jehož začátek je nad čárou pod rozcestníkem; na konci stránky poslední. */
function currentStep(nav: HTMLElement | null): string | null {
  const line = Math.max((nav?.getBoundingClientRect().bottom ?? 0) + 24, window.innerHeight * 0.3);
  if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2 && window.scrollY > 0) return TOC_IDS[TOC_IDS.length - 1];
  let cur: string | null = null;
  for (const id of TOC_IDS) {
    const sec = document.getElementById(id)?.closest('section');
    if (sec && sec.getBoundingClientRect().top <= line) cur = id;
  }
  return cur;
}

/** Rozcestník: na notebooku přichycený nahoře jako jeden řádek, aktuální krok zvýrazněný. */
function Toc() {
  const nav = useRef<HTMLElement>(null);
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      setActive(currentStep(nav.current));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  // Úzký notebook: když se řádek nevejde, posunout ho k aktuálnímu kroku.
  useEffect(() => {
    const el = nav.current;
    const btn = el?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!el || !btn || el.scrollWidth <= el.clientWidth) return;
    const left = btn.getBoundingClientRect().left - el.getBoundingClientRect().left;
    if (left < 0 || left + btn.offsetWidth > el.clientWidth) el.scrollLeft += left - 16;
  }, [active]);
  const item = (id: string, content: React.ReactNode) => (
    <button key={id} type="button" aria-current={active === id ? 'step' : undefined} onClick={() => scrollToId(id)}>
      {content}
    </button>
  );
  const groups: [string, [string, React.ReactNode][]][] = [
    ...TOC.map(([group, steps]): [string, [string, React.ReactNode][]] => [
      group,
      steps.map(([n, label]): [string, React.ReactNode] => [
        `g-s${n}`,
        <>
          <b>{n}</b> {label}
        </>,
      ]),
    ]),
    ['Potíže', [['g-faq', 'Když něco nejde']]],
  ];
  return (
    <nav ref={nav} className="g-toc" aria-label="Obsah návodu">
      {groups.map(([group, items]) => (
        <div key={group} className={items.some(([id]) => id === active) ? 'g-toc-group g-toc-on' : 'g-toc-group'}>
          <span className="g-toc-label">{group}</span>
          <div className="g-toc-items">{items.map(([id, content]) => item(id, content))}</div>
        </div>
      ))}
    </nav>
  );
}

function Step({ n, label, title, phone, children }: { n: number; label: string; title: string; phone: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="g-step" aria-labelledby={`g-s${n}`}>
      <div className="g-copy">
        <p className="g-num">
          {n} · {label}
        </p>
        <h3 id={`g-s${n}`}>{title}</h3>
        {children}
      </div>
      {phone}
    </section>
  );
}

function Li({ i, red, children }: { i: React.ReactNode; red?: boolean; children: React.ReactNode }) {
  return (
    <li>
      <i className={red ? 'g-r' : undefined}>{i}</i>
      <span>{children}</span>
    </li>
  );
}

type Tab = 'my' | 'trainings' | 'ladder' | 'disciplines';
const TABS: [Tab, string][] = [
  ['my', 'Moje hry'],
  ['trainings', 'Tréninky'],
  ['ladder', 'Žebříčky'],
  ['disciplines', 'Disciplíny'],
];

/** Spodní lišta ukázkového telefonu se stejnými ikonami jako appka. */
function TabBar({ on, dot }: { on: Tab; dot?: boolean }) {
  return (
    <div className="g-tabbar" aria-hidden="true">
      {TABS.map(([k, label]) => (
        <span key={k} className={[k === on ? 'g-on' : '', dot && k === 'my' ? 'g-dot' : ''].filter(Boolean).join(' ') || undefined}>
          {NAV_ICONS[k]}
          {label}
        </span>
      ))}
    </div>
  );
}

function Phone({ time, title, sub, tab, dot, label, fixed, children }: { time: string; title: string; sub?: string; tab?: Tab; dot?: boolean; label?: string; fixed?: boolean; children: React.ReactNode }) {
  return (
    <div className={fixed ? 'g-phone g-fixed' : 'g-phone'} aria-label={label} aria-hidden={label ? undefined : true}>
      <div className="g-screen">
        <div className="g-sbar">
          <span>{time}</span>
          <span>{tab === 'my' && label ? 'Moje hry' : ''}</span>
        </div>
        <div className="g-shead">
          <b>{title}</b>
          {sub && <span>{sub}</span>}
        </div>
        <div className="g-sbody">{children}</div>
        {tab && <TabBar on={tab} dot={dot} />}
      </div>
    </div>
  );
}

/* ── Ukázka: zápis legu (zrcadlo stolu) ── */
type Scen = 'normal' | 'tax' | 's44' | 's55';
const SCEN: Record<Scen, { a: number; b: number; rule: string; label: string }> = {
  normal: { a: 0, b: 0, rule: 'Normální leg · do 6 gólů', label: 'Normální leg' },
  // Ztráty jen v Dani za ztrátu (18. 11. 2026): ztráta = gól soupeře, u stolu rozhodčí.
  tax: { a: 0, b: 0, rule: 'Daň za ztrátu · ztráta = gól soupeře', label: 'Daň' },
  s44: { a: 4, b: 4, rule: 'Start 4:4 · do 6 gólů', label: 'Start 4:4' },
  s55: { a: 5, b: 5, rule: 'Start 5:5 · o 2 góly, strop 10', label: 'Start 5:5' },
};
type Key = 'a' | 'b' | 'la' | 'lb';
const END_WAIT = 15;

/** Konec legu v ukázce (stejná pravidla jako v appce: do 6; 5:5 o 2 góly nebo strop 10). */
const legDone = (scen: Scen, a: number, b: number) =>
  scen === 's55' ? a >= 10 || b >= 10 || (Math.max(a, b) >= 7 && Math.abs(a - b) >= 2) : a >= 6 || b >= 6;

function MirrorDemo() {
  const [scen, setScen] = useState<Scen>('normal');
  const fresh = (s: Scen) => ({ a: SCEN[s].a, b: SCEN[s].b, la: 0, lb: 0 });
  const [m, setM] = useState(fresh('normal'));
  const [hist, setHist] = useState<Key[]>([]);
  const [locked, setLocked] = useState(false);
  // Dohraný leg čeká na Potvrdit konec nejdéle 15 s, pak skončí sám (jako v appce).
  const [left, setLeft] = useState(END_WAIT);
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    if (!locked || confirmed) return;
    if (left <= 0) {
      setConfirmed(true);
      return;
    }
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [locked, confirmed, left]);
  const reset = (s: Scen) => (setScen(s), setM(fresh(s)), setHist([]), setLocked(false), setConfirmed(false), setLeft(END_WAIT));
  const tax = scen === 'tax';
  // Daň: ztráta strany je hned gól soupeře.
  const taxed = (k: Key): Key | null => (tax ? (k === 'la' ? 'b' : k === 'lb' ? 'a' : null) : null);
  const tap = (k: Key) => {
    if (locked) return;
    const g = taxed(k);
    const next = { ...m, [k]: m[k] + 1, ...(g ? { [g]: m[g] + 1 } : {}) };
    setM(next);
    setHist([...hist, k]);
    if (legDone(scen, next.a, next.b)) setLocked(true);
  };
  const undo = () => {
    const k = hist.at(-1);
    if (!k) return;
    const g = taxed(k);
    setM({ ...m, [k]: m[k] - 1, ...(g ? { [g]: m[g] - 1 } : {}) });
    setHist(hist.slice(0, -1));
    setLocked(false);
    setConfirmed(false);
    setLeft(END_WAIT);
  };
  return (
    <Phone time="18:42" title="3. kolo · stůl 2" sub={SCEN[scen].rule} tab="my" label="Ukázka: zápis zápasu na telefonu">
      <div className="g-scen" role="group" aria-label="Scénář">
        {(Object.keys(SCEN) as Scen[]).map((s) => (
          <button key={s} type="button" aria-pressed={s === scen} onClick={() => reset(s)}>
            {SCEN[s].label}
          </button>
        ))}
      </div>
      <div className="g-mirror">
        <div className="g-side g-l">
          <div className="g-who">
            Dejv + Milan
            <br />
            vlevo
          </div>
          <button type="button" className="g-goal" aria-label="Gól vlevo" disabled={locked} onClick={() => tap('a')}>
            <b>{m.a}</b>
            <small>+1 gól</small>
          </button>
          {tax && (
            <button type="button" className="g-loss" aria-label="Ztráta vlevo" disabled={locked} onClick={() => tap('la')}>
              +1 ztráta<b>{m.la}</b>
            </button>
          )}
        </div>
        <div className="g-side g-r">
          <div className="g-who">
            Osky + Denys
            <br />
            vpravo
          </div>
          <button type="button" className="g-goal" aria-label="Gól vpravo" disabled={locked} onClick={() => tap('b')}>
            <b>{m.b}</b>
            <small>+1 gól</small>
          </button>
          {tax && (
            <button type="button" className="g-loss" aria-label="Ztráta vpravo" disabled={locked} onClick={() => tap('lb')}>
              +1 ztráta<b>{m.lb}</b>
            </button>
          )}
        </div>
      </div>
      {locked && (
        <div className="g-done" role="status">
          {confirmed ? `Konec potvrzen ${m.a}:${m.b} · uloženo` : `Leg dohrán ${m.a}:${m.b} · skončí samo za ${left} s`}
        </div>
      )}
      <div className="g-mrow">
        {locked ? (
          <>
            <button type="button" onClick={undo}>
              Opravit
            </button>
            {confirmed ? (
              <button type="button" className="g-go" onClick={() => reset(scen)}>
                Otevřít další kolo
              </button>
            ) : (
              <button type="button" className="g-go" onClick={() => setConfirmed(true)}>
                Potvrdit konec
              </button>
            )}
          </>
        ) : (
          <button type="button" disabled={!hist.length} onClick={undo}>
            ↶ Zpět
          </button>
        )}
      </div>
    </Phone>
  );
}

/* ── Ukázka: cvičení 20 pokusů ✓ / ✗ ── */
const TRIES = 20;
function DrillDemo() {
  const [tries, setTries] = useState<boolean[]>([true, true, false, true, true, false, true, true, true, false, true, true]);
  const ok = tries.filter(Boolean).length;
  const end = tries.length >= TRIES;
  const add = (v: boolean) => !end && setTries([...tries, v]);
  return (
    <Phone time="18:14" title="Penalta proti brankáři" sub="stůl 3 · varianta 1" label="Ukázka: zápis cvičení">
      <div className="g-card">
        <div className="g-att">
          <b>
            {ok} z {tries.length}
          </b>
          <span>{end ? 'všech 20 pokusů' : `pokus ${tries.length + 1} / ${TRIES}`}</span>
        </div>
        <div className="g-tries" aria-hidden="true">
          {tries.map((t, i) => (
            <i key={i} className={t ? undefined : 'g-x'} />
          ))}
        </div>
      </div>
      <div className="g-okfail">
        <button type="button" className="g-ok" aria-label="Gól" disabled={end} onClick={() => add(true)}>
          ✓<small>gól</small>
        </button>
        <button type="button" className="g-no" aria-label="Vedle" disabled={end} onClick={() => add(false)}>
          ✗<small>vedle</small>
        </button>
      </div>
      {end && (
        <div className="g-done" role="status">
          Hotovo {ok} z {TRIES} · skončí samo za 15 s
        </div>
      )}
      <div className="g-mrow">
        <button type="button" disabled={!tries.length} onClick={() => setTries(tries.slice(0, -1))}>
          ↶ Zpět
        </button>
      </div>
    </Phone>
  );
}

/* ── Ukázka: průběh legu (skutečná komponenta – křivka) ── */
const DEMO_NAMES = { dejv: 'Dejv', milan: 'Milan', osky: 'Osky', denys: 'Denys' };
const DEMO_MATCH = { id: 'guide', kind: 'doubles', block: 'league', sideA: ['dejv', 'milan'], sideB: ['osky', 'denys'] } as unknown as Match;
// Obrat: Osky + Denys vedou 0:2, Dejv + Milan vyhrají 6:4 (čas v s od zahájení).
const DEMO_EVENTS: GameEvent[] = (
  [['B', 35], ['B', 80], ['A', 125], ['A', 190], ['A', 230], ['B', 270], ['A', 315], ['B', 350], ['A', 410], ['A', 455]] as const
).map(([k, t], i) => ({ id: `g${i}`, itemId: 'guide', at: t * 1000, kind: 'goal', side: k, delta: 1 }));

function ProgressPhone() {
  return (
    <Phone time="19:06" title="Stůl 2 · Normální leg" sub="Dejv + Milan vs Osky + Denys · 6:4" tab="my" label="Ukázka: průběh legu" fixed>
      <div className="g-card g-progress">
        <TimelineBox count={DEMO_EVENTS.length} open>
          <MatchTimeline match={DEMO_MATCH} events={DEMO_EVENTS} from={0} to={470_000} names={DEMO_NAMES} />
        </TimelineBox>
      </div>
    </Phone>
  );
}

/* ── Statické obrazovky ── */
/** Pravidla zápasových kol (PRD 4.3, 4.5) jako výpis v Disciplínách. */
function RulesPhone() {
  const rules: [string, string][] = [
    ['Normální leg', 'do 6 gólů'],
    ['Daň za ztrátu', 'ztráta = gól soupeře'],
    ['Zeď', 'jeden drží, druhý láme'],
    ['Start 0:3', 'do 6 gólů'],
    ['Start 4:4', 'do 6 gólů'],
    ['Start 5:5', 'o 2 góly, nejvýš 10'],
    ['Simulace', 'BO3 do 6 / BO5 do 5'],
  ];
  return (
    <Phone time="18:30" title="Disciplíny" sub="zápasy · pravidla kol" tab="disciplines">
      <div className="g-card g-rules">
        {rules.map(([n, v]) => (
          <span key={n} className="g-rule">
            <b>{n}</b>
            <span>{v}</span>
          </span>
        ))}
      </div>
    </Phone>
  );
}

function LoginPhone() {
  return (
    <Phone time="18:02" title="Foos Lab" sub="Přihlášení">
      <div className="g-field">
        Přezdívka<span className="g-in">Dejv</span>
      </div>
      <div className="g-field">
        Heslo<span className="g-in">••••</span>
      </div>
      <span className="g-bigbtn">Přihlásit</span>
      <div className="g-card" style={{ marginTop: 8 }}>
        <span className="g-k">Poprvé?</span>
        <span>Heslo je tvoje přezdívka. Hned potom si nastavíš vlastní.</span>
      </div>
    </Phone>
  );
}

function MyGamesPhone() {
  return (
    <Phone time="18:36" title="Moje hry" sub="Úterý 10. 11. · kolo 3 z 14" tab="my" dot>
      {/* Kolo na řadě: čárkovaný rámeček v barvě druhu, Připraven? ve zrcadle stolu (23. 11. 2026). */}
      <div className="g-card g-hot g-turn">
        <span className="g-k">
          <span>3. kolo · stůl 2</span>
          <span className="g-pill">na řadě</span>
        </span>
        <span className="g-vs">
          Dejv + Milan <span className="g-pill g-blue">Zeď</span>
          <br />
          <span>proti</span> Osky + Denys
        </span>
      </div>
      <div className="g-mirror g-ready" style={{ flex: 'none' }}>
        <div className="g-side g-l">
          <div className="g-who">Dejv + Milan</div>
          <div className="g-goal g-go">Připraven?</div>
        </div>
        <div className="g-side g-r">
          <div className="g-who">Osky + Denys</div>
          <div className="g-goal g-wait">čeká se</div>
        </div>
      </div>
      <div className="g-card">
        <span className="g-k">
          <span>4. kolo · stůl 1</span>
          <span>potom</span>
        </span>
        <span className="g-vs" style={{ fontSize: 13 }}>
          Luky + Ondra <span>proti</span> David K + Lavi
        </span>
        <span>
          <span className="g-pill g-red">rozhodčí</span> Daň za ztrátu – čárkuješ ztráty
        </span>
      </div>
    </Phone>
  );
}

function FinishPhone() {
  // 3. kolo je Zeď – ztráty se zapisují jen v Dani (18. 11. 2026).
  const side = (cls: string, who: string, goals: number) => (
    <div className={`g-side ${cls}`}>
      <div className="g-who">{who}</div>
      <div className="g-goal" style={{ minHeight: 120 }}>
        <b>{goals}</b>
        <small>gólů</small>
      </div>
    </div>
  );
  return (
    <Phone time="18:51" title="3. kolo · stůl 2" sub="hraje se 7:12">
      <div className="g-mirror" style={{ flex: 'none' }}>
        {side('g-l', 'Dejv + Milan', 6)}
        {side('g-r', 'Osky + Denys', 4)}
      </div>
      <div className="g-done">Leg dohrán 6:4 · skončí samo za 12 s</div>
      <span className="g-bigbtn">Potvrdit konec</span>
      <span className="g-ghostbtn">Opravit</span>
    </Phone>
  );
}

function WarmupPhone() {
  return (
    <Phone time="18:05" title="Rozcvička" sub="stůl 1 · fáze 3 / 7">
      <div className="g-timer">
        <b>0:42</b>
        <span>zbývá ve fázi</span>
      </div>
      <p className="g-phase">Levá ruka · po směru</p>
      <div className="g-bar">
        <i style={{ width: '30%' }} />
      </div>
      <div className="g-card">
        <span className="g-k">Další</span>
        <span>Levá ruka · proti směru</span>
      </div>
      <div className="g-card">
        <span className="g-k">Celkem</span>
        <span>zbývá 6:18 z 8:35</span>
      </div>
    </Phone>
  );
}

function TrainingPhone() {
  return (
    <Phone time="18:58" title="Úterý 10. 11." sub="18:00 · 8 hráčů · 4 stoly · kolo 3 z 14" tab="trainings">
      {/* Rozpis jako v appce (23. 11. 2026): číslo kola na ose v barvě druhu, hrané kolo s plným rámečkem, moje kola se zlatou čárkou, jméno zlatě. */}
      <ol className="g-tl">
        <li className="g-past">
          <span className="g-dot">✓</span>
          <span className="g-rw g-fold">
            <b>Odehráno 2 kola</b>
            <small>zobrazit</small>
          </span>
        </li>
        <li className="g-now">
          <span className="g-dot">3</span>
          <span className="g-rw g-tile g-mine">
            <span className="g-ttop">
              <b>Normální leg</b>
              <b>18:20</b>
            </span>
            <small>8 min</small>
            <span className="g-tt">
              <span>
                Stůl 2 · <em>Dejv</em> + Milan vs Osky + Denys
              </span>
              <b>6:4</b>
            </span>
          </span>
        </li>
        <li className="g-pz">
          <span className="g-dot">❚❚</span>
          <span className="g-rw g-pause">
            <span className="g-ttop">
              <b>Pauza 10 min</b>
              <b>18:29</b>
            </span>
          </span>
        </li>
        <li>
          <span className="g-dot">4</span>
          <span className="g-rw g-tile g-mine">
            <span className="g-ttop">
              <b>Daň za ztrátu</b>
              <b>18:39</b>
            </span>
            <small>8 min</small>
            <span className="g-tt">
              <span>
                Stůl 1 · Luky + Ondra vs David K + Lavi · rozhodčí <em>Dejv</em>
              </span>
            </span>
          </span>
        </li>
      </ol>
      <div className="g-card">
        <span className="g-k">
          <span>Souhrn tréninku</span>
          <span>G± · L+</span>
        </span>
        {(
          [
            [1, 'Dejv', '+5 · 2'],
            [2, 'Milan', '+5 · 2'],
            [3, 'Lavi', '+1 · 1'],
          ] as const
        ).map(([r, n, v]) => (
          <span key={r} className="g-sum">
            <b>{r}</b>
            <span>{n}</span>
            <span>{v}</span>
          </span>
        ))}
      </div>
    </Phone>
  );
}

type LadderPart = 'matches' | 'solo' | 'delays';
const LADDER_PARTS: [LadderPart, string][] = [
  ['matches', 'Zápasy'],
  ['solo', 'Cvičení'],
  ['delays', 'Zdržovači'],
];

/** Ukázka žebříčku: tři části jako v appce – medaile, čára „od 3 tréninků“ s tečkami, Zdržovači se šnekem. */
function LadderPhone({ start = 'matches', label = 'Ukázka: žebříček' }: { start?: LadderPart; label?: string }) {
  const [part, setPart] = useState<LadderPart>(start);
  // [jméno, pod jménem, hodnota, tréninky (pod 3 = pod čárou), já]
  const matches: [string, string, string, number, boolean?][] = [
    ['Lavi', '21 legů · 71 %', '+1,9', 6],
    ['Milan', '18 legů · 61 %', '+1,1', 5],
    ['Dejv', '12 legů · 50 %', '+0,4', 4, true],
    ['Osky', '16 legů · 44 %', '−0,3', 5],
    ['Luky', '3 legy · 67 %', '+1,3', 1],
    ['Denys', '7 legů · 57 %', '+0,9', 2],
  ];
  const solo: [string, string, string, number, boolean?][] = [
    ['Milan', '5 tréninků', '17,2 / 20', 5],
    ['Lavi', '6 tréninků', '16,0 / 20', 6],
    ['Dejv', '4 tréninky', '14,6 / 20', 4, true],
    ['Osky', '3 tréninky', '13,4 / 20', 3],
    ['Ondra', '2 tréninky', '18,0 / 20', 2],
  ];
  // [jméno, utkání, čekání ⌀]
  const delays: [string, string, string][] = [
    ['Ondra', '9 utkání', '4:12'],
    ['Luky', '7 utkání', '3:05'],
    ['Osky', '11 utkání', '2:40'],
    ['Dejv', '8 utkání', '0:55'],
    ['Lavi', '12 utkání', '0:00'],
  ];
  const ranked = (rows: [string, string, string, number, boolean?][]) => {
    const cut = rows.findIndex((r) => r[3] < MIN);
    return rows.map(([n, sub, v, tr, me], i) => {
      const low = cut >= 0 && i >= cut;
      return (
        <Fragment key={n}>
          {i === cut && <div className="g-cut" />}
          <div className={['g-rank', me ? 'g-me' : '', low ? 'g-low' : ''].filter(Boolean).join(' ')}>
            <span className="g-rk">{low ? <Progress have={tr} need={MIN} /> : <Medal place={i + 1} />}</span>
            <span className="g-n">
              {n}
              <small>{sub}</small>
            </span>
            <span className="g-v">{v}</span>
          </div>
        </Fragment>
      );
    });
  };
  return (
    <Phone
      time="21:10"
      title="Žebříčky"
      sub={part === 'solo' ? 'Udržení míče na pětce · góly, víc je lépe' : part === 'delays' ? 'forma · čekání na připravenost' : 'forma · průměr · 14. 10. – 10. 11.'}
      tab="ladder"
      label={label}
    >
      <div className="g-seg g-seg-btn" role="group" aria-label="Část žebříčku">
        {LADDER_PARTS.map(([k, text]) => (
          <button key={k} type="button" aria-pressed={k === part} className={k === part ? 'g-on' : undefined} onClick={() => setPart(k)}>
            {text}
          </button>
        ))}
      </div>
      <div>
        {part === 'matches' && ranked(matches)}
        {part === 'solo' && ranked(solo)}
        {part === 'delays' &&
          delays.map(([n, sub, v], i) => {
            const [mm, ss] = v.split(':').map(Number);
            const shamed = isShamed(i + 1, (mm * 60 + ss) * 1000);
            return (
              <div key={n} className={shamed ? 'g-rank g-shame' : 'g-rank'}>
                <span className="g-rk">
                  <ShameRank place={i + 1} shamed={shamed} />
                </span>
                <span className="g-n">
                  <span className="delay-who">
                    {n}
                    {shamed && <Snail big />}
                    {shamed && <span className="shame-tag">Brzda</span>}
                  </span>
                  <small>{sub}</small>
                </span>
                <span className={shamed ? 'g-v g-bad' : 'g-v'}>{v}</span>
              </div>
            );
          })}
      </div>
    </Phone>
  );
}
