// Estado único guardado en localStorage. Todo cambio pasa por update().
import { isISO, mondayOf } from './dates.js';
import { BRANCHES } from './planner.js';

const KEY = 'english-lab';
const SAFETY_KEY = 'english-lab-copia-previa';
export const VERSION = 1;

const blank = () => ({
  app: 'english-lab', version: VERSION, configured: false, settings: {}, plans: {},
  srs: {}, userCards: [], hidden: [], srsDaily: { date: null, count: 0 },
  userReadings: [], sessions: [], writings: [], listening: [], checkpoints: {}, theory: {},
  lastBackup: null, startedAt: null,
});

let state = blank();
let onProblem = () => {};
export const onStoreProblem = (fn) => { onProblem = fn; };
export const getState = () => state;

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const num = (x, min, max) => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
const str = (x) => typeof x === 'string';

const validBlock = (b) => isObj(b) && str(b.id) && BRANCHES.includes(b.branch) && num(b.minutes, 0, 600)
  && num(b.planned, 0, 600) && num(b.day, 0, 6) && ['pending', 'done', 'trimmed'].includes(b.status)
  && (b.status !== 'done' || isISO(b.doneAt));
const validPlan = (p, week) => isObj(p) && p.week === week && isISO(week) && mondayOf(week) === week && num(p.minutes, 0, 10080)
  && Array.isArray(p.days) && p.days.every((d) => num(d, 0, 6)) && Array.isArray(p.blocks) && p.blocks.every(validBlock)
  && Array.isArray(p.extras) && p.extras.every((e) => isObj(e) && isISO(e.date) && num(e.minutes, 0, 600));
const validSrs = (s) => isObj(s) && num(s.ease, 1, 10) && num(s.interval, 0, 3650) && num(s.reps, 0, 1e5) && (s.due === null || isISO(s.due));
const validCard = (c) => isObj(c) && [c.id, c.expression, c.example, c.definition, c.category].every(str);

/** Comprueba y completa un estado. Lanza un Error legible si no es un backup de esta app. */
export function normaliseState(raw) {
  if (!isObj(raw) || raw.app !== 'english-lab') throw new Error('El archivo no es un backup de English Lab.');
  if (!num(raw.version, 1, VERSION)) throw new Error('El backup es de una versión más nueva de la app.');
  const base = blank();
  const out = { ...base };
  for (const k of Object.keys(base)) {
    if (raw[k] === undefined || raw[k] === null) continue;
    if (base[k] !== null && (Array.isArray(base[k]) !== Array.isArray(raw[k]) || typeof base[k] !== typeof raw[k])) {
      throw new Error(`El backup está dañado (campo «${k}»).`);
    }
    out[k] = raw[k];
  }
  const check = (ok, name) => { if (!ok) throw new Error(`El backup está dañado (campo «${name}»).`); };
  if (out.configured) {
    const s = out.settings;
    check(num(s.hours, 0, 168) && num(s.footballPct, 0, 100) && Array.isArray(s.days) && s.days.length && s.days.every((d) => num(d, 0, 6)), 'settings');
  }
  check(Object.entries(out.plans).every(([w, p]) => validPlan(p, w)), 'plans');
  check(Object.values(out.srs).every(validSrs), 'srs');
  check(out.userCards.every(validCard), 'userCards');
  check(out.hidden.every(str), 'hidden');
  check(out.userReadings.every((r) => isObj(r) && str(r.id) && str(r.title) && Array.isArray(r.text) && r.text.every(str)), 'userReadings');
  check(out.sessions.every((s) => isObj(s) && str(s.id) && isISO(s.date) && ['reading', 'speaking'].includes(s.kind)), 'sessions');
  check(out.writings.every((w) => isObj(w) && str(w.id) && str(w.text) && isISO(w.date)), 'writings');
  check(out.listening.every((l) => isObj(l) && str(l.id) && isISO(l.date) && num(l.minutes, 1, 1440)), 'listening');
  check(Object.values(out.checkpoints).every((c) => isObj(c) && isObj(c.scores)), 'checkpoints');
  check(Object.values(out.theory).every(isISO), 'theory');
  out.version = VERSION;
  return out;
}

export function load() {
  let text = null;
  try { text = localStorage.getItem(KEY); } catch { onProblem('Chrome no permite guardar datos en esta página.'); }
  if (!text) return;
  try {
    state = normaliseState(JSON.parse(text));
  } catch (e) {
    // No se pisa lo dañado: se aparta para poder recuperarlo a mano.
    try { localStorage.setItem(`${KEY}-dañado-${Date.now()}`, text); } catch { /* sin espacio */ }
    onProblem(`No he podido leer tus datos: ${e.message} He guardado una copia aparte. Importa tu último backup.`);
  }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    onProblem('No se ha podido guardar: el almacenamiento está lleno o bloqueado. Exporta un backup ahora.');
    return false;
  }
}
export function update(fn) { fn(state); return save(); }

export function exportText(todayIso) {
  update((s) => { s.lastBackup = todayIso; });
  return JSON.stringify(state, null, 2);
}
export function importText(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error('El archivo no contiene JSON válido.'); }
  const next = normaliseState(raw);
  try { localStorage.setItem(SAFETY_KEY, JSON.stringify(state)); } catch { /* la copia previa es un extra */ }
  const before = state;
  state = next;
  if (!save()) { state = before; throw new Error('No hay espacio para guardar este backup.'); }
}
export function hasSafetyCopy() {
  try { return !!localStorage.getItem(SAFETY_KEY); } catch { return false; }
}
export const restoreSafetyCopy = () => importText(localStorage.getItem(SAFETY_KEY));

/** Otra pestaña ha guardado cambios: se releen para no pisarlos. */
export function reloadFromOtherTab(event) {
  if (event.key !== KEY || !event.newValue) return false;
  try { state = normaliseState(JSON.parse(event.newValue)); return true; } catch { return false; }
}
export const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
