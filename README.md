# Newsa

**Français** · [English](README.en.md)

Ta veille personnelle des 30 derniers jours : tu tapes un sujet, Newsa lit Reddit, Hacker News, YouTube, la presse… et une IA rédige un brief sourcé. Une app locale, sur ton ordinateur.

## Installer

### 1. Les prérequis

Node.js 22.13 ou plus, Python 3.12 ou plus, et git.

| Système | Commande |
| --- | --- |
| Ubuntu / Debian | `sudo apt install git python3`, et Node 22 depuis [nodejs.org](https://nodejs.org) (celui d'apt est souvent trop ancien) |
| Fedora | `sudo dnf install git python3 nodejs` |
| Arch / CachyOS | `sudo pacman -S git python nodejs npm` |
| macOS | `brew install git python@3.13 node` |

### 2. Newsa

```bash
git clone https://github.com/Judikaelle/newsa.git
cd newsa
npm run setup
```

`npm run setup` télécharge le moteur de recherche, installe les dépendances, construit l'app et sa fenêtre de bureau, et, sur Linux, ajoute Newsa au menu des applications. Compte quelques minutes. En cas d'erreur, ce sont ses dernières lignes qui comptent.

### 3. Lancer

- **Linux** : Newsa dans le menu des applications ;
- **macOS** : `scripts/lancer.sh` ;
- **partout** : `npm start`, puis http://localhost:3030.

Au premier lancement, l'accueil propose la page **Installation** : elle vérifie que tout est en place et mène aux réglages.

### 4. Régler, depuis l'app (facultatif)

- **IA qui rédige** :
  - **Claude Code**, la meilleure qualité, avec un abonnement Claude : `npm i -g @anthropic-ai/claude-code`, puis `claude` une fois pour se connecter ;
  - **Ollama**, gratuit et local : [ollama.com](https://ollama.com), puis `ollama pull qwen3:8b` ;
  - **aucune** : briefs bruts.
- **Mes sources** : zones, thèmes, flux de presse, subreddits, onglets du Radar, langue.
- **Clés** : TikTok, Instagram, Threads, X, Bluesky, recherche web, Product Hunt. Sans elles, Newsa lit déjà Reddit, Hacker News, GitHub, Polymarket et la presse.
- **YouTube et podcasts** : `pipx install yt-dlp`, ou le gestionnaire de paquets.

Tes choix sont enregistrés dans `data/reglages.json`, et les clés dans `~/.config/last30days/.env`. Une mise à jour de Newsa n'y touche pas.

### Mettre à jour

Dans le dossier `newsa` :

```bash
git pull
npm ci
npm run build
```

Puis relance Newsa. Le moteur last30days se met à jour depuis Réglages › Système.

### Bon à savoir

- La fenêtre de bureau lance `scripts/lancer.sh` : il démarre le serveur s'il ne tourne pas, puis ouvre la fenêtre (ou le navigateur si elle n'est pas installée). Le serveur continue après la fermeture de la fenêtre et s'arrête à la fin de ta session.
- Pour le démarrer automatiquement à l'ouverture de session (Linux avec systemd) : `bash scripts/install-service.sh`.
- Pour essayer l'interface sans réseau : `NEWSA_MOCK=1` dans `.env.local`, le moteur renvoie alors des données factices.

## Ce que fait Newsa

Ta veille personnelle sur les 30 derniers jours. Tu tapes un sujet, Newsa interroge Reddit, Hacker News, X, YouTube, GitHub, Polymarket, le web… via le moteur open source [last30days](https://github.com/mvanhorn/last30days-skill), classe ce qui a vraiment fait réagir, puis une IA (Claude Code, ou Ollama en local) rédige un brief sourcé en français.

- **Rechercher** : un sujet ou « A vs B », un brief en quelques minutes.
- **Veille** : des sujets suivis, relancés chaque jour ou chaque semaine. Chaque brief signale ce qui a changé depuis le précédent.
- **Tendances** : ce qui accélère dans un domaine, sans avoir à le nommer.

App locale, pour une personne. Chacun l'installe sur son ordinateur avec sa propre IA et ses propres clés. Tes données restent sur ta machine (`data/`), et le serveur n'écoute que sur `127.0.0.1`.

## Comment la synthèse utilise Claude Code

Après la collecte, Newsa appelle `claude -p` (mode non interactif) avec ton abonnement : aucun outil autorisé, aucune session enregistrée, exécution depuis le dossier temporaire. Le prompt contient les 40 meilleures preuves de chaque rapport, marquées comme contenu non fiable. Pour une veille, le brief précédent y est ajouté afin de faire ressortir les nouveautés.

Si Claude Code est absent ou échoue, le brief brut est conservé et la raison s'affiche sur la page. La collecte n'est jamais perdue.

### Ou une IA locale, avec Ollama

Dans **Réglages › IA qui rédige**, choisis Ollama et un modèle installé (`ollama pull qwen3:8b`, puis `ollama serve`). Gratuit, et rien ne quitte ta machine. Les briefs, les Tendances, les fiches et les questions passent alors par ce modèle. Compte une à quelques minutes par brief avec une carte graphique récente. Un modèle d'au moins 8 milliards de paramètres donne des briefs lisibles.

Réglages dans `.env.local` : `NEWSA_SYNTH_PROVIDER` (`claude-code`, `ollama` ou `none`), `NEWSA_OLLAMA_URL`, `NEWSA_OLLAMA_MODEL`, `NEWSA_CLAUDE_MODEL` (ex. `sonnet`, vide = défaut), `NEWSA_BRIEF_LANGUAGE`.

## Activer plus de sources

Sans configuration : Reddit, Hacker News, Polymarket, GitHub et la presse. Les autres se règlent dans **Réglages › Clés** ; elles sont rangées dans `~/.config/last30days/.env`, le fichier du moteur, lisible par toi seul :

| Source | Ce qu'il faut |
| --- | --- |
| YouTube, podcasts | yt-dlp installé |
| Web | clé Brave Search (offre gratuite) |
| TikTok, Instagram, Threads | clé ScrapeCreators |
| X | jeton X |
| Bluesky | identifiant et mot de passe d'application |
| Votes Product Hunt (Radar) | jeton développeur Product Hunt |

La page **Réglages** montre ce qui est actif sur ta machine (`--diagnose`). Newsa passe toujours `--no-browser-cookies` : il ne lit jamais les cookies de ton navigateur.

## Sources et conditions d'utilisation

Newsa lit des API publiques et, pour certaines listes du Radar (Steam, Ollama, Journal du Hacker), des pages web. C'est prévu pour un usage personnel, à un rythme raisonnable : relevés au clic, listes gardées en cache 30 minutes. Le jeton Product Hunt est réservé à un usage non commercial. Respecte les conditions de chaque service.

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
npm test            # tests unitaires, dont un bout en bout avec le moteur en mode démo
npm run test:pages  # chaque page répond, sur une base de démo
```

## Pistes suivantes

- Laisser Claude Code générer le plan de requêtes (`--plan`), comme dans la skill, pour des recherches plus ciblées.
- Bouton « Approfondir » sur une histoire (`--drill`).
- Export des briefs (Markdown ou flux Atom).

## Sauvegardes

Newsa copie sa base chaque jour dans `data/sauvegardes/newsa-AAAA-MM-JJ.db` (copie cohérente via `VACUUM INTO`) et garde les 7 dernières. Pour restaurer : fermer Newsa (`systemctl --user stop newsa-app`, ou arrêter `npm start`), copier la sauvegarde voulue sur `data/newsa.db`, supprimer `data/newsa.db-wal` et `data/newsa.db-shm`, relancer l'app.

Le code est versionné avec git ; `data/`, `.env.local` et le moteur cloné (`engine/`) restent hors du dépôt.

## Licence

MIT (voir `LICENSE`). Le moteur [last30days](https://github.com/mvanhorn/last30days-skill), téléchargé à l'installation, est lui aussi sous licence MIT.
