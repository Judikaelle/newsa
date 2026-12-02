import { describe, expect, it } from "vitest";
import { firstParams, hasKey } from "@/lib/params";
import { isLocalHost } from "@/proxy";
import { parseFeed } from "@/lib/presse/rss";

describe("corrections de la relecture", () => {
  it("garde la première valeur d'un paramètre répété", () => {
    expect(firstParams({ q: ["a", "b"], type: "all", vide: undefined })).toEqual({ q: "a", type: "all" });
  });
  it("ignore les clés héritées du prototype", () => {
    const zones = { france: "France" };
    expect(hasKey(zones, "france")).toBe(true);
    expect(hasKey(zones, "toString")).toBe(false);
    expect(hasKey(zones, "constructor")).toBe(false);
    expect(hasKey(zones, undefined)).toBe(false);
  });
  it("n'accepte que des hôtes locaux", () => {
    for (const h of ["127.0.0.1:3030", "localhost:3030", "LOCALHOST:3099", "[::1]:3030", "127.0.0.1"]) expect(isLocalHost(h)).toBe(true);
    for (const h of ["evil.example:3030", "127.0.0.1.evil.example", "localhost.evil:3030", "", null]) expect(isLocalHost(h)).toBe(false);
  });
  it("résout les liens Atom relatifs et refuse les schémas non web", () => {
    const feed = (href: string) => `<feed><entry><title>T</title><link href="${href}"/></entry></feed>`;
    expect(parseFeed(feed("/article/123"), "https://ex.org/flux.xml")[0]?.url).toBe("https://ex.org/article/123");
    expect(parseFeed(feed("steam://run/1"), "https://ex.org/flux.xml")).toEqual([]);
    expect(parseFeed(feed("file:///etc/passwd"))).toEqual([]);
  });
});

describe("vérification du moteur à l'ouverture", async () => {
  const { updateAvailable, checkIsStale } = await import("@/lib/engine/update");
  const at = "2026-12-01T08:00:00Z";
  it("signale une version plus récente seulement", () => {
    expect(updateAvailable({ installed: "v4.8.1", latest: "v4.9.0", at })).toBe(true);
    expect(updateAvailable({ installed: "v4.8.1", latest: "v4.8.1", at })).toBe(false);
    expect(updateAvailable({ installed: null, latest: "v4.9.0", at })).toBe(false);
    expect(updateAvailable(null)).toBe(false);
  });
  it("revérifie au plus une fois par jour", () => {
    expect(checkIsStale(null)).toBe(true);
    expect(checkIsStale({ installed: "v1.0.0", latest: "v1.0.0", at }, new Date("2026-12-01T20:00:00Z"))).toBe(false);
    expect(checkIsStale({ installed: "v1.0.0", latest: "v1.0.0", at }, new Date("2026-12-02T08:00:00Z"))).toBe(true);
  });
});
