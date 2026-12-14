# Newsa

[Français](README.md) · **English**

Your personal 30-day news watch: type a topic, Newsa reads Reddit, Hacker News, YouTube, the press… and an AI writes a sourced brief. A local app, on your own computer.

> The interface is in French. Briefs can be written in English: set the language in **Réglages › Mes sources** (Settings › My sources).

## Install

### 1. Requirements

Node.js 22.13 or later, Python 3.12 or later, and git.

| System | Command |
| --- | --- |
| Ubuntu / Debian | `sudo apt install git python3`, and Node 22 from [nodejs.org](https://nodejs.org) (the apt one is often too old) |
| Fedora | `sudo dnf install git python3 nodejs` |
| Arch / CachyOS | `sudo pacman -S git python nodejs npm` |
| macOS | `brew install git python@3.13 node` |

### 2. Newsa

```bash
git clone https://github.com/Judikaelle/newsa.git
cd newsa
npm run setup
```

`npm run setup` downloads the search engine, installs dependencies, and builds the app and its desktop window. On Linux it also adds Newsa to the applications menu. It takes a few minutes. If it fails, the last lines it prints are the ones that matter.

### 3. Launch

- **Linux**: Newsa in the applications menu;
- **macOS**: `scripts/lancer.sh`;
- **anywhere**: `npm start`, then http://localhost:3030.

On first launch, the home page points to the **Installation** page. It checks that everything is in place and leads to the settings.

### 4. Configure, from the app (optional)

All of this lives in **Réglages** (Settings):

- **IA qui rédige** (writing AI):
  - **Claude Code**, best quality, with a Claude subscription: `npm i -g @anthropic-ai/claude-code`, then run `claude` once to sign in;
  - **Ollama**, free and local: [ollama.com](https://ollama.com), then `ollama pull qwen3:8b`;
  - **none**: raw briefs.
- **Mes sources** (my sources): regions, themes, press feeds, subreddits, Radar tabs, brief language.
- **Clés** (keys): TikTok, Instagram, Threads, X, Bluesky, web search, Product Hunt. Without them, Newsa already reads Reddit, Hacker News, GitHub, Polymarket and the press.
- **YouTube and podcasts**: `pipx install yt-dlp`, or your package manager.

Your choices are saved in `data/reglages.json`, and keys in `~/.config/last30days/.env`. Updating Newsa never touches them.

### Update

In the `newsa` folder:

```bash
git pull
npm ci
npm run build
```

Then restart Newsa. The last30days engine updates from Réglages › Système.

### Good to know

- The desktop entry runs `scripts/lancer.sh`. It starts the server if needed, then opens the window (or the browser if the window isn't installed). The server keeps running after you close the window and stops when you log out.
- To start it automatically at login (Linux with systemd): `bash scripts/install-service.sh`.
- To try the interface offline: set `NEWSA_MOCK=1` in `.env.local`, and the engine returns sample data.

## What Newsa does

Type a topic and Newsa queries Reddit, Hacker News, X, YouTube, GitHub, Polymarket, the web… through the open-source [last30days](https://github.com/mvanhorn/last30days-skill) engine. It ranks what really got people talking, then an AI (Claude Code, or Ollama locally) writes a sourced brief.

- **Search**: a topic, or "A vs B", gives a brief in a few minutes.
- **Watch**: followed topics, rerun daily or weekly. Each brief points out what changed since the previous one.
- **Trends**: what is accelerating in a field, without having to name it.

A local, single-user app. Everyone installs it on their own computer with their own AI and their own keys. Your data stays on your machine (`data/`), and the server only listens on `127.0.0.1`.

## How the brief uses Claude Code

After collecting, Newsa calls `claude -p` (non-interactive mode) with your subscription. No tools are allowed, no session is saved, and it runs from a private working folder. The prompt holds the 40 best pieces of evidence from each report, marked as untrusted content. For a watched topic, the previous brief is added so that what's new stands out.

If Claude Code is missing or fails, the raw brief is kept and the reason is shown on the page. Collected data is never lost.

### Or a local AI, with Ollama

In **Réglages › IA qui rédige**, pick Ollama and an installed model (`ollama pull qwen3:8b`, then `ollama serve`). It's free, and nothing leaves your machine. Briefs, Trends, topic sheets and questions then all go through that model. Expect one to a few minutes per brief with a recent graphics card. A model with at least 8 billion parameters gives readable briefs.

Settings in `.env.local`:
- `NEWSA_SYNTH_PROVIDER`: `claude-code`, `ollama` or `none`;
- `NEWSA_OLLAMA_URL` and `NEWSA_OLLAMA_MODEL`;
- `NEWSA_CLAUDE_MODEL`, for example `sonnet` (empty means the default);
- `NEWSA_BRIEF_LANGUAGE`.

## More sources

With no configuration, Newsa reads Reddit, Hacker News, Polymarket, GitHub and the press. Set up the others in **Réglages › Clés**. They are stored in `~/.config/last30days/.env`, the engine's file, readable only by you:

| Source | What you need |
| --- | --- |
| YouTube, podcasts | yt-dlp installed |
| Web | Brave Search key (free tier) |
| TikTok, Instagram, Threads | ScrapeCreators key |
| X | X token |
| Bluesky | handle and app password |
| Product Hunt votes (Radar) | Product Hunt developer token |

The **Réglages** page shows what works on your machine (`--diagnose`). Newsa always passes `--no-browser-cookies`: it never reads your browser's cookies.

## Sources and terms of use

Newsa reads public APIs and, for some Radar lists (Steam, Ollama, Journal du Hacker), web pages. It is meant for personal use at a reasonable pace: snapshots only when you click, and lists cached for 30 minutes. The Product Hunt token is for non-commercial use only. Respect each service's terms.

## Architecture

```
src/
  app/                 pages (App Router) and server actions
  components/          UI: form, Markdown brief, evidence rail, trends
  lib/
    engine/            Python engine calls, zod schemas for the versioned JSON contracts
    synth/             prompt, AI writing (Claude Code or Ollama), raw fallback brief
    jobs/              sequential run queue and watch scheduler
    repo/              SQLite access (node:sqlite, no native build)
  instrumentation.ts   starts the queue and scheduler with the server
engine/                last30days engine (cloned by setup, ignored by git)
```

A search goes through these states:
1. `queued`;
2. `collecting`: the Python engine runs with `--emit=json`, and zod validates its 1.x agent contract;
3. `synthesizing`: the AI writes the brief;
4. `done`.

Runs interrupted by a server stop are queued again on startup.

## Development

```bash
npm run dev         # http://localhost:3030 with hot reload
npm run typecheck
npm test            # unit tests, including an end-to-end run with the engine in demo mode
npm run test:pages  # every page responds, on a demo database
```

## Next ideas

- Let the AI generate the query plan (`--plan`), as in the skill, for more focused searches.
- A "Dig deeper" button on a story (`--drill`).
- Brief export (Markdown or Atom feed).

## Backups

Every day, Newsa copies its database to `data/sauvegardes/newsa-YYYY-MM-DD.db` and keeps the last 7. The copy uses `VACUUM INTO`, so it is always consistent.

To restore one:
1. Close Newsa: `systemctl --user stop newsa-app`, or stop `npm start`.
2. Copy the backup you want over `data/newsa.db`.
3. Delete `data/newsa.db-wal` and `data/newsa.db-shm`.
4. Restart the app.

The code is versioned with git. `data/`, `.env.local` and the cloned engine (`engine/`) stay out of the repository.

## License

MIT (see `LICENSE`). The [last30days](https://github.com/mvanhorn/last30days-skill) engine, downloaded at install time, is also MIT-licensed.
