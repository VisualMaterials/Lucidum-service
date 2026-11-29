// Spec 03 makes an OpenAI runner optional and behind a flag; whether v1
// includes it is open question 2 for Taylor. The flag exists (--provider
// openai) so the CLI shape is settled, but no runner is implemented and no
// OpenAI dependency is added until that question is answered.
import type { ModelProvider } from "./provider.ts";

export function openaiProvider(_model: string): ModelProvider {
  throw new Error(
    "The OpenAI runner is not implemented. Spec 03 open question 2 (include OpenAI in v1?) is still open for Taylor.",
  );
}
