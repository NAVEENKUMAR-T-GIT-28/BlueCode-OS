const norm = value => String(value || "").trim().toLowerCase();
const tokens = value => norm(value).split(/[,;\n]+/).map(s => s.trim()).filter(Boolean);
function range(value) {
  const nums = String(value || "").replaceAll(",", "").match(/\d+/g)?.map(Number);
  return nums && [nums[0], nums[1] ?? (String(value).includes("+") ? Infinity : nums[0])];
}
export function evaluate(raw, icp) {
  const industry = raw.industry || "", country = raw.country || "", size = raw.headcount || raw.company_size || "";
  const facts = [raw.organization,raw.domain,industry,country,size].map(norm).join(" ");
  if (tokens(icp.exclusions).some(term => facts.includes(term))) return null;
  const fit = [];
  let score = 0;
  if (industry && icp.industries.some(i => norm(i) && norm(industry).includes(norm(i)))) { score += 45; fit.push("Industry matches ICP"); }
  const regionName = /^[a-z]{2}$/i.test(country) ? new Intl.DisplayNames(["en"], {type:"region"}).of(country.toUpperCase()) : country;
  if (country && tokens(icp.geography).some(place => place === norm(country) || place === norm(regionName))) { score += 30; fit.push("Geography matches ICP"); }
  const a = range(size);
  const ranges = tokens(String(icp.company_size || "").replace(/(\d),(?=\d{3}\b)/g, "$1")).map(range).filter(Boolean);
  if (a && ranges.some(b => a[0] <= b[1] && b[0] <= a[1])) { score += 25; fit.push("Employee ranges overlap"); }
  return { domain: norm(raw.domain), company: raw.organization || raw.domain, industry, country, size, score, fit };
}
// Domain Search already applies the ICP job title filter, including equivalent titles.
export function selectContact(emails) {
  return emails.filter(e => e?.type === "personal" && e.value && e.first_name && e.position)
    .sort((a,b) => (b.confidence || 0) - (a.confidence || 0))[0];
}
