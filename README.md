# Newsa

Ta veille personnelle sur les 30 derniers jours. Tu tapes un sujet, Newsa interroge Reddit, Hacker News, X, YouTube, GitHub, Polymarket, le web… via le moteur open source [last30days](https://github.com/mvanhorn/last30days-skill), classe ce qui a vraiment fait réagir, puis Claude Code rédige un brief sourcé en français.

- **Rechercher** : un sujet ou « A vs B », un brief en quelques minutes.
- **Veille** : des sujets suivis, relancés chaque jour ou chaque semaine. Chaque brief signale ce qui a changé depuis le précédent.
- **Tendances** : ce qui accélère dans un domaine, sans avoir à le nommer.

App locale, mono-utilisateur. Tes données restent sur ta machine (`data/newsa.db`).

## Prérequis

| Outil | Version | Sur Bazzite |
| --- | --- | --- |
| Node.js | 22.13 ou plus | `brew install node` |
| Python | 3.12 ou plus | déjà présent (`python3 --version`), sinon `brew install python@3.13` |
| git | — | déjà présent |
| Claude Code | optionnel | `npm i -g @anthropic-ai/claude-code`, puis `claude` une fois pour te connecter |

Aucune clé d'API n'est nécessaire. Sans Claude Code, Newsa produit un brief brut, sans IA.

## Installation

```bash
cd ~/developer/newsa
npm run setup     # Python 3.12+, moteur last30days v4.8.1, .env.local, npm install, build
npm start         # http://localhost:3030
```

Pour essayer l'interface sans réseau, mets `NEWSA_MOCK=1` dans `.env.local` : le moteur renvoie alors des données factices.

### Lancer Newsa en arrière-plan

La veille ne tourne que si Newsa tourne. Pour le démarrer automatiquement à l'ouverture de session :

```bash
bash scripts/install-service.sh
```

## Comment la synthèse utilise Claude Code

Après la collecte, Newsa appelle `claude -p` (mode non interactif) avec ton abonnement : aucun outil autorisé, aucune session enregistrée, exécution depuis le dossier temporaire. Le prompt contient les 40 meilleures preuves de chaque rapport, marquées comme contenu non fiable. Pour une veille, le brief précédent y est ajouté afin de faire ressortir les nouveautés.

Si Claude Code est absent ou échoue, le brief brut est conservé et la raison s'affiche sur la page. La collecte n'est jamais perdue.

Réglages dans `.env.local` : `NEWSA_SYNTH_PROVIDER` (`claude-code` ou `none`), `NEWSA_CLAUDE_MODEL` (ex. `sonnet`, vide = défaut), `NEWSA_BRIEF_LANGUAGE`.

## Activer plus de sources

Sans configuration : Reddit, Hacker News, Polymarket, GitHub. Les autres se déverrouillent dans `~/.config/last30days/.env` (fichier du moteur, une clé par ligne) :

| Source | Ce qu'il faut |
| --- | --- |
| YouTube (transcriptions) | `brew install yt-dlp` |
| Web | `BRAVE_API_KEY=...` (offre gratuite Brave Search) |
| TikTok, Instagram, Threads, LinkedIn… | `SCRAPECREATORS_API_KEY=...` |
| X | `X_BEARER_TOKEN=...` ou `XAI_API_KEY=...` |
| Bluesky | `BSKY_HANDLE=...` et `BSKY_APP_PASSWORD=...` |

La page **Réglages** montre ce qui est actif sur ta machine (`--diagnose`). Newsa passe toujours `--no-browser-cookies` : il ne lit jamais les cookies de ton navigateur.

## Architecture

```
src/
  app/                 pages (App Router) et actions serveur
  components/          UI : formulaire, brief Markdown, rail des preuves, tendances
  lib/
    engine/            appel du moteur Python, schémas zod des contrats JSON versionnés
    synth/             prompt, synthèse Claude Code, brief brut de secours
    jobs/              file d'exécution séquentielle et planificateur des veilles
    repo/              accès SQLite (node:sqlite, sans compilation native)
  instrumentation.ts   démarre la file et le planificateur avec le serveur
engine/                moteur last30days (cloné par setup, ignoré par git)
```

Une recherche suit ces étapes : `queued`, puis `collecting` (moteur Python, `--emit=json`, contrat agent 1.x validé par zod), puis `synthesizing` (Claude Code), puis `done`. Les runs interrompus par un arrêt du serveur repartent en file au démarrage.

## Développement

```bash
npm run dev         # http://localhost:3030 avec rechargement à chaud
npm run typecheck
npm test            # 27 tests, dont un bout en bout avec le moteur en mode démo
```

## Pistes suivantes

- Laisser Claude Code générer le plan de requêtes (`--plan`), comme dans la skill, pour des recherches plus ciblées.
- Bouton « Approfondir » sur une histoire (`--drill`).
- Export des briefs vers ton Knowledge Hub (Markdown ou flux Atom).

## Sauvegardes

Newsa copie sa base chaque jour dans `data/sauvegardes/newsa-AAAA-MM-JJ.db` (copie cohérente via `VACUUM INTO`) et garde les 7 dernières. Pour restaurer : fermer Newsa (`systemctl --user stop newsa-app`), copier la sauvegarde voulue sur `data/newsa.db`, supprimer `data/newsa.db-wal` et `data/newsa.db-shm`, relancer l'app.

Le code est versionné avec git ; `data/`, `.env.local` et le moteur cloné (`engine/`) restent hors du dépôt.
