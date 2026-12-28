// Carga el banco de content/*.json, avisa de errores de edición y lo combina con lo que añade el usuario.
import { getState } from './store.js';
import { splitCloze } from './srs.js';
import { BRANCHES } from './planner.js';

export const TOPIC_LABEL = {
  futbol: 'Fútbol / Negocio', cotidiano: 'Cotidiano', exigente: 'Exigente', general: 'General',
};
export const FORMAT_LABEL = { registro: 'Cambio de registro', informe: 'Informe / caso', opinion: 'Opinión estructurada' };
export const CARD_TYPES = ['phrasal verb', 'collocation', 'expresión', 'conector'];
export const REGISTERS = ['informal', 'neutro', 'formal'];
export const CARD_TOPICS = ['futbol', 'cotidiano', 'exigente'];

export const bank = { cards: [], readings: [], genericObjections: [], speaking: [], writing: [], theory: [], resources: [], missions: [], config: null, prompts: null };
export const problems = [];

async function read(name) {
  const res = await fetch(`content/${name}.json`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`No encuentro content/${name}.json`);
  try { return JSON.parse(await res.text()); } catch (e) { throw new Error(`Hay un error de formato en content/${name}.json: ${e.message}`); }
}

function keepValid(list, file, isValid) {
  if (!Array.isArray(list)) { problems.push(`content/${file}.json debe contener una lista.`); return []; }
  const ids = new Set();
  return list.filter((item, i) => {
    const ok = item && typeof item.id === 'string' && isValid(item);
    if (!ok) problems.push(`content/${file}.json: el elemento ${i + 1} está incompleto y no se ha cargado.`);
    else if (ids.has(item.id)) { problems.push(`content/${file}.json: el id «${item.id}» está repetido.`); return false; }
    if (ok) ids.add(item.id);
    return ok;
  });
}

export function cardProblem(c) {
  if (!c || typeof c !== 'object') return 'no es una tarjeta';
  if (!c.expression || !c.definition || !c.example) return 'faltan datos';
  if (!splitCloze(c.example)[1]) return 'falta marcar el hueco con {{ }} en la frase';
  if (!CARD_TOPICS.includes(c.category)) return 'la categoría debe ser futbol, cotidiano o exigente';
  return null;
}

export async function loadContent() {
  const names = ['flashcards', 'readings', 'speaking', 'writing', 'config', 'claude-prompts', 'theory', 'listening'];
  const results = await Promise.allSettled(names.map(read));
  const [cards, readings, speaking, writing, config, prompts, theory, listening] = results.map((r) => {
    if (r.status === 'rejected') { problems.push(r.reason.message); return null; }
    return r.value;
  });
  if (!config || !prompts) throw new Error(problems.join('\n'));
  bank.config = config;
  bank.prompts = prompts;
  if (cards) bank.cards = keepValid(cards, 'flashcards', (c) => !cardProblem(c));
  if (readings) {
    bank.readings = keepValid(readings.items, 'readings', (r) => r.title && Array.isArray(r.text) && r.text.length);
    bank.genericObjections = readings.genericObjections || [];
  }
  if (speaking) bank.speaking = keepValid(speaking, 'speaking', (s) => s.title && s.situation && Array.isArray(s.tasks) && CARD_TOPICS.includes(s.category));
  if (writing) bank.writing = keepValid(writing, 'writing', (w) => w.title && w.brief && FORMAT_LABEL[w.format] && w.min > 0 && w.max >= w.min);
  if (theory) {
    bank.theory = keepValid(theory, 'theory', (t) => t.title && BRANCHES.includes(t.branch) && ['points', 'mistakes', 'phrases', 'quiz'].every((k) => Array.isArray(t[k]))
      && t.quiz.every((q) => Array.isArray(q.options) && q.options.includes(q.answer)));
  }
  if (listening) {
    bank.resources = keepValid(listening.resources, 'listening', (r) => r.title && /^https:\/\//.test(r.url));
    bank.missions = keepValid(listening.missions, 'listening', (m) => m.title && Array.isArray(m.steps));
  }
}

export const allCards = () => [...bank.cards, ...getState().userCards];
export const activeCards = () => allCards().filter((c) => !getState().hidden.includes(c.id));
export const allReadings = () => [...bank.readings, ...getState().userReadings];

/** Elige 3 expresiones del mazo: primero ya estudiadas y de la temática, y una de debate/conectores. */
export function suggestCards(topic) {
  const { srs } = getState();
  const shuffled = activeCards().map((c) => ({ c, r: Math.random() + (srs[c.id] ? 0 : 1) })).sort((a, b) => a.r - b.r).map((x) => x.c);
  const main = shuffled.filter((c) => c.category === topic).slice(0, 2);
  const link = shuffled.filter((c) => c.category === 'exigente' && !main.includes(c)).slice(0, 1);
  const rest = shuffled.filter((c) => !main.includes(c) && !link.includes(c));
  return [...main, ...link, ...rest].slice(0, 3);
}

export const lessonById = (id) => bank.theory.find((t) => t.id === id);
/** Minutos aproximados de lectura de una lección, incluido su test. */
export function lessonMinutes(t) {
  const text = [t.intro, ...t.points.map((p) => p.title + ' ' + p.text), ...t.mistakes.map((m) => `${m.wrong} ${m.right} ${m.why}`), ...t.phrases.map((p) => `${p.en} ${p.es}`)].join(' ');
  return Math.max(2, Math.round(text.split(/\s+/).length / 110) + 1);
}

/** Cuánto has usado de cada banco: { nombre: [hecho, total] }. */
export function usage() {
  const s = getState();
  const seen = (list, ids) => [list.filter((x) => ids.has(x.id)).length, list.length];
  return {
    Teoría: seen(bank.theory, new Set(Object.keys(s.theory))),
    Vocabulario: seen(activeCards(), new Set(Object.keys(s.srs))),
    Lecturas: seen(allReadings(), new Set(s.sessions.map((x) => x.readingId))),
    Speaking: seen(bank.speaking, new Set(s.sessions.map((x) => x.challengeId))),
    Writing: seen(bank.writing, new Set(s.writings.filter((w) => w.status === 'entregado').map((w) => w.taskId))),
  };
}
