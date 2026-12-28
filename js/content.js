// Carga el banco de content/*.json, avisa de errores de edición y lo combina con lo que añade el usuario.
import { getState } from './store.js';
import { splitCloze } from './srs.js';

export const TOPIC_LABEL = {
  futbol: 'Fútbol / Negocio', cotidiano: 'Cotidiano', exigente: 'Exigente', general: 'General',
};
export const FORMAT_LABEL = { registro: 'Cambio de registro', informe: 'Informe / caso', opinion: 'Opinión estructurada' };
export const CARD_TYPES = ['phrasal verb', 'collocation', 'expresión', 'conector'];
export const REGISTERS = ['informal', 'neutro', 'formal'];
export const CARD_TOPICS = ['futbol', 'cotidiano', 'exigente'];

export const bank = { cards: [], readings: [], genericObjections: [], speaking: [], writing: [], config: null, prompts: null };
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
  const names = ['flashcards', 'readings', 'speaking', 'writing', 'config', 'claude-prompts'];
  const results = await Promise.allSettled(names.map(read));
  const [cards, readings, speaking, writing, config, prompts] = results.map((r) => {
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
