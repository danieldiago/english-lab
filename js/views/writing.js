import { h, go, refresh, toast, chips, pageHead, copyText, href, field, onLeave } from '../ui.js';
import { getState, update, uid } from '../store.js';
import { today } from '../dates.js';
import { bank, FORMAT_LABEL, TOPIC_LABEL } from '../content.js';
import { blockBar, expressionWidget, historyItem, optionalTimer, lessonBar, currentFocus } from '../widgets.js';
import { writingPrompt, wordCount } from '../prompts.js';

const taskOf = (w) => bank.writing.find((t) => t.id === w.taskId);

function listView(params) {
  const { cat = '', format = '' } = params;
  const focus = currentFocus('writing', params);
  const list = getState().writings;
  const items = bank.writing.filter((t) => (!cat || t.topic === cat) && (!format || t.format === format));
  const times = (t) => list.filter((w) => w.taskId === t.id && w.status === 'entregado').length;
  return h('div', null,
    pageHead('Writing Lab', 'Tres formatos: registro, informe y opinión'),
    lessonBar('writing', params.block),
    chips([['', 'Todas'], ['futbol', TOPIC_LABEL.futbol], ['cotidiano', TOPIC_LABEL.cotidiano], ['exigente', TOPIC_LABEL.exigente]], cat, (v) => go('writing', { ...params, cat: v }), 'Temática'),
    chips([['', 'Todos los formatos'], ...Object.entries(FORMAT_LABEL)], format, (v) => go('writing', { ...params, format: v }), 'Formato'),
    items.length ? h('ul', { class: 'cards' }, items.sort((a, b) => times(a) - times(b) || (b.format === focus) - (a.format === focus)).map((t) => h('li', { class: 'panel' },
      h('h3', { class: 'en', lang: 'en' }, t.title),
      h('p', { class: 'hint' }, `${FORMAT_LABEL[t.format]} · ${TOPIC_LABEL[t.topic]} · ${t.min}–${t.max} palabras${times(t) ? ' · ya entregada' : ''}`),
      t.format === focus && !times(t) && h('p', { class: 'ok hint' }, 'Practica la teoría de este bloque'),
      h('p', { class: 'en', lang: 'en' }, t.brief),
      h('a', { class: 'btn primary small', href: href('writing', { task: t.id, block: params.block }) }, 'Escribir')))) : h('p', { class: 'muted' }, 'No hay tareas con esos filtros.'),
    h('h2', null, 'Borradores y entregas'),
    list.length ? [...list].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).map((w) => historyItem(w, {
      store: 'writings', onDelete: refresh, summary: `${w.title} · ${TOPIC_LABEL[w.topic]} · ${wordCount(w.text)} palabras · ${w.status}`,
      prompt: taskOf(w) && (() => writingPrompt(taskOf(w), w)), body: h('p', { class: 'en pre', lang: 'en' }, w.text),
      extra: taskOf(w) && h('a', { class: 'btn small', href: href('writing', { id: w.id }) }, w.status === 'borrador' ? 'Continuar' : 'Abrir'),
    })) : h('p', { class: 'muted' }, 'Lo que escribas se guarda solo y aparece aquí.'));
}

function editorView(task, existing, params) {
  const w = existing ? { ...existing } : {
    id: uid(), taskId: task.id, title: task.title, format: task.format, topic: task.topic, date: today(), text: '',
    min: task.min, max: task.max, status: 'borrador', suggested: [], used: [], notes: '', updatedAt: '',
  };
  const counter = h('span', { 'aria-live': 'off' });
  const savedNote = h('span', { class: 'hint' }, existing ? `Estado: ${w.status}` : 'Se guarda solo mientras escribes');
  let timer = null, stored = !!existing;

  const store = () => {
    clearTimeout(timer); timer = null;
    if (!stored && !w.text.trim()) return;
    Object.assign(w, { suggested: expr.suggested(), used: expr.used(), updatedAt: new Date().toISOString() });
    const ok = update((s) => {
      const i = s.writings.findIndex((x) => x.id === w.id);
      if (i >= 0) s.writings[i] = { ...w, notes: s.writings[i].notes }; else s.writings.push({ ...w });
    });
    stored = true;
    savedNote.textContent = ok ? `Guardado a las ${new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} · ${w.status}` : 'No se ha podido guardar';
  };
  const flush = () => { if (timer) store(); };
  const later = () => { clearTimeout(timer); timer = setTimeout(store, 600); };
  const expr = expressionWidget(task.topic, w.suggested, later);
  if (w.used.length) expr.setUsed(w.used);

  const count = () => {
    const n = wordCount(w.text);
    counter.textContent = `${n} palabras · ${n < w.min ? `faltan ${w.min - n}` : n > w.max ? `sobran ${n - w.max}` : 'dentro del rango'}`;
    counter.className = n >= w.min && n <= w.max ? 'ok' : 'muted';
  };
  const limit = (key, label) => h('input', {
    type: 'number', min: 20, max: 2000, step: 10, value: w[key], 'aria-label': label,
    onchange: (e) => {
      const v = Math.min(2000, Math.max(20, Math.round(Number(e.target.value)) || task[key]));
      w[key] = v; e.target.value = v;
      if (w.min > w.max) { const other = key === 'min' ? 'max' : 'min'; w[other] = v; (key === 'min' ? maxIn : minIn).value = v; }
      count(); later();
    },
  });
  const minIn = limit('min', 'Mínimo de palabras'), maxIn = limit('max', 'Máximo de palabras');
  const area = h('textarea', {
    class: 'en editor', lang: 'en', spellcheck: 'false', value: w.text, 'aria-label': 'Tu texto', placeholder: 'Write here…',
    oninput: (e) => { w.text = e.target.value; count(); later(); }, onblur: () => { expr.detect(w.text); flush(); },
  });
  const after = h('div');
  const deliver = () => {
    if (!w.text.trim()) { toast('Escribe algo antes de entregar.'); return; }
    w.status = 'entregado'; w.date = today();
    expr.detect(w.text); store();
    after.replaceChildren(h('p', { class: 'notice' }, 'Entregado y guardado en el historial. Copia el prompt y pégalo en Claude para la corrección.'), blockBar('writing', params.block));
  };
  count();
  onLeave(flush);
  addEventListener('pagehide', flush);
  onLeave(() => removeEventListener('pagehide', flush));

  return h('div', null,
    pageHead(FORMAT_LABEL[task.format], TOPIC_LABEL[task.topic], h('a', { class: 'btn', href: href('writing', { block: params.block }) }, '← Todas')),
    h('div', { class: 'split' },
      h('div', null,
        h('section', { class: 'panel' }, h('h2', { class: 'en', lang: 'en' }, task.title), h('p', { class: 'en', lang: 'en' }, task.brief), task.source && h('blockquote', { class: 'en', lang: 'en' }, task.source)),
        h('div', { class: 'toolbar' }, optionalTimer(task.minutes || 30), h('div', { class: 'row range' }, h('span', { class: 'muted' }, 'Objetivo'), minIn, '–', maxIn)),
        area, h('div', { class: 'row between' }, counter, savedNote),
        h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: deliver }, 'Entregar'),
          h('button', { class: 'btn', onclick: () => { expr.detect(w.text); store(); copyText(writingPrompt(task, { ...w, suggested: expr.suggested() })); } }, 'Copiar prompt para Claude')), after),
      h('aside', null, task.checklist?.length > 0 && h('section', { class: 'panel' }, h('h3', null, 'Antes de entregar'), h('ul', { class: 'checklist en', lang: 'en' }, task.checklist.map((t) => h('li', null, h('label', null, h('input', { type: 'checkbox' }), h('span', null, t)))))),
        expr.el)));
}

export default function writingView(params) {
  const existing = params.id && getState().writings.find((w) => w.id === params.id);
  const task = existing ? taskOf(existing) : bank.writing.find((t) => t.id === params.task);
  return task ? editorView(task, existing || null, params) : listView(params);
}
