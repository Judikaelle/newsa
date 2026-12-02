/** Message enregistré sur un run annulé par l'utilisateur (statut « failed »). */
export const CANCELLED_MESSAGE = "Annulé par l'utilisateur.";

export class RunCancelledError extends Error {
  override readonly name = "RunCancelledError";
  constructor() {
    super(CANCELLED_MESSAGE);
  }
}

export function isCancelled(run: { readonly status: string; readonly error: string | null }): boolean {
  return run.status === "failed" && run.error === CANCELLED_MESSAGE;
}
