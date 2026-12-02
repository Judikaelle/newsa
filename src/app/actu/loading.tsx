export default function Loading() {
  return (
    <div className="space-y-4" aria-live="polite">
      <h1 className="display text-[clamp(2.2rem,5vw,3.6rem)]">Actu</h1>
      <div className="h-1 w-full max-w-md overflow-hidden rounded-full bg-line">
        <div className="working-bar h-full w-full rounded-full bg-signal" />
      </div>
      <p className="text-muted">Relevé des flux de presse et de Google News…</p>
    </div>
  );
}
