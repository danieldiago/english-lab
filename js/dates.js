// Fechas locales como texto 'YYYY-MM-DD'. Se calcula a mediodía para evitar errores por cambio de hora.
export const DAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
export const DAY_SHORT = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];

export function toISO(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function fromISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}
export const today = () => toISO(new Date());

export function addDays(iso, n) {
  const d = fromISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}
/** Días de a hasta b (positivo si b es posterior). */
export function diffDays(a, b) {
  return Math.round((fromISO(b) - fromISO(a)) / 86400000);
}
/** 0 = lunes … 6 = domingo */
export const weekdayIndex = (iso) => (fromISO(iso).getDay() + 6) % 7;
export const mondayOf = (iso) => addDays(iso, -weekdayIndex(iso));

export function isISO(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && toISO(fromISO(s)) === s;
}
export function formatDate(iso, opts = { day: 'numeric', month: 'short' }) {
  return fromISO(iso).toLocaleDateString('es-ES', opts);
}
export function formatWeek(monday) {
  return `${formatDate(monday)} – ${formatDate(addDays(monday, 6), { day: 'numeric', month: 'short', year: 'numeric' })}`;
}
export const monthOf = (iso) => iso.slice(0, 7);
export function monthLabel(ym) {
  const s = fromISO(ym + '-01').toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  return s[0].toUpperCase() + s.slice(1);
}
/** Lista de meses 'YYYY-MM' entre dos fechas, ambas incluidas. */
export function monthsBetween(fromIso, toIso) {
  const out = [];
  let [y, m] = fromIso.split('-').map(Number);
  const end = monthOf(toIso);
  for (;;) {
    const ym = `${y}-${String(m).padStart(2, '0')}`;
    if (ym > end) return out;
    out.push(ym);
    if (++m > 12) { m = 1; y++; }
  }
}
