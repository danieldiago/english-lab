import { h, go, refresh, toast, pageHead, field, select, hours, confirmDialog, copyText } from '../ui.js';
import { getState, update, hasSafetyCopy, restoreSafetyCopy } from '../store.js';
import { today, mondayOf, addDays, DAY_NAMES, formatDate } from '../dates.js';
import { generateWeek, creditListening, BRANCHES, BRANCH_LABEL } from '../planner.js';
import { bank, usage } from '../content.js';
import { exportBackup, importBackup } from '../widgets.js';
import { speechSupported } from '../speech.js';
import { APP_VERSION } from '../version.js';
import { updatesAvailable, checkNow } from '../updates.js';

/** Mensaje para pegar en el proyecto de Claude: dice qué está agotándose y qué no hay que repetir. */
function moreContentPrompt() {
  const rows = Object.entries(usage()).map(([k, [n, total]]) => `- ${k}: ${n} de ${total}`);
  return `Añade contenido nuevo a English Lab (repositorio danieldiago/english-lab) y publícalo como actualización.\n\nLo que llevo hecho:\n${rows.join('\n')}\n\nAmplía sobre todo lo que más he gastado. No repitas nada de lo que ya hay en content/, mantén el formato de los archivos y añade teoría para los temas nuevos.`;
}

export default function settingsView() {
  const st = getState();
  const first = !st.configured;
  const cfg = { ...bank.config.defaults, ...st.settings };
  cfg.days = [...cfg.days];
  const preview = h('div', { class: 'preview' });
  const pctOut = h('output');

  function draw() {
    pctOut.textContent = `${cfg.footballPct} % Fútbol / Sport Business · ${100 - cfg.footballPct} % Cotidiano + Exigente`;
    if (!cfg.days.length) return preview.replaceChildren(h('p', { class: 'notice warn' }, 'Elige al menos un día.'));
    const week = addDays(mondayOf(today()), 7);
    const p = generateWeek(cfg, week, week);
    const per = BRANCHES.map((b) => `${BRANCH_LABEL[b]} ${hours(p.blocks.filter((x) => x.branch === b).reduce((a, x) => a + x.minutes, 0))}`);
    const daily = (cfg.hours * 60) / cfg.days.length;
    preview.replaceChildren(h('p', null, `Una semana completa: ${p.blocks.length} bloques, unos ${hours(daily)} por día de estudio.`), h('p', { class: 'hint' }, per.join(' · ')),
      daily <= 120 ? '' : h('p', { class: 'notice warn' }, 'Son más de 2 horas al día. Añade días o baja las horas: es más fácil mantener la constancia.'));
  }
  function save(e) {
    e.preventDefault();
    if (!cfg.days.length) return toast('Elige al menos un día de estudio.', { error: true });
    const week = mondayOf(today());
    const old = st.settings;
    const planChanged = first || old.hours !== cfg.hours || old.footballPct !== cfg.footballPct || String(old.days) !== String(cfg.days);
    update((s) => {
      s.settings = { ...cfg };
      s.configured = true;
      s.startedAt ??= today();
      if (planChanged) s.plans[week] = creditListening(generateWeek(cfg, week, today(), s.plans[week] || null), s.listening);
    });
    toast(first ? 'Plan creado.' : planChanged ? 'Guardado. He replanificado lo que queda de semana.' : 'Guardado.');
    if (first && location.hash !== '#/plan') go('plan'); else refresh();
  }
  draw();
  const daysBox = h('div', { class: 'row', role: 'group', 'aria-label': 'Días de estudio' }, DAY_NAMES.map((n, i) => h('label', { class: 'radio' }, h('input', {
    type: 'checkbox', checked: cfg.days.includes(i),
    onchange: (e) => { cfg.days = (e.target.checked ? [...cfg.days, i] : cfg.days.filter((d) => d !== i)).sort(); draw(); },
  }), n)));
  const number = (key, min, max, step) => h('input', {
    type: 'number', min, max, step, value: cfg[key], required: true,
    oninput: (e) => { const v = Number(e.target.value); if (e.target.checkValidity() && v) { cfg[key] = v; draw(); } },
  });

  return h('div', { class: 'narrow' },
    pageHead(first ? 'Configura tu semana' : 'Ajustes', first ? 'Con esto la app genera tu plan. Puedes cambiarlo cuando quieras.' : null),
    h('form', { class: 'panel', onsubmit: save },
      field('Horas por semana', number('hours', 1.5, 20, 0.5), 'De 1,5 a 20. El mínimo asegura que caben las cinco ramas.'),
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'Días en los que puedo estudiar'), daysBox),
      field('Proporción de temáticas', h('input', { type: 'range', min: 0, max: 100, step: 5, value: cfg.footballPct, oninput: (e) => { cfg.footballPct = Number(e.target.value); draw(); } })), pctOut,
      preview,
      h('div', { class: 'grid3' },
        field('Tarjetas nuevas al día', number('newPerDay', 1, 50, 1)),
        field('Voz y transcripción', select([['en-GB', 'Inglés británico'], ['en-US', 'Inglés estadounidense']], cfg.voice, (v) => { cfg.voice = v; })),
        field('Respuesta de speaking', select([['90', '90 segundos'], ['120', '120 segundos']], String(cfg.speakSeconds), (v) => { cfg.speakSeconds = Number(v); }))),
      h('button', { class: 'btn primary' }, first ? 'Crear mi plan' : 'Guardar')),
    !speechSupported() && h('p', { class: 'notice warn' }, 'Este navegador no permite transcribir voz. Para los módulos orales, abre la app en Chrome.'),
    !first && h('section', { class: 'panel' }, h('h2', null, 'Contenido'),
      h('p', { class: 'muted' }, 'Lo que ya has trabajado de cada banco. Cuando algo se acabe, pide más: te llegará como actualización.'),
      h('dl', { class: 'stats' }, Object.entries(usage()).map(([k, [n, total]]) => h('div', null, h('dt', null, k), h('dd', null, `${n} de ${total}`)))),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => copyText(moreContentPrompt()) }, 'Copiar petición de contenido nuevo'))),
    h('section', { class: 'panel' }, h('h2', null, 'Tus datos'),
      h('p', null, 'Todo se guarda solo en este dispositivo y navegador: el móvil y el ordenador no comparten el progreso. Si borras los datos de Chrome, se pierde: exporta un backup cada semana.'),
      h('p', { class: 'hint' }, st.lastBackup ? `Último backup: ${formatDate(st.lastBackup, { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Aún no has exportado ningún backup.'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { exportBackup(); if (!first) refresh(); } }, 'Exportar backup JSON'),
        h('button', { class: 'btn', onclick: () => importBackup(refresh) }, 'Importar backup JSON'),
        hasSafetyCopy() && h('button', {
          class: 'btn', onclick: async () => {
            if (!await confirmDialog('Recuperar copia', 'Volverás a lo que tenías justo antes de la última importación.', 'Recuperar')) return;
            try { restoreSafetyCopy(); toast('Copia recuperada.'); refresh(); } catch (e) { toast(e.message, { error: true }); }
          },
        }, 'Deshacer la última importación')),
      h('p', { class: 'hint' }, 'Al dictar, Chrome envía el audio al servicio de voz de Google para transcribirlo. La app no lo guarda.')),
    h('div', { class: 'row hint' }, `Versión ${APP_VERSION}`, updatesAvailable() && h('button', { class: 'link', onclick: checkNow }, 'Buscar actualización')));
}
