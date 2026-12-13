import {normalizeTokenUsage} from './provider.js';

// Server-only calculator. Rates are decimal strings per million tokens.
// fxRate is target currency per source unit. No settlement rounding here.
function decimal(value) {
  if (value == null) return null;
  if (typeof value !== 'string' || !/^(0|[1-9]\d*)(\.\d+)?$/.test(value))
    throw new TypeError('Expected nonnegative decimal string');
  const [whole,fraction=''] = value.split('.');
  return {units:BigInt(whole+fraction),scale:fraction.length};
}

function format(units,scale) {
  const digits = units.toString().padStart(scale+1,'0');
  const fraction = digits.slice(-scale).replace(/0+$/,'');
  return digits.slice(0,-scale) + (fraction ? '.'+fraction : '');
}

export function calculateTokenCost(raw, pricing) {
  const usage = normalizeTokenUsage(raw);
  const unknown = reason => ({status:'unknown',reason,amount:null,sourceAmount:null});
  if (pricing == null) return unknown('missing_pricing');
  const {version,currency,targetCurrency,fxRate,inputPerMillion,cachedInputPerMillion,outputPerMillion} = pricing;
  if (typeof version !== 'string' || !version.trim() ||
      ![currency,targetCurrency].every(c=>typeof c==='string' && /^[A-Z]{3}$/.test(c)))
    throw new TypeError('Invalid pricing identity');
  const input = decimal(inputPerMillion);
  const cached = decimal(cachedInputPerMillion);
  const output = decimal(outputPerMillion);
  const fx = decimal(fxRate);
  if (!fx) return unknown('missing_fx');
  if (!fx.units || (currency===targetCurrency && fx.units!==10n**BigInt(fx.scale)))
    throw new RangeError('Invalid conversion rate');

  const {inputTokens,outputTokens,cachedInputTokens} = usage;
  if (inputTokens===null || outputTokens===null) return unknown('incomplete_usage');
  const scale = Math.max(input?.scale??0,cached?.scale??0,output?.scale??0);
  const align = rate => rate && rate.units * 10n**BigInt(scale-rate.scale);
  // Missing cache data is immaterial only when no input was used or both rates agree.
  if (inputTokens>0 && cachedInputTokens===null && (!input || align(input)!==align(cached)))
    return unknown('unknown_cache_split');
  const subset = cachedInputTokens ?? 0;
  const parts = [[inputTokens-subset,input],[subset,cached],[outputTokens,output]];
  let units = 0n;
  for (const [tokens,rate] of parts) {
    if (!tokens) continue;
    if (!rate) return unknown('missing_rate');
    units += BigInt(tokens)*align(rate);
  }
  return {status:'calculated',usageKind:usage.kind,version,currency,targetCurrency,fxRate,
    sourceAmount:format(units,scale+6),amount:format(units*fx.units,scale+6+fx.scale)};
}
