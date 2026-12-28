import { h, refresh, chips, pageHead, field, hours, plural } from '../ui.js';
import { getState, update } from '../store.js';
import { today, monthOf, monthsBetween, monthLabel, diffDays, formatDate } from '../dates.js';
import { bank, TOPIC_LABEL, allCards } from '../content.js';
import { isMature } from '../srs.js';
import { pace } from '../prompts.js';

const LEVELS = ['Aún no', 'A veces', 'Sí, con soltura'];
let shown = null;

/** Datos reales de la app para que la autoevaluación no sea solo una sensación. */
function evidence(month) {
  const s = getState();
  const inMonth = (list) => list.filter((x) => monthOf(x.date) === month);
  const logs = inMonth(s.listening);
  const total = logs.reduce((a, l) => a + l.minutes, 0);
  const free = logs.filter((l) => l.help === 'sin').reduce((a, l) => a + l.minutes, 0);
  const sessions = inMonth(s.sessions);
  const reads = sessions.filter((x) => x.kind === 'reading');
  const speaks = sessions.filter((x) => x.kind === 'speaking');
  const paces = reads.map((x) => pace(x.defence, x.defenceSeconds)).filter(Boolean);
  const real = speaks.filter((x) => x.topic !== 'futbol').length;
  const texts = inMonth(s.writings).filter((w) => w.status === 'entregado');
  const formal = texts.filter((w) => w.format !== 'opinion').length;
  const used = new Set([...speaks, ...texts].flatMap((x) => x.used || []));
  return {
    listening: total ? `${hours(free)} sin subtítulos de ${hours(total)}` : 'Sin registros este mes',
    defensa: reads.length ? `${plural(reads.length, 'defensa', 'defensas')}${paces.length ? ` · ${Math.round(paces.reduce((a, b) => a + b, 0) / paces.length)} palabras/min de media` : ''}` : 'Sin defensas este mes',
    imprevisto: real ? `${plural(real, 'reto', 'retos')} de ${TOPIC_LABEL.cotidiano.toLowerCase()} o ${TOPIC_LABEL.exigente.toLowerCase()}` : 'Sin retos este mes',
    redaccion: formal ? `${plural(formal, 'correo o informe entregado', 'correos o informes entregados')}` : 'Sin entregas formales este mes',
    vocabulario: `${plural(used.size, 'expresión usada', 'expresiones usadas')} este mes · ${allCards().filter((c) => isMature(s.srs[c.id])).length} asentadas en total`,
  };
}

function reading(scores, criteria) {
  const values = criteria.map((c) => scores[c.id]).filter((v) => v !== undefined);
  if (values.length < criteria.length) return 'Valora los cinco criterios para ver una lectura orientativa.';
  const yes = values.filter((v) => v === 2).length;
  if (yes >= 4 && !values.includes(0)) return 'Lectura orientativa: tus datos apoyan cursarlo en inglés.';
  if (values.filter((v) => v === 0).length >= 2) return 'Lectura orientativa: hoy por hoy, el español es la opción más segura. Refuerza los criterios marcados como «Aún no».';
  return 'Lectura orientativa: estás en zona intermedia. Mira qué criterios no llegan a «Sí» y dales más peso el próximo mes.';
}

export default function checkpointView() {
  const { target, criteria } = bank.config.checkpoint;
  const s = getState();
  const start = [s.startedAt || today(), today()].sort()[0];
  const now = monthOf(today());
  const months = monthsBetween(start, today() > target ? today() : target);
  if (!months.includes(shown) || shown > now) shown = now;
  const entry = s.checkpoints[shown] || { scores: {}, note: '' };
  const proof = evidence(shown);
  const left = diffDays(today(), target);
  const set = (fn) => update((st) => { st.checkpoints[shown] ??= { scores: {}, note: '' }; fn(st.checkpoints[shown]); });

  return h('div', null,
    pageHead('Checkpoint', left > 0 ? `Quedan ${plural(left, 'día', 'días')} hasta el ${formatDate(target, { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Ha llegado la fecha de decidir'),
    h('p', null, 'Una vez al mes, valora los cinco criterios con honestidad. El objetivo es decidir con datos si cursas el máster en inglés o en español.'),
    chips(months.filter((m) => m <= now).map((m) => [m, monthLabel(m)]), shown, (m) => { shown = m; refresh(); }, 'Mes'),
    h('div', { class: 'criteria' }, criteria.map((c) => h('section', { class: 'panel', role: 'radiogroup', 'aria-label': c.title }, h('h3', null, c.title),
      h('p', { class: 'muted' }, c.help), h('p', { class: 'hint' }, `Tus datos: ${proof[c.id] || 'sin datos automáticos'}`),
      h('div', { class: 'row' }, LEVELS.map((l, i) => h('label', { class: 'radio' }, h('input', {
        type: 'radio', name: c.id, checked: entry.scores[c.id] === i, onchange: () => { set((e) => { e.scores[c.id] = i; }); refresh(); },
      }), l)))))),
    field('Notas del mes', h('textarea', { rows: 3, value: entry.note || '', onchange: (e) => set((x) => { x.note = e.target.value; }) })),
    h('p', { class: 'notice' }, reading(entry.scores, criteria), h('span', { class: 'hint block-hint' }, 'Regla propia de esta app, no un examen: apoya el inglés con 4 de 5 en «Sí» y ninguno en «Aún no». Comprueba aparte qué certificado exige cada máster.')),
    h('h2', null, 'Evolución'),
    h('div', { class: 'table-wrap' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Criterio'), months.map((m) => h('th', null, monthLabel(m).slice(0, 3))))),
      h('tbody', null, criteria.map((c) => h('tr', null, h('td', null, c.title), months.map((m) => {
        const v = s.checkpoints[m]?.scores[c.id];
        return h('td', { class: v === 2 ? 'ok' : '' }, v === undefined ? '·' : ['No', 'A veces', 'Sí'][v]);
      })))))));
}
