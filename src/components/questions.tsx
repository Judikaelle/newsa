import { askAboutBrief, deleteQuestion } from "@/app/actions";
import { CostHint } from "./cost-hint";
import { formatDateTime } from "@/lib/format";
import type { BriefQuestion } from "@/lib/questions";
import { Markdown } from "./markdown";
import { AskButton } from "./ask-button";
import { inputCls } from "./ui";

/** Questions sur un brief : Claude répond à partir des preuves collectées. */
export function BriefQuestions({ runId, questions, enabled }: { runId: string; questions: readonly BriefQuestion[]; enabled: boolean }) {
  return (
    <section aria-labelledby="questions" className="max-w-[72ch] space-y-5 border-t border-line pt-8">
      <h2 id="questions" className="text-xl font-semibold">
        Poser une question
      </h2>
      {questions.map((q) => (
        <article key={q.id} id={`q-${q.id}`} className="space-y-2">
          <div className="flex items-baseline justify-between gap-4">
            <p className="font-semibold">{q.question}</p>
            <form action={deleteQuestion}>
              <input type="hidden" name="id" value={q.id} />
              <input type="hidden" name="run" value={runId} />
              <button className="text-xs text-muted hover:text-ink" aria-label="Supprimer cette question">
                Supprimer
              </button>
            </form>
          </div>
          {q.answer ? <Markdown>{q.answer}</Markdown> : <p className="text-sm text-warn">Pas de réponse : {q.error}</p>}
          <p className="text-xs text-muted">{formatDateTime(q.createdAt)}</p>
        </article>
      ))}
      {enabled ? (
        <form action={askAboutBrief} className="space-y-2">
          <input type="hidden" name="id" value={runId} />
          <textarea
            name="question"
            required
            minLength={3}
            maxLength={500}
            rows={2}
            placeholder="ex. Qu'est-ce que les gens reprochent le plus ? Quelles sources sont les plus fiables ?"
            className={inputCls}
          />
          <AskButton />
          <CostHint cost={{ kind: "question" }} />
          <p className="text-xs text-muted">L&apos;IA répond uniquement à partir des preuves de ce brief, liens à l&apos;appui.</p>
        </form>
      ) : (
        <p className="text-sm text-muted">Les questions demandent une IA : Claude Code ou Ollama, à choisir dans Réglages.</p>
      )}
    </section>
  );
}
