// Presentation only: never infer a quota or total from other categories.
export function allowanceView(categories, category) {
  const matches = Array.isArray(categories) ? categories.filter(c => c?.category === category) : [];
  const item = matches.length === 1 ? matches[0] : null;
  const valid = n => Number.isSafeInteger(n) && n >= 0;
  const remaining = valid(item?.remaining) ? item.remaining : null;
  const limit = valid(item?.limit) ? item.limit : null;
  const percent = remaining !== null && limit > 0 && remaining <= limit ? remaining / limit * 100 : null;
  return { remaining, limit, percent };
}
