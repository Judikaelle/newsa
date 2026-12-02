import { costInfo, type CostKind } from "@/lib/costs";

/** Coût estimé d'une action, et avertissement si la session Claude est presque épuisée. */
export function CostHint({ cost, className = "" }: { cost: CostKind; className?: string }) {
  const { text, warning } = costInfo(cost);
  if (!text && !warning) return null;
  return (
    <span className={`block text-xs ${className}`}>
      {text && (
        <span className="text-muted" title="Estimation : appels à ton abonnement Claude et crédits ScrapeCreators (voir Réglages → Consommation)">
          {text}
        </span>
      )}
      {warning && <span className="block font-medium text-warn">{warning}</span>}
    </span>
  );
}
