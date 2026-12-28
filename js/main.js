// Arranque, navegación por #/ruta y marco general.
import { h, runLeave, refresh, toast } from './ui.js';
import { load, getState, update, onStoreProblem, reloadFromOtherTab } from './store.js';
import { bank, loadContent, problems } from './content.js';
import { today, mondayOf } from './dates.js';
import { generateWeek, creditListening, assignLessons } from './planner.js';
import { cardDialog, exportBackup, importBackup } from './widgets.js';
import { startUpdates } from './updates.js';
import planView from './views/plan.js';
import theoryView from './views/theory.js';
import vocabView from './views/vocab.js';
import readingView from './views/reading.js';
import speakingView from './views/speaking.js';
import writingView from './views/writing.js';
import listeningView from './views/listening.js';
import checkpointView from './views/checkpoint.js';
import settingsView from './views/settings.js';

const ROUTES = {
  plan: ['Plan', planView], teoria: ['Teoría', theoryView], vocab: ['Vocabulario', vocabView], reading: ['Lectura', readingView],
  speaking: ['Speaking', speakingView], writing: ['Writing', writingView], listening: ['Listening', listeningView],
  checkpoint: ['Checkpoint', checkpointView], ajustes: ['Ajustes', settingsView],
};
const THEMES = { auto: 'Tema: sistema', light: 'Tema: claro', dark: 'Tema: oscuro' };

function readTheme() {
  try { return localStorage.getItem('english-lab-tema') || 'auto'; } catch { return 'auto'; }
}
function nextTheme(btn) {
  const keys = Object.keys(THEMES);
  const t = keys[(keys.indexOf(readTheme()) + 1) % keys.length];
  try { localStorage.setItem('english-lab-tema', t); } catch { /* solo afecta a esta visita */ }
  if (t === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  btn.textContent = THEMES[t];
}

/** Crea el plan de la semana actual si aún no existe y da a cada bloque su lección de teoría. */
function ensurePlan() {
  const s = getState();
  const week = mondayOf(today());
  if (!s.configured) return;
  const ids = new Set(bank.theory.map((t) => t.id));
  const ready = s.plans[week]?.blocks.every((b) => b.status !== 'pending' || ids.has(b.lesson));
  if (ready || (s.plans[week] && !ids.size)) return;
  update((st) => {
    st.plans[week] ??= creditListening(generateWeek(st.settings, week, today()), st.listening);
    st.plans[week] = assignLessons(st.plans[week], bank.theory, st.theory);
  });
}

function parseRoute() {
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?');
  return { name: ROUTES[path] ? path : 'plan', params: Object.fromEntries(new URLSearchParams(query || '')) };
}

let main, nav, shownHash = null;
function render() {
  runLeave();
  ensurePlan();
  let { name, params } = parseRoute();
  if (!getState().configured) name = 'ajustes';
  for (const a of nav.children) {
    if (a.dataset.route === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  document.title = `${ROUTES[name][0]} · English Lab`;
  main.replaceChildren(ROUTES[name][1](params));
  if (shownHash !== location.hash) { window.scrollTo(0, 0); shownHash = location.hash; }
}

async function boot() {
  onStoreProblem((msg) => toast(msg, { error: true }));
  load();
  startUpdates();
  const app = document.getElementById('app');
  try { await loadContent(); } catch (e) {
    app.replaceChildren(h('div', { class: 'boot' }, h('h1', null, 'No he podido cargar el contenido'), h('p', { class: 'pre' }, e.message), h('p', null, 'Tu progreso está a salvo. Corrige el archivo indicado y recarga la página.')));
    return;
  }
  main = h('main', { id: 'main' });
  nav = h('nav', { 'aria-label': 'Secciones' }, Object.entries(ROUTES).map(([k, [label]]) => h('a', { href: `#/${k}`, 'data-route': k }, label)));
  const theme = h('button', { class: 'side-btn', onclick: () => nextTheme(theme) }, THEMES[readTheme()]);
  app.replaceChildren(
    h('aside', { class: 'side' },
      h('div', { class: 'brand' }, 'English Lab'), nav,
      h('div', { class: 'side-tools' },
        h('button', { class: 'side-btn', onclick: () => cardDialog() }, '+ Nueva tarjeta'),
        h('button', { class: 'side-btn', onclick: exportBackup }, 'Exportar backup JSON'),
        h('button', { class: 'side-btn', onclick: () => importBackup(refresh) }, 'Importar backup JSON'), theme)),
    main);
  problems.forEach((p) => toast(p, { error: true }));
  addEventListener('hashchange', render);
  addEventListener('app:refresh', render);
  addEventListener('storage', reloadFromOtherTab);
  // Al volver otro día a la pestaña abierta, el plan se pone al día.
  let day = today();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && day !== today()) { day = today(); if (parseRoute().name === 'plan') render(); else ensurePlan(); }
  });
  navigator.storage?.persist?.();
  render();
}
boot();
