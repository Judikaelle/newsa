import { runsRepo } from "@/lib/repo";
import { questionsRepo } from "@/lib/questions";
import { formatDateTime } from "@/lib/format";
import { runTitle } from "@/lib/trends/report";

export const dynamic = "force-dynamic";

/** Le brief en Markdown, à enregistrer (questions et réponses incluses). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const run = runsRepo().get(id);
  if (!run || !run.briefMd) return new Response("Brief introuvable", { status: 404 });
  const qs = questionsRepo().list(run.id).filter((q) => q.answer);
  const md = [
    run.briefMd.trim(),
    "",
    `*Newsa — ${runTitle(run)}, ${formatDateTime(run.finishedAt ?? run.createdAt)}.*`,
    ...(qs.length ? ["", "## Questions", "", ...qs.flatMap((q) => [`### ${q.question}`, "", q.answer!.trim(), ""])] : []),
  ].join("\n");
  const slug = run.topic.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 60) || "brief";
  return new Response(md, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="newsa-${slug}.md"`,
    },
  });
}
