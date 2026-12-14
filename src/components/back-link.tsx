"use client";

/** « ← Retour » : revient à la page précédente (Actu avec sa zone et son thème), sinon à `fallback`. */
export function BackLink({ fallback }: { fallback: string }) {
  return (
    <a
      href={fallback}
      onClick={(e) => {
        if (window.history.length > 1) {
          e.preventDefault();
          window.history.back();
        }
      }}
      className="text-sm text-link hover:underline"
    >
      ← Retour
    </a>
  );
}
