"use client";

import { quietBtn } from "./ui";

/** Imprimer, ou enregistrer en PDF depuis la boîte d'impression. */
export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className={quietBtn}>
      Imprimer / PDF
    </button>
  );
}
