const development = (process.env.NODE_ENV || 'development') === 'development';
const mode = process.env.FOLLOWUP_MODE || (development ? 'development' : 'production');
function seconds(key, fallback) {
  const value = Number(process.env[key] ?? fallback);
  if (!Number.isSafeInteger(value) || value < 1 || value > 31536000) throw new Error('Invalid ' + key);
  return value;
}
export const config = {
  enabled: (process.env.FOLLOWUP_ENABLED ?? String(development)) === 'true', mode,
  delays: ['FOLLOWUP_1_DELAY_SECONDS','FOLLOWUP_FINAL_CHECK_DELAY_SECONDS']
    .map(key => seconds(key, mode === 'development' ? 60 : 3 * 86400)),
};
