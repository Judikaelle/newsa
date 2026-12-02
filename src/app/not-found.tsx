import Link from "next/link";

export default function NotFound() {
  return (
    <div className="max-w-xl space-y-4">
      <h1 className="display text-5xl">Introuvable</h1>
      <p className="text-muted">Ce brief n&apos;existe pas ou a été supprimé.</p>
      <Link href="/" className="text-link underline underline-offset-2">
        Revenir à la recherche
      </Link>
    </div>
  );
}
