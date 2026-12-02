import { NextResponse, type NextRequest } from "next/server";

/**
 * Newsa n'écoute qu'en local : on refuse toute requête dont l'en-tête Host n'est pas
 * une adresse locale. Bloque le « DNS rebinding » (une page web qui se fait passer pour 127.0.0.1).
 */
const LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?$/i;

export function isLocalHost(host: string | null): boolean {
  return !!host && LOCAL.test(host);
}

export function proxy(req: NextRequest) {
  if (!isLocalHost(req.headers.get("host"))) return new NextResponse("Hôte refusé", { status: 403 });
  return NextResponse.next();
}

export const config = { matcher: "/:path*" };
