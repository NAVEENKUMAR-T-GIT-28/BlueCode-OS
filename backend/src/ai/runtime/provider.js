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
  if (provider==='openai') {
    let tokens;
    try { tokens=normalizeTokenUsage(raw??{}); } catch { tokens=normalizeTokenUsage(); }
    if(tokens.kind==='estimated')tokens=normalizeTokenUsage();
    // A ledger total requires both measured components.
    const total = tokens.inputTokens===null || tokens.outputTokens===null ? null : tokens.totalTokens;
    return {...tokens,totalTokens:total,latencyMs,costInr:null};
  }
  // Only local Ollama has an approved direct cost policy in schema 35.
  return {inputTokens, outputTokens, totalTokens, latencyMs, costInr:provider === 'ollama' ? 0 : null};
}

// Opt-in accounting input. Keep normalizeUsage and the four-field B2 receipt stable.
// A single provenance applies to the supplied counts. Missing fields stay null.
export function normalizeTokenUsage(raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError('Invalid token usage');
  function tokens(value) {
    if (value == null) return null;
    if (count(value) === null) throw new RangeError('Invalid token count');
    return value;
  }
  const inputTokens = tokens(raw.inputTokens);
  const outputTokens = tokens(raw.outputTokens);
  const cachedInputTokens = tokens(raw.cachedInputTokens);
  let totalTokens = tokens(raw.totalTokens);
  if (cachedInputTokens !== null && (inputTokens === null || cachedInputTokens > inputTokens))
    throw new RangeError('Invalid cached input subset');
  if (inputTokens !== null && outputTokens !== null) {
    const sum = tokens(inputTokens + outputTokens);
    if (totalTokens !== null && totalTokens !== sum) throw new RangeError('Inconsistent token total');
    totalTokens = sum;
  } else if (totalTokens !== null && (inputTokens > totalTokens || outputTokens > totalTokens)) {
    throw new RangeError('Inconsistent partial total');
  }
  const empty = inputTokens === null && outputTokens === null && totalTokens === null;
  const {kind = empty ? 'unknown' : 'measured'} = raw;
  if (!['unknown','measured','estimated'].includes(kind) || (kind === 'unknown') !== empty)
    throw new TypeError('Inconsistent usage provenance');
  return Object.freeze({kind,inputTokens,outputTokens,totalTokens,cachedInputTokens});
}
