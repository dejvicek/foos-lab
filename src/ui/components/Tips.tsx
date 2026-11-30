import { TIP_KINDS, type TipKind, type TipLine } from '../../domain/tips';

const LABEL = Object.fromEntries(TIP_KINDS.map((k) => [k.id, k.label])) as Record<TipKind, string>;

/** Ikona řádku taháku: ▶ co děláš, ✓ počítá se, ! pozor, ⇄ střídání, ✎ zápis. */
export function TipIcon({ kind }: { kind: Exclude<TipKind, 'sub'> }) {
  return (
    <span className={`ti ti-${kind}`} role="img" aria-label={LABEL[kind]}>
      {kind === 'go' ? (
        <svg viewBox="0 0 9 10" aria-hidden="true">
          <path d="M0 0l9 5-9 5z" />
        </svg>
      ) : (
        TIP_KINDS.find((k) => k.id === kind)!.symbol
      )}
    </span>
  );
}

/**
 * Tahák disciplíny (27. 11. 2026): pár krátkých řádků s ikonou, doplněk (`sub`) odsazený pod předchozím.
 * Pod otazníkem kola (Moje hry, rozpis) i na stránce Disciplíny.
 */
export function Tips({ lines }: { lines: readonly TipLine[] }) {
  return (
    <ul className="tips" aria-label="Tahák">
      {lines.map((l, i) =>
        l.kind === 'sub' ? (
          <li key={i} className="tip-sub">
            {l.text}
          </li>
        ) : (
          <li key={i}>
            <TipIcon kind={l.kind} />
            <span>{l.text}</span>
          </li>
        ),
      )}
    </ul>
  );
}
