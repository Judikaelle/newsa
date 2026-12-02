import { NextResponse } from "next/server";
import { dashboardStore, runningZone } from "@/lib/dashboard/scheduler";
import { snapshotProgress } from "@/lib/progress";
import { SIGNAL_LABELS } from "@/lib/signals";

export const dynamic = "force-dynamic";

/** État léger du tableau d'une zone, interrogé par la page pendant un relevé. */
export async function GET(req: Request) {
  const zone = new URL(req.url).searchParams.get("zone") ?? "";
  if (!/^[a-z0-9_-]{1,32}$/.test(zone)) return NextResponse.json({ error: "zone invalide" }, { status: 400 });
  const store = dashboardStore();
  const last = store.lastAny(zone);
  const done = store.recentDone(zone, 1)[0];
  return NextResponse.json({
    running: runningZone() === zone,
    lastDoneId: done?.id ?? null,
    lastStatus: last?.status ?? null,
    log: (last?.log ?? "").split("\n").filter(Boolean).slice(-6),
    progress: snapshotProgress((last?.log ?? "").split("\n"), SIGNAL_LABELS),
  });
}
