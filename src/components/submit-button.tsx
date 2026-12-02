"use client";

import { useFormStatus } from "react-dom";

/** Bouton d'envoi qui montre qu'un travail est en cours (Claude rédige…). */
export function SubmitButton({ label, pending, className }: { label: string; pending: string; className: string }) {
  const status = useFormStatus();
  return (
    <button className={className} disabled={status.pending} aria-busy={status.pending}>
      {status.pending ? pending : label}
    </button>
  );
}
