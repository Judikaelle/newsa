"use client";

import { useFormStatus } from "react-dom";
import { primaryBtn } from "./ui";

/** Bouton d'envoi qui indique que Claude travaille (la réponse prend quelques secondes). */
export function AskButton() {
  const { pending } = useFormStatus();
  return (
    <button className={primaryBtn} disabled={pending} aria-busy={pending}>
      {pending ? "Claude réfléchit…" : "Demander"}
    </button>
  );
}
