import { h, refresh, toast, pageHead, field, select, plural, hours, confirmDialog } from '../ui.js';
import { getState, update, uid } from '../store.js';
import { today, mondayOf, monthOf, formatDate } from '../dates.js';
import { creditListening } from '../planner.js';
import { bank } from '../content.js';
import { lessonBar } from '../widgets.js';

const HELP = { con: 'Subtítulos en inglés', sin: 'Sin subtítulos' };
const sum = (l) => l.reduce((a, b) => a + b.minutes, 0);

/** Guarda la lista y recalcula los bloques de las semanas afectadas. */
function setLogs(change) {
  update((s) => {
    const before = s.listening;
    s.listening = change(before);
    for (const l of [...before, ...s.listening]) {
      const w = mondayOf(l.date);
      if (s.plans[w]) s.plans[w] = creditListening(s.plans[w], s.listening);
    }
  });
}
const doneBlocks = () => {
  const p = getState().plans[mondayOf(today())];
  return p ? p.blocks.filter((b) => b.doneBy === 'log').length : 0;
};

/** Propuesta de escucha: un recurso real y una tarea concreta. */
function ideaPanel(topic, onUse) {
  const box = h('section', { class: 'panel' });
  const pool = [...bank.resources].sort((a, b) => (b.topic === topic) - (a.topic === topic));
  if (!pool.length || !bank.missions.length) return '';
  const own = pool.filter((r) => r.topic === topic).length || pool.length;
  const count = getState().listening.length;
  let r = count % own, m = count % bank.missions.length;
  const draw = () => {
    const res = pool[r], mis = bank.missions[m];
    box.replaceChildren(h('h2', null, 'Qué escuchar y para qué'),
      h('div', { class: 'grid2' },
        h('div', null, h('p', { class: 'hint' }, `Recurso · ${res.topic === 'futbol' ? 'Fútbol' : 'General'} · ${res.level} · ${res.minutes} min`),
          h('p', null, h('a', { href: res.url, target: '_blank', rel: 'noopener' }, res.title)), h('p', { class: 'muted' }, res.why),
          h('button', { class: 'link', onclick: () => { r = (r + 1) % pool.length; draw(); } }, 'Otro recurso')),
        h('div', null, h('p', { class: 'hint' }, `Tarea · ${mis.minutes} min`), h('h3', null, mis.title),
          h('ol', { class: 'steps-list' }, mis.steps.map((s) => h('li', null, s))),
          h('button', { class: 'link', onclick: () => { m = (m + 1) % bank.missions.length; draw(); } }, 'Otra tarea'))),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => onUse(`${res.title}: ${mis.title}`, res.topic) }, 'Pasarlo al registro')));
  };
  draw();
  return box;
}

export default function listeningView(params) {
  const logs = getState().listening;
  const month = logs.filter((l) => monthOf(l.date) === monthOf(today()));
  const free = sum(month.filter((l) => l.help === 'sin'));
  const date = h('input', { type: 'date', required: true, value: today(), max: today() });
  const resource = h('input', { required: true, list: 'recursos', placeholder: 'Podcast, vídeo, partido, charla…' });
  const minutes = h('input', { type: 'number', required: true, min: 1, max: 600, value: Number(params.min) || 20 });
  const topic = select([['futbol', 'Fútbol'], ['general', 'General']], params.cat === 'general' ? 'general' : 'futbol');
  const help = select(Object.entries(HELP), 'sin');
  const save = (e) => {
    e.preventDefault();
    const before = doneBlocks();
    setLogs((l) => [...l, { id: uid(), date: date.value, resource: resource.value.trim(), minutes: Math.round(Number(minutes.value)), topic: topic.value, help: help.value }]);
    const n = doneBlocks() - before;
    toast(n > 0 ? `Registrado. ${plural(n, 'bloque del plan descontado', 'bloques del plan descontados')}.` : 'Registrado.');
    refresh();
  };
  return h('div', null,
    pageHead('Listening', 'Registra el inglés real que escuchas. Los minutos descuentan bloques del plan de esa semana.'),
    lessonBar('listening', params.block),
    ideaPanel(params.cat === 'general' ? 'general' : 'futbol', (name, t) => { resource.value = name; topic.value = t; resource.focus(); }),
    h('form', { class: 'panel log-form', onsubmit: save },
      field('Fecha', date), field('Recurso', resource), field('Minutos', minutes), field('Temática', topic), field('Ayuda', help),
      h('button', { class: 'btn primary' }, 'Registrar'),
      h('datalist', { id: 'recursos' }, [...new Set(logs.map((l) => l.resource))].map((r) => h('option', { value: r })))),
    h('dl', { class: 'stats' },
      h('div', null, h('dt', null, 'Esta semana'), h('dd', null, hours(sum(logs.filter((l) => mondayOf(l.date) === mondayOf(today())))))),
      h('div', null, h('dt', null, 'Este mes'), h('dd', null, hours(sum(month)))),
      h('div', null, h('dt', null, 'Sin subtítulos este mes'), h('dd', null, month.length ? `${Math.round((free / sum(month)) * 100)} %` : '–'))),
    logs.length ? h('div', { class: 'table-wrap' }, h('table', null,
      h('thead', null, h('tr', null, ['Fecha', 'Recurso', 'Minutos', 'Temática', 'Ayuda', ''].map((t) => h('th', null, t)))),
      h('tbody', null, [...logs].sort((a, b) => (a.date < b.date ? 1 : -1)).map((l) => h('tr', null,
        h('td', null, formatDate(l.date)), h('td', null, l.resource), h('td', null, String(l.minutes)), h('td', null, l.topic === 'futbol' ? 'Fútbol' : 'General'), h('td', null, HELP[l.help]),
        h('td', null, h('button', {
          class: 'link', onclick: async () => {
            if (await confirmDialog('Borrar registro', `Se borrará «${l.resource}» y se recalculará el plan.`, 'Borrar')) { setLogs((x) => x.filter((y) => y.id !== l.id)); refresh(); }
          },
        }, 'Borrar')))))))
      : h('p', { class: 'muted' }, 'Todavía no hay registros.'));
}
