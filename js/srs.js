// Repetición espaciada tipo SM-2 con cuatro botones. Funciones puras, probadas en tests/srs.test.mjs.
import { addDays } from './dates.js';

export const GRADES = ['again', 'hard', 'good', 'easy'];
const MAX_INTERVAL = 365;
const MATURE = 21; // días de intervalo a partir de los que una tarjeta se considera asentada
export const newCard = () => ({ ease: 2.5, interval: 0, reps: 0, lapses: 0, due: null, last: null });

/** Intervalos (en días) que daría cada botón. Siempre crecen: hard < good < easy. */
export function intervals(s) {
  if (s.reps === 0) return { again: 0, hard: 1, good: 1, easy: 4 };
  const hard = Math.max(s.interval + 1, Math.round(s.interval * 1.2));
  const good = Math.max(hard + 1, s.reps === 1 ? 6 : 0, Math.round(s.interval * s.ease));
  const easy = Math.max(good + 1, Math.round(s.interval * s.ease * 1.3));
  const cap = (n) => Math.min(MAX_INTERVAL, n);
  return { again: 0, hard: cap(hard), good: cap(good), easy: cap(easy) };
}

export function review(state, grade, todayIso) {
  const s = { ...(state || newCard()) };
  const next = intervals(s)[grade];
  if (grade === 'again') {
    if (s.reps > 0) { s.lapses++; s.ease -= 0.2; }
    s.reps = 0;
  } else {
    s.reps++;
    if (grade === 'hard') s.ease -= 0.15;
    if (grade === 'easy') s.ease += 0.15;
  }
  s.ease = Math.max(1.3, Math.round(s.ease * 100) / 100);
  s.interval = next;
  s.due = addDays(todayIso, next);
  s.last = todayIso;
  return s;
}

export const isDue = (s, todayIso) => !!s && !!s.due && s.due <= todayIso;
export const isMature = (s) => !!s && s.interval >= MATURE;

export const intervalLabel = (n) =>
  n === 0 ? 'ahora' : n < 30 ? `${n} d` : n < 365 ? `${Math.round(n / 30)} mes${Math.round(n / 30) > 1 ? 'es' : ''}` : '1 año';

/** Divide "The club must {{break even}} soon." en [antes, respuesta, después]. */
export function splitCloze(example) {
  const m = /^([\s\S]*?)\{\{([\s\S]+?)\}\}([\s\S]*)$/.exec(example || '');
  return m ? [m[1], m[2], m[3]] : [example || '', '', ''];
}
/** Marca la expresión dentro de la frase si aparece tal cual. Devuelve null si no la encuentra. */
export function makeCloze(sentence, expression) {
  if (/\{\{.+?\}\}/.test(sentence)) return sentence;
  const i = sentence.toLowerCase().indexOf(expression.trim().toLowerCase());
  if (!expression.trim() || i < 0) return null;
  const end = i + expression.trim().length;
  return `${sentence.slice(0, i)}{{${sentence.slice(i, end)}}}${sentence.slice(end)}`;
}
export const normalise = (s) =>
  s.toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();

const expand = (s) => normalise(s).replace(/n't\b/g, ' not').replace(/'re\b/g, ' are').replace(/'ve\b/g, ' have').replace(/'ll\b/g, ' will').replace(/'m\b/g, ' am');

/** ¿Aparece la expresión (en su forma base o en la del ejemplo) en un texto? Es una ayuda, no un juez. */
export function detectUse(card, text) {
  const hay = ` ${expand(text)} `;
  return [card.expression, splitCloze(card.example)[1]].map(expand).filter(Boolean).some((n) => hay.includes(` ${n} `));
}
