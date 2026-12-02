"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { cancelRun as cancelQueuedOrRunning, enqueueDiscover, enqueueResearch } from "@/lib/jobs/background";
import { watchWindowDays } from "@/lib/jobs/schedule";
import { runsRepo, watchesRepo } from "@/lib/repo";
import type { DiscoverOptions } from "@/lib/types";

const Depth = z.enum(["quick", "default", "deep"]);
const Topic = z.string().trim().min(2, "Sujet trop court").max(200, "Sujet trop long");

const ResearchForm = z.object({
  topic: Topic,
  depth: Depth.default("default"),
  days: z.coerce.number().int().min(1).max(90).default(30),
});

export async function startResearch(form: FormData): Promise<void> {
  const input = ResearchForm.parse(Object.fromEntries(form));
  const run = enqueueResearch(input.topic, input.depth, input.days);
  redirect(`/runs/${run.id}`);
}

const Key = z.string().regex(/^[a-z0-9_-]{1,32}$/);

const DiscoverForm = z.object({
  domain: z.string().trim().max(120).default(""),
  shallow: z.literal("on").optional(),
  zone: Key.default("monde"),
  theme: Key.default("tout"),
});

export async function startDiscover(form: FormData): Promise<void> {
  const input = DiscoverForm.parse(Object.fromEntries(form));
  const run = enqueueDiscover(input.domain, { shallow: input.shallow === "on", zone: input.zone, theme: input.theme });
  redirect(`/runs/${run.id}`);
}

const Id = z.string().uuid();

export async function rerun(form: FormData): Promise<void> {
  const run = runsRepo().get(Id.parse(form.get("id")));
  if (!run) redirect("/");
  const next =
    run.kind === "discover"
      ? enqueueDiscover(run.topic, run.options as DiscoverOptions)
      : enqueueResearch(
          run.topic,
          "depth" in run.options ? run.options.depth : "default",
          "days" in run.options ? run.options.days : 30,
          run.watchId,
        );
  redirect(`/runs/${next.id}`);
}

export async function cancelRun(form: FormData): Promise<void> {
  const id = Id.parse(form.get("id"));
  cancelQueuedOrRunning(id);
  revalidatePath(`/runs/${id}`);
  redirect(`/runs/${id}`);
}

export async function deleteRun(form: FormData): Promise<void> {
  const id = Id.parse(form.get("id"));
  const back = z.string().startsWith("/").catch("/").parse(form.get("back"));
  runsRepo().delete(id);
  revalidatePath("/");
  redirect(back);
}

const WatchForm = z.object({
  topic: Topic,
  frequency: z.enum(["daily", "weekly"]),
  hour: z.coerce.number().int().min(0).max(23),
  weekday: z.coerce.number().int().min(0).max(6).default(1),
  depth: Depth.default("default"),
});

export async function createWatch(form: FormData): Promise<void> {
  const input = WatchForm.parse(Object.fromEntries(form));
  watchesRepo().create(input);
  revalidatePath("/veille");
  redirect("/veille");
}

export async function updateWatch(form: FormData): Promise<void> {
  const id = Id.parse(form.get("id"));
  const input = WatchForm.parse(Object.fromEntries(form));
  watchesRepo().update(id, input);
  revalidatePath("/veille");
  redirect("/veille");
}

export async function toggleWatch(form: FormData): Promise<void> {
  const id = Id.parse(form.get("id"));
  const w = watchesRepo().get(id);
  if (w) watchesRepo().setEnabled(id, !w.enabled);
  revalidatePath("/veille");
}

export async function deleteWatch(form: FormData): Promise<void> {
  watchesRepo().delete(Id.parse(form.get("id")));
  revalidatePath("/veille");
}

export async function runWatchNow(form: FormData): Promise<void> {
  const w = watchesRepo().get(Id.parse(form.get("id")));
  if (!w) redirect("/veille");
  const run = enqueueResearch(w.topic, w.depth, watchWindowDays(w.frequency), w.id);
  redirect(`/runs/${run.id}`);
}

export async function refreshDashboard(form: FormData): Promise<void> {
  const zone = Key.parse(form.get("zone"));
  const theme = Key.catch("tout").parse(form.get("theme"));
  const { refreshZone } = await import("@/lib/dashboard/scheduler");
  refreshZone(zone);
  revalidatePath("/tendances");
  redirect(`/tendances?zone=${zone}&theme=${theme}`);
}

const QuestionForm = z.object({ id: Id, question: z.string().trim().min(3).max(500) });

export async function askAboutBrief(form: FormData): Promise<void> {
  const input = QuestionForm.parse({ id: form.get("id"), question: form.get("question") });
  const run = runsRepo().get(input.id);
  if (!run || run.status !== "done" || run.kind !== "research") redirect(`/runs/${input.id}`);
  const { answerQuestion } = await import("@/lib/questions");
  const q = await answerQuestion(run, input.question);
  revalidatePath(`/runs/${run.id}`);
  redirect(`/runs/${run.id}#q-${q.id}`);
}

export async function deleteQuestion(form: FormData): Promise<void> {
  const run = Id.parse(form.get("run"));
  const { questionsRepo } = await import("@/lib/questions");
  questionsRepo().delete(Id.parse(form.get("id")));
  revalidatePath(`/runs/${run}`);
  redirect(`/runs/${run}#questions`);
}

export async function summarizeDashboard(form: FormData): Promise<void> {
  const zone = Key.parse(form.get("zone"));
  const theme = Key.catch("tout").parse(form.get("theme"));
  const { dashboardView } = await import("@/lib/dashboard/view");
  const { dashboardStore } = await import("@/lib/dashboard/scheduler");
  const { summarizeSnapshot } = await import("@/lib/dashboard/summary");
  const { loadTrendsConfig } = await import("@/lib/trends/config");
  const { config } = await import("@/lib/config");
  const view = dashboardView(zone, "tout");
  let failed = false;
  if (view.snapshot) {
    try {
      const zoneLabel = loadTrendsConfig().zones[zone] ?? zone;
      await summarizeSnapshot({ store: dashboardStore(), snapshotId: view.snapshot.id, zoneLabel, topics: view.topics, language: config().briefLanguage });
    } catch {
      failed = true;
    }
  }
  revalidatePath("/tendances");
  redirect(`/tendances?zone=${zone}&theme=${theme}${failed ? "&resume=echec" : ""}#brief-tendances`);
}

export async function startMorningPoint(): Promise<void> {
  const { startMorning } = await import("@/lib/dashboard/morning");
  startMorning();
  revalidatePath("/");
  redirect("/#point-du-matin");
}
