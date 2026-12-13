// Adapter contract: name, model and generate({prompt, schema, traceId}).
// Translate native usage in the adapter. Recheck the same fields at the engine
// boundary for successes and exceptions. Never copy provider payloads into traces.
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;

export function normalizeUsage(raw, provider) {
  const inputTokens = count(raw?.inputTokens);
  const outputTokens = count(raw?.outputTokens);
  const totalTokens = inputTokens === null || outputTokens === null
    ? null : count(inputTokens + outputTokens);
  const latencyMs = Number.isFinite(raw?.latencyMs) && raw.latencyMs >= 0 &&
    raw.latencyMs <= Number.MAX_SAFE_INTEGER ? raw.latencyMs : null;
  // Only local Ollama has an approved direct cost policy in schema 35.
  return {inputTokens, outputTokens, totalTokens, latencyMs, costInr:provider === 'ollama' ? 0 : null};
}
