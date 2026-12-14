// Only the provider projection changes. Never write taxonomy labels back to an ICP.
const aliases = new Map([
  ['technology', 'Technology, Information and Internet'],
  ['it services', 'IT Services and IT Consulting']
]);
const key = value => typeof value === 'string' ? value.trim().replace(/\s+/g,' ').toLowerCase() : '';

export function industryMapper(catalog) {
  if (!Array.isArray(catalog) || !catalog.length || catalog.some(label => !key(label)))
    throw Error('HUNTER_CATALOG_UNAVAILABLE');
  const labels = new Map(catalog.map(label => [key(label),label]));
  return industries => {
    if (!Array.isArray(industries) || !industries.length) throw Error('UNSUPPORTED_INDUSTRY');
    return [...new Set(industries.map(value => {
      const normalized = key(value);
      const label = labels.get(key(aliases.get(normalized) ?? normalized));
      if (!label) throw Error('UNSUPPORTED_INDUSTRY');
      return label;
    }))];
  };
}

export async function loadIndustries() {
  const response = await fetch('https://hunter.io/files/industries.json', {
    redirect:'error', signal:AbortSignal.timeout(12000)
  });
  if (!response.ok) throw Error('HUNTER_CATALOG_UNAVAILABLE');
  return industryMapper(await response.json());
}
