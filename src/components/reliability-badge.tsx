import { lookupReliability, reliabilityText } from "@/lib/reliability";

/**
 * Badge « Registre » : la rédaction figure au registre de presse (Vera, via Hyphe).
 * Discret ; le détail (nom inscrit, famille) est dans l'info-bulle.
 */
export function ReliabilityBadge({ url, compact = false }: { url: string | null | undefined; compact?: boolean }) {
  const entry = lookupReliability(url);
  if (!entry) return null;
  if (compact) {
    return (
      <span className="ml-0.5 text-ok" title={`Inscrit au registre de presse : ${reliabilityText(entry)}`} aria-label="inscrit au registre de presse">
        ✓
      </span>
    );
  }
  return (
    <span
      className="ml-1 inline-flex items-center rounded-sm px-1 text-[0.68rem] font-medium tracking-wide text-ok ring-1 ring-ok/40"
      title={`Inscrit au registre de presse : ${reliabilityText(entry)}. Le registre signale une rédaction reconnue, il ne dit pas qu'elle a raison.`}
    >
      ✓ Registre
    </span>
  );
}
