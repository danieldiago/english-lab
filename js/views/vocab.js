import { h, go, refresh, toast, chips, pageHead, field, onLeave, openDialog, confirmDialog, plural } from '../ui.js';
import { getState, update, uid } from '../store.js';
import { today } from '../dates.js';
import { activeCards, allCards, cardProblem, TOPIC_LABEL, CARD_TYPES, REGISTERS } from '../content.js';
import { GRADES, intervals, intervalLabel, isDue, isMature, newCard, normalise, review, splitCloze } from '../srs.js';
import { blockBar, cardDialog, currentFocus, lessonBar } from '../widgets.js';
import { speak } from '../speech.js';

const GRADE_LABEL = { again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy' };
const CATS = [['', 'Todas'], ['futbol', TOPIC_LABEL.futbol], ['cotidiano', TOPIC_LABEL.cotidiano], ['exigente', 'Exigente / Debate']];

const inCat = (c, cat) => !cat || (cat === 'vida' ? c.category !== 'futbol' : c.category === cat);
const newLeft = () => {
  const s = getState();
  const daily = s.srsDaily.date === today() ? s.srsDaily : { count: 0 };
  return Math.max(0, s.settings.newPerDay + (daily.extra || 0) - daily.count);
};
function counts(filter) {
  const { srs } = getState();
  const cards = activeCards().filter(filter);
  return { due: cards.filter((c) => isDue(srs[c.id], today())).length, fresh: cards.filter((c) => !srs[c.id]).length, total: cards.length };
}
function buildQueue(cat, focus) {
  const { srs } = getState();
  const cards = activeCards().filter((c) => inCat(c, cat));
  const due = cards.filter((c) => isDue(srs[c.id], today())).sort((a, b) => (srs[a.id].due < srs[b.id].due ? -1 : 1));
  const fresh = cards.filter((c) => !srs[c.id]).map((c) => ({ c, r: Math.random() + (focus && c.focus !== focus ? 1 : 0) })).sort((a, b) => a.r - b.r).map((x) => x.c).slice(0, newLeft());
  return [...due, ...fresh].map((c) => c.id);
}

/** Importa las tarjetas que devuelve Claude (acepta texto alrededor del bloque JSON). */
export function parseCards(text) {
  const from = text.indexOf('['), to = text.lastIndexOf(']');
  if (from < 0 || to < from) throw new Error('No encuentro una lista de tarjetas en ese texto.');
  let list;
  try { list = JSON.parse(text.slice(from, to + 1)); } catch { throw new Error('El JSON está incompleto o mal copiado.'); }
  const known = new Set(allCards().map((c) => c.expression.toLowerCase()));
  const cards = [], skipped = [];
  for (const raw of list) {
    const problem = cardProblem(raw) || (known.has(String(raw.expression).toLowerCase()) ? 'ya está en tu mazo' : null);
    if (problem) { skipped.push(`${raw?.expression || 'Tarjeta sin nombre'}: ${problem}`); continue; }
    known.add(raw.expression.toLowerCase());
    cards.push({
      id: `u-${uid()}`, expression: String(raw.expression), example: String(raw.example), definition: String(raw.definition), category: raw.category,
      type: CARD_TYPES.includes(raw.type) ? raw.type : 'expresión', register: REGISTERS.includes(raw.register) ? raw.register : 'neutro',
    });
  }
  return { cards, skipped };
}
function pasteDialog() {
  openDialog('Pegar tarjetas de Claude', (close) => {
    const area = h('textarea', { rows: 9, placeholder: '[{"expression": "…", …}]' });
    const out = h('div');
    return h('div', null, h('p', { class: 'muted' }, 'Los prompts de corrección le piden a Claude expresiones nuevas en este formato. Pega aquí su bloque de código.'), area, out,
      h('div', { class: 'row end' }, h('button', {
        class: 'btn primary', onclick: () => {
          try {
            const { cards, skipped } = parseCards(area.value);
            update((s) => { s.userCards.push(...cards); });
            if (cards.length) toast(`${plural(cards.length, 'tarjeta añadida', 'tarjetas añadidas')}.`);
            if (skipped.length) { area.value = ''; out.replaceChildren(h('p', { class: 'notice warn' }, `No se han añadido: ${skipped.join('; ')}.`)); } else close();
            refresh();
          } catch (e) { out.replaceChildren(h('p', { class: 'notice warn' }, e.message)); }
        },
      }, 'Añadir al mazo')));
  });
}

function reviewTab(params) {
  const cat = params.cat === 'vida' || CATS.some(([v]) => v === params.cat) ? params.cat : '';
  const focus = currentFocus('vocab', params);
  let queue = buildQueue(cat, focus);
  let answered = 0, shown = false;
  const stage = h('div');
  const lang = getState().settings.voice || 'en-GB';
  let actions = {};

  function draw() {
    shown = false;
    const card = allCards().find((c) => c.id === queue[0]);
    if (!card) return drawEnd();
    const [before, answer, after] = splitCloze(card.example);
    const state = getState().srs[card.id];
    const input = h('input', { class: 'en', lang: 'en', placeholder: 'Escríbela o dila en voz alta', 'aria-label': 'Tu respuesta', autocomplete: 'off', spellcheck: 'false' });
    const gap = h('span', { class: 'gap' }, ' '.repeat(12));
    const foot = h('div', { class: 'row center' });
    const extra = h('div');

    const reveal = () => {
      if (shown) return;
      shown = true;
      gap.textContent = answer; gap.classList.add('filled');
      const typed = normalise(input.value);
      const right = typed && [answer, card.expression].map(normalise).includes(typed);
      input.disabled = true;
      extra.replaceChildren(
        typed ? h('p', { class: right ? 'ok' : 'miss' }, right ? 'Correcto.' : `Has escrito: ${input.value}`) : '',
        h('p', null, h('strong', { class: 'en', lang: 'en' }, card.expression), h('span', { class: 'hint' }, ` ${card.type}`)),
        h('button', { class: 'link', onclick: () => speak(before + answer + after, lang) }, 'Escuchar la frase'));
      const iv = intervals(state || newCard());
      foot.replaceChildren(...GRADES.map((g, i) => h('button', { class: 'btn grade', onclick: () => grade(g) }, h('strong', null, GRADE_LABEL[g]), h('span', { class: 'hint' }, `${intervalLabel(iv[g])} · tecla ${i + 1}`))));
      foot.children[2].focus();
    };
    const grade = (g) => {
      if (!shown) return;
      update((s) => {
        if (!s.srs[card.id]) {
          if (s.srsDaily.date !== today()) s.srsDaily = { date: today(), count: 0 };
          s.srsDaily.count++;
        }
        s.srs[card.id] = review(s.srs[card.id], g, today());
      });
      queue.shift();
      if (g === 'again') queue.splice(Math.min(4, queue.length), 0, card.id);
      answered++;
      draw();
    };
    actions = { reveal, grade };
    foot.append(h('button', { class: 'btn primary', onclick: reveal }, 'Mostrar respuesta'));
    stage.replaceChildren(h('section', { class: 'panel flash' },
      h('div', { class: 'row between hint' }, h('span', null, `${TOPIC_LABEL[card.category]} · ${card.register}${state ? '' : ' · nueva'}`), h('span', null, `Quedan ${queue.length}`)),
      h('p', { class: 'sentence en', lang: 'en' }, before, gap, after),
      h('p', { class: 'en muted', lang: 'en' }, card.definition), input, extra, foot));
    if (matchMedia('(pointer: fine)').matches) input.focus();
  }
  function drawEnd() {
    actions = {};
    const rest = cat ? buildQueue('', focus) : [];
    const fresh = counts((c) => inCat(c, cat)).fresh;
    stage.replaceChildren(h('section', { class: 'panel' },
      h('h2', null, answered ? `Listo: ${plural(answered, 'respuesta', 'respuestas')}` : 'No hay nada pendiente aquí'),
      h('p', { class: 'muted' }, rest.length ? `Quedan ${plural(rest.length, 'tarjeta', 'tarjetas')} en otras categorías.`
        : fresh ? `Has llegado a tus tarjetas nuevas de hoy. Aún te quedan ${fresh} sin ver aquí. Recuerda que cada tarjeta nueva trae repasos los próximos días.` : 'Has visto todas las tarjetas de esta categoría. En Ajustes puedes pedir contenido nuevo.'),
      !rest.length && fresh > 0 && h('button', { class: 'btn primary', onclick: () => {
        update((s) => { if (s.srsDaily.date !== today()) s.srsDaily = { date: today(), count: 0 }; s.srsDaily.extra = (s.srsDaily.extra || 0) + 10; });
        queue = buildQueue(cat, focus); draw();
      } }, 'Estudiar 10 nuevas más'),
      rest.length > 0 && h('button', { class: 'btn primary', onclick: () => go('vocab', { block: params.block }) }, 'Seguir con las demás')));
  }
  const keys = (e) => {
    if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
    const typing = e.target.matches('input:not([disabled]), textarea, select');
    if (!shown && actions.reveal && (e.key === 'Enter' || (e.key === ' ' && !typing)) && !e.target.matches('button, a')) { e.preventDefault(); actions.reveal(); }
    else if (shown && ['1', '2', '3', '4'].includes(e.key) && !typing) { e.preventDefault(); actions.grade(GRADES[e.key - 1]); }
  };
  document.addEventListener('keydown', keys);
  onLeave(() => document.removeEventListener('keydown', keys));

  const lane = (title, sub, target) => {
    const c = counts((x) => inCat(x, target));
    return h('button', { class: 'lane', 'aria-pressed': String(cat === target), onclick: () => go('vocab', { cat: target, block: params.block }) },
      h('strong', null, title), h('span', { class: 'hint' }, sub), h('span', null, `${c.due} para repasar · ${c.fresh} sin ver · ${c.total} en total`));
  };
  draw();
  return h('div', null, lessonBar('vocab', params.block),
    h('div', { class: 'lanes' },
      lane('Carril fútbol', 'Fútbol y negocio', 'futbol'),
      lane('Carril vida real', 'Cotidiano, debate y conectores', 'vida')),
    chips(CATS, cat, (v) => go('vocab', { cat: v, block: params.block }), 'Categoría'),
    stage, blockBar('vocab', params.block));
}

function deckTab() {
  const box = h('div', { class: 'table-wrap' });
  let query = '', cat = '';
  const filters = h('div');
  function draw() {
    const { srs, hidden, userCards } = getState();
    const own = new Set(userCards.map((c) => c.id));
    const rows = allCards().filter((c) => (!cat || c.category === cat) && (!query || normalise(`${c.expression} ${c.definition}`).includes(normalise(query))));
    filters.replaceChildren(chips(CATS, cat, (v) => { cat = v; draw(); }, 'Categoría'));
    box.replaceChildren(rows.length ? h('table', null,
      h('thead', null, h('tr', null, ['Expresión', 'Categoría', 'Registro', 'Próximo repaso', ''].map((t) => h('th', null, t)))),
      h('tbody', null, rows.map((c) => {
        const st = srs[c.id], off = hidden.includes(c.id);
        return h('tr', { class: off ? 'off' : '' },
          h('td', null, h('span', { class: 'en', lang: 'en' }, c.expression), h('span', { class: 'hint block-hint', lang: 'en' }, c.definition)),
          h('td', null, TOPIC_LABEL[c.category]), h('td', null, c.register),
          h('td', null, off ? 'Pausada' : !st ? 'Sin ver' : isDue(st, today()) ? 'Hoy' : `${st.due.split('-').reverse().join('/')}${isMature(st) ? ' · asentada' : ''}`),
          h('td', { class: 'row' },
            h('button', { class: 'link', onclick: () => { update((s) => { s.hidden = off ? s.hidden.filter((x) => x !== c.id) : [...s.hidden, c.id]; }); draw(); } }, off ? 'Reactivar' : 'Pausar'),
            own.has(c.id) && h('button', { class: 'link', onclick: () => cardDialog(c, draw) }, 'Editar'),
            own.has(c.id) && h('button', {
              class: 'link', onclick: async () => {
                if (!await confirmDialog('Borrar tarjeta', `Se borrará «${c.expression}» y su progreso.`, 'Borrar')) return;
                update((s) => { s.userCards = s.userCards.filter((x) => x.id !== c.id); delete s.srs[c.id]; s.hidden = s.hidden.filter((x) => x !== c.id); });
                draw();
              },
            }, 'Borrar')));
      }))) : h('p', { class: 'muted' }, 'Ninguna tarjeta coincide.'));
  }
  draw();
  return h('div', null, field('Buscar', h('input', { type: 'search', oninput: (e) => { query = e.target.value; draw(); } })), filters, box);
}

export default function vocabView(params) {
  const tab = params.tab === 'mazo' ? 'mazo' : '';
  return h('div', null,
    pageHead('Vocabulario', 'Expresiones, colocaciones y phrasal verbs en contexto',
      h('button', { class: 'btn', onclick: () => cardDialog({}, refresh) }, '+ Nueva tarjeta'),
      h('button', { class: 'btn', onclick: pasteDialog }, 'Pegar tarjetas de Claude')),
    chips([['', 'Repasar'], ['mazo', 'Ver el mazo']], tab, (v) => go('vocab', { tab: v }), 'Vista'),
    tab ? deckTab() : reviewTab(params));
}
