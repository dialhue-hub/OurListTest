// Ranking en pareja. Cada persona califica de 1 a 5 "qué tantas ganas tiene" (en privado).
// Afinidad = promedio de los dos − 0.25 × |diferencia|  → que los dos tengan ganas pesa más que
// que una persona esté loca por ir y la otra no (4 y 4 = 4.0 supera a 5 y 3 = 3.5).
export const SCALE = [
  { n: 1, label: 'Paso' },
  { n: 2, label: 'Meh' },
  { n: 3, label: 'Puede ser' },
  { n: 4, label: 'Con ganas' },
  { n: 5, label: '¡Muero de ganas!' }
];
export const PENALTY = 0.25;
const isNum = v => Number.isFinite(v);

/** ids = [yo, la otra persona] (o solo [yo] si aún no se une nadie). */
export function affinity(item, ids) {
  const r = item.ratings || {};
  const vals = ids.map(id => r[id]).filter(isNum);
  const need = ids.length;                 // votos necesarios para que el plan quede "completo"
  const complete = vals.length === need && need > 0;
  if (!vals.length) return { votes: 0, need, complete: false, score: null, pct: null, diff: null };
  const score = vals.length === 2 ? (vals[0] + vals[1]) / 2 - PENALTY * Math.abs(vals[0] - vals[1]) : vals[0];
  return {
    votes: vals.length, need, complete, score,
    pct: Math.round(((score - 1) / 4) * 100),
    diff: vals.length === 2 ? Math.abs(vals[0] - vals[1]) : null
  };
}

export function agreementLabel(a) {
  if (a.diff == null) return '';
  if (a.diff === 0) return 'Coinciden';
  if (a.diff === 1) return 'Casi coinciden';
  if (a.diff === 2) return 'Algo distinto';
  return 'Opiniones muy distintas';
}

/** Separa los elementos en { ranked (completos, de mayor a menor afinidad), pending (faltan votos) }. */
export function split(items, ids) {
  const withA = items.map(it => ({ it, a: affinity(it, ids) }));
  const byOldest = (x, y) => (x.it.created || '').localeCompare(y.it.created || '');
  const ranked = withA.filter(x => x.a.complete).sort((x, y) => y.a.score - x.a.score || byOldest(x, y));
  const pending = withA.filter(x => !x.a.complete).sort((x, y) => (y.a.votes - x.a.votes) || byOldest(x, y));
  return { ranked, pending };
}

/** Peso para "Sorpréndeme": lo mejor calificado sale más seguido; lo que aún no se vota pesa como un 3. */
export function weight(item, ids) {
  const a = affinity(item, ids);
  const s = a.score ?? 3;
  return Math.max(0.5, s * s);
}
export function weightedPick(items, ids, rnd = Math.random) {
  const w = items.map(i => weight(i, ids));
  let r = rnd() * w.reduce((x, y) => x + y, 0);
  for (let k = 0; k < items.length; k++) { r -= w[k]; if (r <= 0) return items[k]; }
  return items[items.length - 1];
}
