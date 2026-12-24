// Whatever the AI says, the app only ever gets short names and sensible numbers.
type Raw = Record<string, unknown>;
const num = (v: unknown, max: number) => { const x = Number(v); return Number.isFinite(x) ? Math.round(Math.min(max, Math.max(0, x)) * 10) / 10 : 0; };
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
export function clean(raw: unknown) {
  const r = (raw ?? {}) as Raw, u = (r.unsure ?? {}) as Raw;
  const items = (Array.isArray(r.items) ? r.items : []).slice(0, 12).map((i: Raw) => {
    const grams = num(i?.grams, 3000), protein = num(i?.protein, 300), carbs = num(i?.carbs, 600), fat = num(i?.fat, 300);
    const macros = protein * 4 + carbs * 4 + fat * 9; let kcal = num(i?.kcal, 5000);
    // calories well under what the protein, carbs and fat add up to, or more than pure fat could have, is a slip: go by the macros.
    // (Drinks with alcohol rightly have more calories than their macros.)
    if (macros > 20 && (kcal < macros * 0.7 || kcal > grams * 9.3)) kcal = Math.round(macros);
    return { zh: str(i?.zh, 60) || str(i?.en, 60), en: str(i?.en, 60) || str(i?.zh, 60), grams, low: Math.min(grams, num(i?.grams_low, 3000) || grams), high: Math.max(grams, num(i?.grams_high, 3000)), kcal, protein, carbs, fat };
  }).filter(i => i.zh && i.grams > 0);
  return { food: r.is_food !== false && items.length > 0, items, unsure: { zh: str(u.zh, 160), en: str(u.en, 160) } };
}
