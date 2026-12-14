import { describe, expect, it } from "vitest";
import { withoutMediaSuffix } from "@/lib/presse/releve";

describe("Flux Google News", () => {
  it("retire le nom du média en fin de titre, garde les tirets du titre", () => {
    expect(withoutMediaSuffix("What does the collapse of TRNSMT tell us? - The Guardian")).toBe("What does the collapse of TRNSMT tell us?");
    expect(withoutMediaSuffix("Brest - Lorient : le derby tourne court - Le Télégramme")).toBe("Brest - Lorient : le derby tourne court");
  });
});
