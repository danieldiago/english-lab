import { h, href, refresh, toast, pageHead, plural, hours } from '../ui.js';
import { getState, update } from '../store.js';
import { today, mondayOf, addDays, formatWeek, formatDate, diffDays, DAY_NAMES } from '../dates.js';
import { BRANCHES, BRANCH_LABEL, generateWeek, overdueBlocks, readjust, closeWeek, creditListening, balance, streak } from '../planner.js';
import { TOPIC_LABEL, lessonById, lessonMinutes } from '../content.js';
import { exportBackup, importBackup } from '../widgets.js';

const ORDER = ['vocab', 'listening', 'reading', 'speaking', 'writing'];
let shown = null; // semana que se está mirando

function setPlan(plan) { update((s) => { s.plans[plan.week] = plan; }); }

function doReadjust(plan) {
  const r = readjust(plan, today());
  setPlan(creditListening(r.plan, getState().listening));
  const parts = [plural(r.moved, 'bloque movido', 'bloques movidos')];
  if (r.shortened) parts.push(plural(r.shortened, 'acortado', 'acortados'));
  if (r.trimmed) parts.push(plural(r.trimmed, 'recortado', 'recortados'));
  toast(`Semana reajustada: ${parts.join(', ')}.`, { action: 'Deshacer', onAction: () => { setPlan(plan); refresh(); } });
  refresh();
}

function toggle(week, id, done) {
  update((s) => {
    const b = s.plans[week].blocks.find((x) => x.id === id);
    Object.assign(b, done ? { status: 'done', doneAt: today(), doneBy: 'manual' } : { status: 'pending', doneAt: null, doneBy: null });
    s.plans[week] = creditListening(s.plans[week], s.listening);
  });
  refresh();
}

function blockCard(b, plan, live) {
  const state = b.status === 'done' ? 'Hecho' : b.status === 'trimmed' ? 'Recortado' : 'Pendiente';
  const partial = b.status === 'pending' && b.credit ? ` · llevas ${b.credit}` : '';
  return h('article', { class: `block ${b.status}` },
    h('strong', null, BRANCH_LABEL[b.branch]),
    h('span', { class: 'muted' }, `${TOPIC_LABEL[b.topic]} · ${b.minutes} min${partial}`),
    live && b.status === 'pending' && lessonById(b.lesson) && h('a', { class: 'block-lesson', href: href('teoria', { id: b.lesson, block: b.id }) }, `${getState().theory[b.lesson] ? '✓ ' : ''}Teoría: ${lessonById(b.lesson).title}`),
    live && b.status !== 'trimmed' && b.doneBy !== 'log'
      ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: b.status === 'done', onchange: (e) => toggle(plan.week, b.id, e.target.checked) }), state)
      : h('span', { class: 'hint' }, b.doneBy === 'log' ? 'Hecho (registro de listening)' : state),
    live && b.status === 'pending' && h('a', {
      class: 'btn primary small', href: href(b.branch, { cat: b.topic, block: b.id, min: b.minutes }),
      'aria-label': `Empezar ${BRANCH_LABEL[b.branch]}, ${TOPIC_LABEL[b.topic]}`,
    }, 'Empezar'));
}

/** Teoría de los bloques pendientes de hoy o, si hoy no hay, del siguiente día con tareas. */
function theoryPanel(plan) {
  const open = plan.blocks.filter((b) => b.status === 'pending' && lessonById(b.lesson) && addDays(plan.week, b.day) >= today());
  if (!open.length) return '';
  const day = Math.min(...open.map((b) => b.day));
  const isToday = addDays(plan.week, day) === today();
  return h('section', { class: 'panel' }, h('h2', null, isToday ? 'Teoría de hoy' : `Teoría del ${DAY_NAMES[day]}`),
    h('p', { class: 'muted' }, 'Los conceptos que vas a practicar en cada bloque. Léelos antes de empezar.'),
    h('ul', { class: 'lesson-list' }, open.filter((b) => b.day === day).sort((a, b) => ORDER.indexOf(a.branch) - ORDER.indexOf(b.branch)).map((b) => {
      const l = lessonById(b.lesson);
      return h('li', null, h('a', { href: href('teoria', { id: l.id, block: b.id }) }, l.title),
        h('span', { class: 'hint' }, `${BRANCH_LABEL[b.branch]} · ${getState().theory[l.id] ? 'leída' : `${lessonMinutes(l)} min`}`));
    })));
}

function balancePanel(plan) {
  const rows = balance(plan, getState().listening);
  const lagging = rows.filter((r) => r.goal > 0).sort((a, b) => a.done / a.goal - b.done / b.goal)[0];
  const best = Math.max(...rows.map((r) => (r.goal ? r.done / r.goal : 0)));
  const msg = best === 0 ? 'Aún no hay nada hecho esta semana.'
    : lagging && lagging.done / lagging.goal < best - 0.34 ? `${BRANCH_LABEL[lagging.branch]} se está quedando atrás: ${hours(lagging.done)} de ${hours(lagging.goal)}.`
      : 'Las cinco ramas van equilibradas.';
  // Últimas 4 semanas, incluida esta
  const totals = Object.fromEntries(BRANCHES.map((b) => [b, 0]));
  for (let i = 0; i < 4; i++) {
    const p = getState().plans[addDays(plan.week, -7 * i)];
    if (p) balance(p, getState().listening).forEach((r) => { totals[r.branch] += r.done; });
  }
  const sum = Object.values(totals).reduce((a, b) => a + b, 0);
  return h('section', { class: 'panel' }, h('h2', null, 'Balance entre ramas'), h('p', { class: 'muted' }, msg),
    h('div', { class: 'balance' }, h('div', { class: 'bal-row bal-head hint' }, h('span', null, 'Rama'), h('span', null, 'Hecho esta semana'), h('span', null, ''), h('span', null, 'Últimas 4')),
      rows.map((r) => h('div', { class: 'bal-row' },
        h('span', null, BRANCH_LABEL[r.branch]),
        h('div', { class: 'bar', role: 'img', 'aria-label': `${r.done} de ${r.goal} minutos` }, h('div', { style: `width:${r.goal ? Math.min(100, (r.done / r.goal) * 100) : r.done ? 100 : 0}%` })),
        h('span', { class: 'num' }, `${r.done}/${r.goal} min`),
        h('span', { class: 'num muted' }, sum ? `${Math.round((totals[r.branch] / sum) * 100)} %` : '–')))));
}

export default function planView() {
  const s = getState();
  const now = mondayOf(today());
  const next = addDays(now, 7);
  if (!shown || shown > next || (shown !== next && !s.plans[shown])) shown = now;
  const preview = shown === next && !s.plans[next];
  const plan = preview ? generateWeek(s.settings, next, today()) : s.plans[shown];
  const live = shown === now;
  const move = (n) => { shown = addDays(shown, n); refresh(); };

  const active = plan.blocks.filter((b) => b.status !== 'trimmed');
  const done = balance(plan, s.listening).reduce((a, r) => a + r.done, 0);
  const goal = active.reduce((a, b) => a + b.minutes, 0);
  const overdue = live ? overdueBlocks(plan, today()) : [];
  const last = s.plans[addDays(now, -7)];
  const lastPending = last ? last.blocks.filter((b) => b.status === 'pending').length : 0;
  const backupAge = s.lastBackup ? diffDays(s.lastBackup, today()) : null;
  const hasData = Object.keys(s.srs).length + s.sessions.length + s.writings.length + s.listening.length > 0;
  const days = streak(s.plans, s.listening, today());

  return h('div', null,
    pageHead(live ? 'Esta semana' : preview ? 'Semana que viene' : 'Semana pasada', formatWeek(plan.week),
      h('button', { class: 'btn', onclick: () => move(-7), disabled: !s.plans[addDays(shown, -7)] }, '← Anterior'),
      h('button', { class: 'btn', onclick: () => move(7), disabled: shown === next }, 'Siguiente →'),
      h('button', { class: 'btn', disabled: !overdue.length, onclick: () => doReadjust(plan), title: overdue.length ? '' : 'No tienes bloques atrasados' }, 'Reajustar semana')),

    live && overdue.length > 0 && h('p', { class: 'notice warn' },
      `Tienes ${plural(overdue.length, 'bloque atrasado', 'bloques atrasados')} (${hours(overdue.reduce((a, b) => a + b.minutes, 0))}). Reajusta la semana para repartirlos y mantener la racha.`),
    live && lastPending > 0 && h('p', { class: 'notice warn' },
      `La semana pasada quedaron ${plural(lastPending, 'bloque', 'bloques')} sin hacer. `,
      h('button', { class: 'link', onclick: () => { setPlan(closeWeek(last)); refresh(); } }, 'Cerrar esa semana'), ' y empezar esta sin deuda.'),
    live && hasData && (backupAge === null || backupAge >= 7) && h('p', { class: 'notice' },
      backupAge === null ? 'Aún no has exportado ningún backup. ' : `Tu último backup es de hace ${backupAge} días. `,
      h('button', { class: 'link', onclick: () => { exportBackup(); refresh(); } }, 'Exportar ahora')),
    preview && h('p', { class: 'notice' }, 'Vista previa. Se activará el lunes con los ajustes que tengas entonces.'),

    h('dl', { class: 'stats' },
      h('div', null, h('dt', null, 'Hecho'), h('dd', null, `${hours(done)} de ${hours(goal)}`)),
      h('div', null, h('dt', null, 'Bloques'), h('dd', null, `${active.filter((b) => b.status === 'done').length} de ${active.length}`)),
      h('div', null, h('dt', null, 'Racha'), h('dd', null, plural(days, 'día', 'días')))),

    live && theoryPanel(plan),
    plan.blocks.length === 0
      ? h('section', { class: 'panel' }, h('h2', null, 'Esta semana ya no quedan días de estudio'),
        h('p', null, `Tu primer plan completo empieza el lunes ${formatDate(next, { day: 'numeric', month: 'long' })}. Mientras tanto puedes practicar libremente en cualquier sección.`),
        h('button', { class: 'btn primary', onclick: () => move(7) }, 'Ver la semana que viene'))
      : h('div', { class: 'week' }, DAY_NAMES.map((name, i) => {
        const iso = addDays(plan.week, i);
        const own = plan.blocks.filter((b) => b.day === i).sort((a, b) => ORDER.indexOf(a.branch) - ORDER.indexOf(b.branch));
        const total = own.filter((b) => b.status !== 'trimmed').reduce((a, b) => a + b.minutes, 0);
        return h('section', { class: `day${iso === today() ? ' is-today' : ''}${own.length ? '' : ' free'}` },
          h('h3', null, name, h('span', { class: 'hint' }, `${formatDate(iso)}${total ? ` · ${total} min` : ''}`)),
          own.length ? own.map((b) => blockCard(b, plan, live)) : h('span', { class: 'hint' }, 'Libre'));
      })),
    balancePanel(plan),
    h('div', { class: 'row mobile-only' }, h('button', { class: 'btn', onclick: exportBackup }, 'Exportar backup JSON'), h('button', { class: 'btn', onclick: () => importBackup(refresh) }, 'Importar backup JSON')));
}
