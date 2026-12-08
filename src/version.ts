/**
 * Kompatibilita verzí appky. Zvyš o 1, když nová verze nesmí běžet vedle starší:
 *  - změna algoritmu rozpisu (každý telefon si rozpis počítá sám – různé verze by ukazovaly různé sestavy),
 *  - změna databáze nebo jejích funkcí, kterou starší verze neumí.
 * Telefon se starší kompatibilitou pak bez obnovení nepustí dál; běžná nová verze jen nabídne obnovení.
 */
// 2 (11. 11. 2026): vlastní trénink (format 'practice', migrace 26) – starší verze by ho brala jako klasický trénink.
// 3 (11. 11. 2026): 20 pokusů místo 10 a Čistá desítka (migrace 27) – starší verze by s plným počtem 10
//   zapisovaly jinak a výsledky na čas by ukazovala jako počty.
// 4 (18. 11. 2026): simulace ligového kola po legech (BO3 do 6 / BO5 do 5) – starší verze by do legu 1
//   zapisovala sety a formát BO5 by při uložení tréninku smazala.
// 5 (18. 11. 2026): délka kola zápasu z doby míčku (trainings.ball_sec, migrace 30) – starší verze by
//   ukazovala jiné časy a při uložení tréninku doby míčků smazala.
// 6 (18. 11. 2026): připravenost místo Zahájit (play_times.ready, ready_item, migrace 31) – starší verze by
//   utkání zahajovala sama a připravenost by neviděla.
// 7 (18. 11. 2026): Daň za ztrátu vždy s rozhodčím (méně stolů v kole Daně), ztráty jen v Dani – starší
//   verze by počítala jiný rozpis a ztráty nabízela i jinde.
// 8 (30. 11. 2026): simulace ligy (migrace 34, sim_league / sim_lineups / penalty_shots) – starší verze by
//   simulaci ligy ukazovala jako starou simulaci ve vlnách a zápis kapitánů by neznala.
// 9 (8. 12. 2026): ukončení simulace ligy (league_end, migrace 35) – starší verze by ukončenou simulaci
//   ukazovala jako čekající na zápis a rozpis by měl fáze navíc.
//   Stejná verze (8. 12. 2026): cvičení s koly navíc plní stoly – starší verze by počítala jiný rozpis.
export const COMPAT = 9;
