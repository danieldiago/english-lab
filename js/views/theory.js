import { h, go, href, chips, pageHead } from '../ui.js';
import { getState, update } from '../store.js';
import { today, mondayOf, formatDate } from '../dates.js';
import { BRANCHES, BRANCH_LABEL } from '../planner.js';
import { bank, TOPIC_LABEL, activeCards, lessonById, lessonMinutes } from '../content.js';
import { speak } from '../speech.js';

const meta = (l) => `${BRANCH_LABEL[l.branch]} · ${TOPIC_LABEL[l.topic]} · ${lessonMinutes(l)} min`;

function listView(params) {
  const { theory, plans } = getState();
  const plan = plans[mondayOf(today())];
  const week = plan ? new Set(plan.blocks.filter((b) => b.status === 'pending').map((b) => b.lesson)) : new Set();
  const branch = BRANCHES.includes(params.rama) ? params.rama : '';
  const items = bank.theory.filter((l) => !branch || l.branch === branch)
    .sort((a, b) => week.has(b.id) - week.has(a.id) || !!theory[a.id] - !!theory[b.id]);
  return h('div', null,
    pageHead('Teoría', `${Object.keys(theory).filter(lessonById).length} de ${bank.theory.length} lecciones leídas. El plan te asigna una en cada bloque.`),
    chips([['', 'Todas'], ...BRANCHES.map((b) => [b, BRANCH_LABEL[b]])], branch, (v) => go('teoria', { rama: v }), 'Rama'),
    h('ul', { class: 'cards' }, items.map((l) => h('li', { class: 'panel' },
      h('p', { class: 'hint' }, meta(l)), h('h3', null, h('a', { href: href('teoria', { id: l.id }) }, l.title)),
      (week.has(l.id) || theory[l.id]) && h('p', { class: 'ok hint' }, [week.has(l.id) && 'Toca esta semana', theory[l.id] && `Leída el ${formatDate(theory[l.id])}`].filter(Boolean).join(' · '))))));
}

function quizItem(q) {
  const result = h('p', { class: 'hint', 'aria-live': 'polite' });
  const options = q.options.map((o) => ({ o, r: Math.random() })).sort((a, b) => a.r - b.r).map(({ o }) => o);
  const buttons = options.map((o) => h('button', {
    class: 'btn', onclick: (e) => {
      const right = o === q.answer;
      e.target.classList.add(right ? 'is-right' : 'is-wrong');
      result.textContent = right ? 'Correcto.' : `No. La respuesta es: ${q.answer}`;
      result.className = right ? 'ok hint' : 'miss hint';
      buttons.forEach((b, i) => { b.disabled = true; if (options[i] === q.answer) b.classList.add('is-right'); });
    },
  }, o));
  return h('div', { class: 'quiz' }, h('p', null, q.question), h('div', { class: 'row' }, buttons), result);
}

function lessonView(l, params) {
  const s = getState();
  const plan = s.plans[mondayOf(today())];
  const block = plan?.blocks.find((b) => b.id === params.block && b.lesson === l.id);
  const lang = s.settings.voice || 'en-GB';
  const cards = l.branch === 'vocab' ? activeCards().filter((c) => c.focus === l.focus) : [];
  const read = () => update((st) => { st.theory[l.id] = today(); });
  const practise = () => {
    read();
    if (block) go(l.branch, { cat: block.topic, block: block.id, min: block.minutes });
    else go(l.branch, { cat: l.topic === 'general' && l.branch !== 'listening' ? '' : l.topic, focus: l.focus });
  };
  return h('div', { class: 'lesson' },
    pageHead(l.title, meta(l), h('a', { class: 'btn', href: href('teoria', { rama: l.branch }) }, '← Lecciones')),
    h('p', { class: 'lead' }, l.intro),
    h('section', null, l.points.map((p) => h('div', { class: 'point' }, h('h2', null, p.title), h('p', null, p.text)))),
    l.mistakes.length > 0 && h('section', null, h('h2', null, 'Errores típicos'), h('ul', { class: 'mistakes' }, l.mistakes.map((m) => h('li', null,
      h('p', { class: 'en miss' }, h('span', { class: 'mark', 'aria-label': 'Incorrecto' }, '✕'), m.wrong), h('p', { class: 'en ok' }, h('span', { class: 'mark', 'aria-label': 'Correcto' }, '✓'), m.right), h('p', { class: 'hint' }, m.why))))),
    l.phrases.length > 0 && h('section', null, h('h2', null, 'Frases listas para usar'), h('ul', { class: 'phrases' }, l.phrases.map((p) => h('li', null,
      h('button', { class: 'ghost', 'aria-label': `Escuchar: ${p.en}`, onclick: () => speak(p.en, lang) }, '▶'),
      h('div', null, h('p', { class: 'en', lang: 'en' }, p.en), h('p', { class: 'hint' }, p.es)))))),
    cards.length > 0 && h('details', { class: 'panel' }, h('summary', null, h('strong', null, `Expresiones de este tema (${cards.length})`)),
      h('p', { class: 'muted' }, 'Son las que saldrán primero al repasar vocabulario.'),
      h('dl', { class: 'glossary' }, cards.map((c) => h('div', null, h('dt', { class: 'en', lang: 'en' }, c.expression), h('dd', { lang: 'en' }, c.definition))))),
    l.quiz.length > 0 && h('section', { class: 'panel' }, h('h2', null, 'Compruébalo'), l.quiz.map(quizItem)),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: practise }, block ? 'Leída: empezar el bloque' : 'Leída: practicar'),
      h('button', { class: 'btn', onclick: () => { read(); if (block) go('plan'); else go('teoria', { rama: l.branch }); } }, block ? 'Leída: volver al plan' : 'Marcar como leída')));
}

export default function theoryView(params) {
  const lesson = params.id && lessonById(params.id);
  return lesson ? lessonView(lesson, params) : listView(params);
}
