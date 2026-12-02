import { lookupReliability, reliabilityText } from "@/lib/reliability";

/**
 * Badge « Registre » : la rédaction figure au registre de presse (Vera, via Hyphe).
 * Discret ; le détail (nom inscrit, famille) est dans l'info-bulle.
 */
export function ReliabilityBadge({ url }: { url: string | null | undefined }) {
  const entry = lookupReliability(url);
  if (!entry) return null;
  return (
    <span
      className="ml-1 inline-flex items-center rounded-sm px-1 text-[0.68rem] font-medium tracking-wide text-ok ring-1 ring-ok/40"
      title={`Inscrit au registre de presse : ${reliabilityText(entry)}. Le registre signale une rédaction reconnue, il ne dit pas qu'elle a raison.`}
    >
      ✓ Registre
    </span>
  );
}
