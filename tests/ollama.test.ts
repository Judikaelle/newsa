import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Un faux serveur Ollama : on vérifie la requête envoyée et le traitement de la réponse.
let server: http.Server;
let lastBody: Record<string, unknown> = {};
let reply: { status: number; body: unknown } = { status: 200, body: {} };

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (req.url === "/api/tags") {
        res.end(JSON.stringify({ models: [{ name: "qwen3:8b" }, { name: "nomic-embed-text:latest" }] }));
        return;
      }
      lastBody = JSON.parse(raw || "{}");
      res.statusCode = reply.status;
      res.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  Object.assign(process.env, {
    NEWSA_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "newsa-ollama-")),
    NEWSA_SYNTH_PROVIDER: "ollama",
    NEWSA_OLLAMA_URL: `http://127.0.0.1:${port}/`,
    NEWSA_OLLAMA_MODEL: "qwen3:8b",
  });
});
afterAll(() => server.close());

describe("Ollama", () => {
  it("envoie système et prompt avec une grande fenêtre de contexte, retire le raisonnement <think>", async () => {
    const { askClaude } = await import("@/lib/synth/claude-code");
    reply = { status: 200, body: { message: { content: "<think>je réfléchis</think>\n\n## Brief\nTexte" } } };
    expect(await askClaude({ system: "Tu rédiges.", prompt: "Les preuves" })).toBe("## Brief\nTexte");
    expect(lastBody).toMatchObject({
      model: "qwen3:8b",
      stream: false,
      messages: [
        { role: "system", content: "Tu rédiges." },
        { role: "user", content: "Les preuves" },
      ],
      options: { num_ctx: 32768 },
    });
  });

  it("transmet l'erreur d'Ollama (modèle absent…) et refuse une réponse vide", async () => {
    const { askClaude } = await import("@/lib/synth/claude-code");
    reply = { status: 404, body: { error: 'model "qwen3:8b" not found' } };
    await expect(askClaude({ system: "s", prompt: "p" })).rejects.toThrow(/not found/);
    reply = { status: 200, body: { message: { content: "  " } } };
    await expect(askClaude({ system: "s", prompt: "p" })).rejects.toThrow(/vide/);
  });

  it("liste les modèles qui savent écrire, et null si Ollama ne répond pas", async () => {
    const { ollamaModels } = await import("@/lib/synth/claude-code");
    expect(await ollamaModels(process.env.NEWSA_OLLAMA_URL!.replace(/\/$/, ""))).toEqual(["qwen3:8b"]);
    expect(await ollamaModels("http://127.0.0.1:9")).toBeNull();
  });

  it("le choix fait dans Réglages l'emporte sur .env.local", async () => {
    const { config, aiName } = await import("@/lib/config");
    const { writeUserSettings, UserSettingsSchema } = await import("@/lib/user-settings");
    writeUserSettings(config().dataDir, UserSettingsSchema.parse({ ia: "none" }));
    expect(config().synthProvider).toBe("none");
    writeUserSettings(config().dataDir, UserSettingsSchema.parse({ ia: "ollama", ollamaModele: "glm:9b" }));
    expect(aiName()).toBe("Ollama (glm:9b)");
  });
});
