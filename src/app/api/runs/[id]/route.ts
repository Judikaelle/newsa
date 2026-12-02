import { NextResponse } from "next/server";
import { researchProgress } from "@/lib/progress";
import { runsRepo } from "@/lib/repo";

export const dynamic = "force-dynamic";

/** État léger d'un run, interrogé par la page pendant la collecte. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const run = runsRepo().get(id);
  if (!run) return NextResponse.json({ error: "introuvable" }, { status: 404 });
  return NextResponse.json({
    status: run.status,
    startedAt: run.startedAt,
    log: run.log.split("\n").filter(Boolean).slice(-12),
    progress: researchProgress(run.log.split("\n"), run.status),
  });
}
