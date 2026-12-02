import { config } from "../config";
import type { ParsedResearch } from "../engine/schema";
import { claudeCodeSynthesizer } from "./claude-code";
import { rawSynthesizer } from "./raw";

export interface SynthesisInput {
  readonly topic: string;
  readonly parsed: ParsedResearch;
  readonly previousBrief?: { readonly date: string; readonly markdown: string } | undefined;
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
