import { NextResponse } from "next/server";
import { morningStatus } from "@/lib/dashboard/morning";

export const dynamic = "force-dynamic";

/** Avancement du point du matin, interrogé par l'accueil pendant qu'il tourne. */
export async function GET() {
  return NextResponse.json(morningStatus());
}
