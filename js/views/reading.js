import { h, go, refresh, toast, chips, pageHead, field, select, openDialog, confirmDialog, copyText, href } from '../ui.js';
import { getState, update, uid } from '../store.js';
import { today } from '../dates.js';
import { allReadings, bank, TOPIC_LABEL } from '../content.js';
import { blockBar, cardDialog, voicePanel, transcriptBox, historyItem, optionalTimer, lessonBar } from '../widgets.js';
import { readingPrompt, wordCount } from '../prompts.js';

const length = (r) => wordCount(r.text.join(' '));

function pasteDialog() {
  openDialog('Añadir un texto propio', (close) => {
    const title = h('input', { required: true });
    const text = h('textarea', { required: true, rows: 10, class: 'en', lang: 'en' });
    const topic = select([['futbol', TOPIC_LABEL.futbol], ['exigente', TOPIC_LABEL.exigente], ['cotidiano', TOPIC_LABEL.cotidiano]], 'futbol');
    const objection = h('textarea', { rows: 2, class: 'en', lang: 'en' });
    return h('form', {
      onsubmit: (e) => {
        e.preventDefault();
        const paragraphs = text.value.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
        if (!paragraphs.length || !title.value.trim()) return;
        const r = { id: `u-${uid()}`, title: title.value.trim(), topic: topic.value, text: paragraphs, objections: objection.value.trim() ? [objection.value.trim()] : [] };
        update((s) => { s.userReadings.push(r); });
        close();
        go('reading', { id: r.id });
      },
    }, field('Título', title), field('Texto en inglés', text, 'Deja una línea en blanco entre párrafos.'), field('Temática', topic),
    field('Objeción que quieres defender (opcional)', objection, 'Si la dejas vacía, se usa una pregunta crítica general.'),
    h('div', { class: 'row end' }, h('button', { class: 'btn primary' }, 'Guardar y leer')));
  });
}

function listView(params) {
  const cat = params.cat || '';
  const { sessions, userReadings } = getState();
  const mine = sessions.filter((s) => s.kind === 'reading');
  const times = (id) => mine.filter((s) => s.readingId === id).length;
  const items = allReadings().filter((r) => !cat || r.topic === cat).sort((a, b) => times(a.id) - times(b.id));
  return h('div', null,
    pageHead('Lectura y defensa oral', 'Lee un caso, resúmelo en 2 minutos y defiende tu postura', h('button', { class: 'btn', onclick: pasteDialog }, '+ Pegar un texto')),
    lessonBar('reading', params.block),
    chips([['', 'Todos'], ['futbol', TOPIC_LABEL.futbol], ['exigente', TOPIC_LABEL.exigente], ['cotidiano', TOPIC_LABEL.cotidiano]], cat, (v) => go('reading', { ...params, cat: v }), 'Temática'),
    items.length ? h('ul', { class: 'cards' }, items.map((r) => h('li', { class: 'panel' },
      h('h3', { class: 'en', lang: 'en' }, r.title),
      h('p', { class: 'hint' }, `${TOPIC_LABEL[r.topic]} · ${length(r)} palabras${times(r.id) ? ` · practicado ${times(r.id)} ${times(r.id) === 1 ? 'vez' : 'veces'}` : ''}`),
      h('div', { class: 'row' }, h('a', { class: 'btn primary small', href: href('reading', { id: r.id, block: params.block }) }, 'Leer'),
        userReadings.some((u) => u.id === r.id) && h('button', {
          class: 'link', onclick: async () => {
            if (await confirmDialog('Borrar texto', `Se borrará «${r.title}».`, 'Borrar')) { update((s) => { s.userReadings = s.userReadings.filter((u) => u.id !== r.id); }); refresh(); }
          },
        }, 'Borrar'))))) : h('p', { class: 'muted' }, 'No hay textos de esta temática. Pega uno propio.'),
    h('h2', null, 'Historial'),
    mine.length ? [...mine].reverse().map((s) => {
      const r = allReadings().find((x) => x.id === s.readingId);
      return historyItem(s, {
        store: 'sessions', summary: s.title, onDelete: refresh, prompt: r && (() => readingPrompt(r, s)),
        body: h('div', { class: 'en', lang: 'en' }, h('p', null, h('strong', null, 'Summary: '), s.summary || '–'), h('p', { class: 'muted' }, s.objection), h('p', null, h('strong', null, 'Defence: '), s.defence || '–')),
      });
    }) : h('p', { class: 'muted' }, 'Aquí aparecerán tus resúmenes y defensas.'));
}

/** Frase completa que contiene la selección, para usarla como ejemplo de la tarjeta. */
function sentenceAround(paragraph, start, picked) {
  let from = 0;
  for (const part of paragraph.match(/[^.!?]+[.!?]*["”']?\s*/g) || [paragraph]) {
    if (start >= from && start < from + part.length) return part.includes(picked) ? part.trim() : paragraph;
    from += part.length;
  }
  return paragraph;
}
function readSelection() {
  const sel = getSelection();
  const text = sel.toString().replace(/\s+/g, ' ').trim();
  if (!text || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0);
  const p = (range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer).closest?.('.article p');
  if (!p) return null;
  const before = document.createRange();
  before.selectNodeContents(p);
  before.setEnd(range.startContainer, range.startOffset);
  const lead = range.toString().length - range.toString().trimStart().length;
  return { expression: text, example: sentenceAround(p.textContent, before.toString().length + lead, text) };
}

function sessionView(reading, params) {
  const past = getState().sessions.filter((x) => x.readingId === reading.id).map((x) => x.objection);
  const all = [...(reading.objections || []), ...bank.genericObjections];
  const unused = all.filter((o) => !past.includes(o));
  const pool = unused.length ? unused.slice(0, 2) : all;
  const s = { summary: '', summarySeconds: 0, defence: '', defenceSeconds: 0, objection: pool[Math.floor(Math.random() * pool.length)] };
  let saved = null, summaryResult = null, defenceResult = null;
  const steps = h('ol', { class: 'steps' }, ['Leer', 'Resumir y defender', 'Corregir'].map((t) => h('li', null, t)));
  const stage = h('div');
  const mark = (n) => [...steps.children].forEach((li, i) => (i === n ? li.setAttribute('aria-current', 'step') : li.removeAttribute('aria-current')));

  function read() {
    mark(0);
    const saveBtn = h('button', {
      class: 'btn', onmousedown: (e) => e.preventDefault(), // no perder la selección
      onclick: () => {
        const picked = readSelection();
        if (!picked) toast('Selecciona primero una palabra o frase del texto. También puedes escribirla.');
        cardDialog({ ...(picked || {}), category: reading.topic === 'futbol' ? 'futbol' : 'exigente' });
      },
    }, '+ Guardar expresión al SRS');
    stage.replaceChildren(
      h('div', { class: 'toolbar' }, optionalTimer(Math.max(2, Math.ceil(length(reading) / 130)), 'Lectura'), saveBtn),
      h('article', { class: 'article en', lang: 'en' }, h('h2', null, reading.title), reading.text.map((p) => h('p', null, p))),
      reading.note ? h('p', { class: 'hint' }, reading.note) : '',
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => summarise() }, 'Pasar al reto')));
    scrollTo(0, 0);
  }
  function summarise() {
    mark(1);
    stage.replaceChildren(h('h2', null, 'Resume el texto en 2 minutos'),
      h('p', { class: 'muted' }, 'Qué pasa, quién defiende qué y por qué importa. Sin mirar el texto. A los 2 minutos se corta.'),
      voicePanel({ seconds: 120, startLabel: 'Empezar resumen', onDone: (r) => { summaryResult = r; s.summary = r.text; s.summarySeconds = r.seconds; defend(); } }),
      h('button', { class: 'link', onclick: read }, 'Volver a leer'));
    scrollTo(0, 0);
  }
  function defend() {
    const question = h('p', { class: 'question en', lang: 'en', hidden: true }, s.objection);
    stage.replaceChildren(h('h2', null, 'Ahora te llevan la contraria'),
      h('p', { class: 'muted' }, 'La objeción aparece al empezar. Contesta entre 60 y 90 segundos.'), question,
      voicePanel({ prep: 15, seconds: 90, minSeconds: 60, startLabel: 'Ver la objeción y empezar', onStart: () => { question.hidden = false; }, onDone: (r) => { defenceResult = r; s.defence = r.text; s.defenceSeconds = r.seconds; review(); } }));
    scrollTo(0, 0);
  }
  function review() {
    mark(2);
    const store = () => update((st) => {
      if (!saved) { saved = uid(); st.sessions.push({ id: saved, kind: 'reading', date: today(), readingId: reading.id, title: reading.title, topic: reading.topic, notes: '', ...s }); }
      else { const x = st.sessions.find((y) => y.id === saved); if (x) Object.assign(x, s); }
    });
    store();
    stage.replaceChildren(h('h2', null, 'Tu transcripción'),
      h('p', { class: 'muted' }, 'Corrige solo lo que Chrome haya entendido mal; deja tus errores tal cual. Ya está guardado en el historial.'),
      transcriptBox('Resumen', summaryResult, (t) => { s.summary = t; store(); }),
      h('p', { class: 'question en', lang: 'en' }, s.objection),
      transcriptBox('Defensa', defenceResult, (t) => { s.defence = t; store(); }),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => copyText(readingPrompt(reading, s)) }, 'Copiar prompt para Claude'),
        h('a', { class: 'btn', href: href('reading') }, 'Otra lectura')),
      blockBar('reading', params.block));
    scrollTo(0, 0);
  }
  read();
  return h('div', null, pageHead('Lectura y defensa oral', TOPIC_LABEL[reading.topic], h('a', { class: 'btn', href: href('reading', { block: params.block }) }, '← Todas')), steps, stage);
}

export default function readingView(params) {
  const reading = params.id && allReadings().find((r) => r.id === params.id);
  return reading ? sessionView(reading, params) : listView(params);
}
