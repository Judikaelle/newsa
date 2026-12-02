import { startResearch } from "@/app/actions";
import { CostHint } from "./cost-hint";
import { primaryBtn, selectCls } from "./ui";

export function ResearchForm({ defaultTopic = "" }: { defaultTopic?: string }) {
  return (
    <form action={startResearch} className="max-w-3xl">
      <label htmlFor="topic" className="display block text-[clamp(2.2rem,5.5vw,4rem)]">
        Qu&apos;est-ce qui se dit sur…
      </label>
      <input
        id="topic"
        name="topic"
        required
        minLength={2}
        maxLength={200}
        defaultValue={defaultTopic}
        autoComplete="off"
        placeholder="Ableton Live 13, Godot vs Unity, plugins VST à l'IA…"
        className="mt-5 w-full border-b-2 border-ink bg-transparent pb-2 text-[clamp(1.4rem,3vw,2rem)] font-medium placeholder:font-normal placeholder:text-muted/70 focus:border-link focus:outline-none"
      />
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-muted">
          Profondeur
          <select name="depth" defaultValue="default" className={selectCls}>
            <option value="quick">Rapide</option>
            <option value="default">Normale</option>
            <option value="deep">Approfondie</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-muted">
          Période
          <select name="days" defaultValue="30" className={selectCls}>
            <option value="7">7 jours</option>
            <option value="14">14 jours</option>
            <option value="30">30 jours</option>
            <option value="60">60 jours</option>
          </select>
        </label>
        <span className="ml-auto flex flex-col items-end gap-1">
          <button type="submit" className={primaryBtn}>
            Lancer la recherche
          </button>
          <CostHint cost={{ kind: "brief" }} className="text-right" />
        </span>
      </div>
      <p className="mt-3 text-sm text-muted">Astuce : « A vs B » produit un comparatif côte à côte.</p>
    </form>
  );
}
