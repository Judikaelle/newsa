import { saveAi, saveApiKey, saveMySources } from "@/app/actions";
import { aiName, config } from "@/lib/config";
import { ollamaModels } from "@/lib/synth/claude-code";
import { SubmitButton } from "@/components/submit-button";
import { inputCls, primaryBtn, quietBtn, selectCls } from "@/components/ui";
import { KEYS, keyValue } from "@/lib/keys";
import { RADAR_SOURCES } from "@/lib/radar";
import { loadDefaultTrendsConfig, type PressFeed } from "@/lib/trends/config";
import type { UserSettings } from "@/lib/user-settings";

const box = "accent-[var(--link)]";
const legend = "text-sm font-semibold";

function Check({
  name,
  value,
  checked,
  label,
  title,
}: {
  name: string;
  value: string;
  checked: boolean;
  label: string;
  title?: string;
}) {
  return (
    <label className="flex items-center gap-2 text-sm" title={title}>
      <input
        type="checkbox"
        name={name}
        value={value}
        defaultChecked={checked}
        className={box}
      />
      {label}
    </label>
  );
}

/** Zones, thèmes, flux, subreddits, onglets du Radar et langue : un seul formulaire, enregistré d'un clic. */
export function MySources({
  s,
  language,
  message,
}: {
  s: UserSettings;
  language: string;
  message?: string;
}) {
  const def = loadDefaultTrendsConfig();
  const dropped = new Set(s.fluxRetires);
  const feeds: (PressFeed & { added?: boolean })[] = [
    ...def.presse,
    ...s.fluxAjoutes.map((f) => ({
      ...f,
      format: "texte" as const,
      ecarter: [],
      added: true,
    })),
  ];
  const groups = Object.entries(def.zones)
    .map(([z, label]) => ({
      z,
      label,
      feeds: feeds.filter((f) => f.zone === z),
    }))
    .filter((g) => g.feeds.length);
  const targets = Object.entries(def.zones).flatMap(([z, zl]) =>
    Object.entries(def.themes).map(
      ([t, tl]) => [`${z}/${t}`, `${zl} · ${tl}`] as const,
    ),
  );
  return (
    <form action={saveMySources} className="space-y-6">
      {message && (
        <p className={`text-sm ${message === "ok" ? "text-ok" : "text-warn"}`}>
          {message === "ok" ? "Enregistré." : message}
        </p>
      )}
      <div className="grid gap-6 md:grid-cols-3">
        <fieldset className="space-y-2">
          <legend className={legend}>Zones suivies</legend>
          <p className="text-xs text-muted">
            Toutes dans Actu ; celles marquées · tableau aussi dans le point du
            matin et les Tendances.
          </p>
          {Object.entries(def.zones).map(([z, label]) => (
            <Check
              key={z}
              name="zone"
              value={z}
              checked={!s.zonesMasquees.includes(z)}
              label={`${label}${z in def.tableau.zones ? " · tableau" : ""}`}
            />
          ))}
        </fieldset>
        <fieldset className="space-y-2">
          <legend className={legend}>Thèmes des Tendances</legend>
          <div className="grid grid-cols-2 gap-1">
            {Object.entries(def.themes)
              .filter(([t]) => t !== "tout")
              .map(([t, label]) => (
                <Check
                  key={t}
                  name="theme"
                  value={t}
                  checked={!s.themesMasques.includes(t)}
                  label={label}
                />
              ))}
          </div>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className={legend}>Onglets du Radar</legend>
          <div className="grid grid-cols-2 gap-1">
            {RADAR_SOURCES.map((r) => (
              <Check
                key={r.id}
                name="radar"
                value={r.id}
                checked={!s.radarMasque.includes(r.id)}
                label={r.label}
                title={r.hint}
              />
            ))}
          </div>
        </fieldset>
      </div>

      <label className="block max-w-sm space-y-1.5">
        <span className={legend}>Langue des briefs</span>
        <input
          name="langue"
          defaultValue={language}
          maxLength={40}
          className={inputCls}
        />
        <span className="block text-xs text-muted">
          En toutes lettres, par exemple « français », « English », « español ».
        </span>
      </label>

      <fieldset className="space-y-2">
        <legend className={legend}>Flux de presse</legend>
        <p className="text-xs text-muted">
          Décoche un flux pour ne plus le lire. Un flux ajouté se retire de la
          même façon.
        </p>
        {groups.map((g) => (
          <details key={g.z} className="rounded-lg ring-1 ring-line">
            <summary className="cursor-pointer px-3 py-2 text-sm">
              {g.label}{" "}
              <span className="text-muted">
                · {g.feeds.filter((f) => !dropped.has(f.url)).length} sur{" "}
                {g.feeds.length}
              </span>
            </summary>
            <div className="grid gap-1 px-3 pb-3 sm:grid-cols-2 lg:grid-cols-3">
              {g.feeds.map((f) => (
                <Check
                  key={f.url}
                  name="flux"
                  value={f.url}
                  checked={!dropped.has(f.url)}
                  label={`${f.nom}${f.added ? " (ajouté)" : ""} · ${def.themes[f.theme] ?? f.theme}`}
                  title={f.url}
                />
              ))}
            </div>
          </details>
        ))}
        <div className="flex flex-wrap items-end gap-2 pt-1">
          <label className="space-y-1">
            <span className="block text-xs text-muted">
              Ajouter un flux : nom
            </span>
            <input
              name="nouveau_nom"
              maxLength={120}
              placeholder="Le Monde Tech"
              className={`${inputCls} w-44`}
            />
          </label>
          <label className="space-y-1">
            <span className="block text-xs text-muted">
              Adresse RSS ou Atom
            </span>
            <input
              name="nouveau_url"
              type="url"
              maxLength={500}
              placeholder="https://…/rss.xml"
              className={`${inputCls} w-72`}
            />
          </label>
          <label className="space-y-1">
            <span className="block text-xs text-muted">Rangé dans</span>
            <select
              name="nouveau_cible"
              defaultValue="france/tout"
              className={selectCls}
            >
              {targets.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
      </fieldset>

      <details className="rounded-lg ring-1 ring-line">
        <summary className="cursor-pointer px-3 py-2 text-sm font-semibold">
          Subreddits
        </summary>
        <div className="grid gap-3 px-3 pb-3 sm:grid-cols-2">
          {Object.entries(def.reddit).map(([key, list]) => {
            const [z, t] = key.split("/");
            return (
              <label key={key} className="space-y-1">
                <span className="block text-xs text-muted">
                  {def.zones[z!] ?? z} · {def.themes[t!] ?? t}
                </span>
                <input
                  name={`reddit:${key}`}
                  defaultValue={(s.reddit[key] ?? list).join(", ")}
                  className={inputCls}
                />
              </label>
            );
          })}
        </div>
      </details>

      <SubmitButton
        label="Enregistrer mes sources"
        pending="Enregistrement…"
        className={primaryBtn}
      />
      <p className="text-xs text-muted">
        Enregistré dans reglages.json, à côté de ta base de données.
        config/tendances.json reste le réglage par défaut : une mise à jour de
        Newsa ne touche pas à tes choix.
      </p>
    </form>
  );
}

/** Une ligne par clé : réglée ou non, à quoi elle sert, où l'obtenir. La valeur n'est jamais réaffichée. */
export function ApiKeys({ message }: { message?: string }) {
  return (
    <div className="space-y-4">
      {message === "ok" && (
        <p className="text-sm text-ok">
          Clé enregistrée. Elle sert dès la prochaine recherche.
        </p>
      )}
      <p className="text-sm text-muted">
        Toutes facultatives. Sans elles, Newsa lit déjà Reddit, Hacker News,
        GitHub, Polymarket et la presse.
      </p>
      <ul className="space-y-4">
        {KEYS.map((k) => {
          const set = Boolean(keyValue(k.id));
          const fromEnv = Boolean(process.env[k.id]?.trim());
          return (
            <li key={k.id} className="space-y-1.5 border-t border-line pt-3">
              <p className="text-sm">
                <span className="font-medium">{k.label}</span>{" "}
                <span className={set ? "text-ok" : "text-muted"}>
                  ·{" "}
                  {fromEnv
                    ? "réglée dans .env.local"
                    : set
                      ? "réglée"
                      : "non réglée"}
                </span>
              </p>
              <p className="text-xs text-muted">
                Pour {k.unlocks}. {k.howTo}{" "}
                <a
                  href={k.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-link hover:underline"
                >
                  Ouvrir le site
                </a>
              </p>
              {!fromEnv && (
                <form
                  action={saveApiKey}
                  className="flex flex-wrap items-center gap-2"
                >
                  <input type="hidden" name="name" value={k.id} />
                  <input
                    name="value"
                    type={k.secret ? "password" : "text"}
                    autoComplete="off"
                    maxLength={500}
                    aria-label={k.label}
                    placeholder={set ? "Remplacer…" : "Coller ici"}
                    className={`${inputCls} w-72`}
                  />
                  <button className={quietBtn}>Enregistrer</button>
                  {set && (
                    <button
                      name="remove"
                      value="1"
                      className="text-sm text-muted hover:text-warn hover:underline"
                    >
                      Retirer
                    </button>
                  )}
                </form>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted">
        Rangées dans ~/.config/last30days/.env, lisible par toi seul. Une
        variable du même nom dans .env.local l&apos;emporte.
      </p>
    </div>
  );
}

/** Choix de l'IA qui rédige les briefs, les Tendances et les réponses. */
export async function AiChoice({ message }: { message?: string }) {
  const cfg = config();
  const models = await ollamaModels(cfg.ollamaUrl);
  const current = cfg.ollamaModel ?? models?.[0] ?? "";
  return (
    <form action={saveAi} className="space-y-4">
      {message === "ok" && <p className="text-sm text-ok">Enregistré : {aiName(cfg)}. Utilisée dès la prochaine action.</p>}
      <fieldset className="space-y-2">
        <legend className="sr-only">IA qui rédige</legend>
        {(
          [
            ["claude-code", "Claude Code", "Ton abonnement Claude. La meilleure qualité de rédaction."],
            ["ollama", "Ollama, IA locale", "Gratuit, rien ne quitte ta machine. Plus lent, et la qualité dépend du modèle et de ta carte graphique."],
            ["none", "Aucune", "Briefs bruts : les preuves classées, sans texte rédigé."],
          ] as const
        ).map(([id, label, hint]) => (
          <label key={id} className="flex items-start gap-2 text-sm">
            <input type="radio" name="ia" value={id} defaultChecked={cfg.synthProvider === id} className={`mt-1 ${box}`} />
            <span>
              {label}
              <span className="block text-xs text-muted">{hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">Modèle Ollama</span>
        {models?.length ? (
          <select name="modele" defaultValue={current} className={selectCls}>
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        ) : (
          <input name="modele" defaultValue={current} placeholder="qwen3:8b" maxLength={100} className={`${inputCls} w-56`} />
        )}
        <span className="block text-xs text-muted">
          {models === null
            ? `Ollama ne répond pas sur ${cfg.ollamaUrl} : lance « ollama serve », puis recharge la page.`
            : models.length
              ? "Un modèle d'au moins 8 milliards de paramètres donne des briefs lisibles."
              : "Aucun modèle installé : par exemple « ollama pull qwen3:8b »."}
        </span>
      </label>
      <button className={quietBtn}>Enregistrer</button>
    </form>
  );
}
