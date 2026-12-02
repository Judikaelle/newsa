import { config } from "../config";
import type { ParsedResearch } from "../engine/schema";
import type { PressHit } from "../presse/search";
import { claudeCodeSynthesizer } from "./claude-code";
import { rawSynthesizer } from "./raw";

export interface SynthesisInput {
  readonly topic: string;
  readonly parsed: ParsedResearch;
  readonly previousBrief?: { readonly date: string; readonly markdown: string } | undefined;
  /** Articles de presse sur le sujet (Google News + flux), en plus des preuves du moteur. */
  readonly press?: readonly PressHit[];
  readonly onLog?: (line: string) => void;
  readonly signal?: AbortSignal;
}

export interface Synthesizer {
  readonly name: string;
  synthesize(input: SynthesisInput): Promise<string>;
}

export function getSynthesizer(): Synthesizer {
  return config().synthProvider === "claude-code" ? claudeCodeSynthesizer : rawSynthesizer;
}

export { rawSynthesizer };
