import { h, go, refresh, chips, pageHead, copyText, select, field } from '../ui.js';
import { getState, update, uid } from '../store.js';
import { today } from '../dates.js';
import { bank, TOPIC_LABEL } from '../content.js';
import { blockBar, voicePanel, transcriptBox, expressionWidget, historyItem, lessonBar, currentFocus } from '../widgets.js';
import { speakingPrompt } from '../prompts.js';

const BLOCKS = [['', 'Todos'], ['cotidiano', 'Cotidiano'], ['exigente', 'Exigente'], ['futbol', 'Fútbol / Carrera']];
const mine = () => getState().sessions.filter((s) => s.kind === 'speaking');

/** Reto al azar entre los menos practicados, sin repetir el que se acaba de ver. */
function randomChallenge(cat, avoid, focus) {
  const pool = bank.speaking.filter((c) => (!cat || c.category === cat) && c.id !== avoid);
  const times = (c) => mine().filter((s) => s.challengeId === c.id).length;
  const least = Math.min(...pool.map(times));
  const fresh = pool.filter((c) => times(c) === least);
  const onTheme = fresh.filter((c) => c.focus === focus);
  const best = onTheme.length ? onTheme : fresh;
  return best[Math.floor(Math.random() * best.length)];
}

function history() {
  const list = mine();
  return [h('h2', null, 'Historial'), list.length ? [...list].reverse().map((s) => {
    const c = bank.speaking.find((x) => x.id === s.challengeId);
    return historyItem(s, {
      store: 'sessions', summary: `${s.title} · ${TOPIC_LABEL[s.topic]}`, onDelete: refresh, prompt: c && (() => speakingPrompt(c, s)),
      body: h('div', null, h('p', { class: 'en', lang: 'en' }, s.transcript || '–'), h('p', { class: 'hint' }, `Expresiones usadas: ${s.used.join(', ') || 'ninguna'}`)),
    });
  }) : h('p', { class: 'muted' }, 'Aquí aparecerán tus respuestas.')];
}

export default function speakingView(params) {
  const cat = BLOCKS.some(([v]) => v === params.cat) ? params.cat : '';
  const focus = currentFocus('speaking', params);
  let challenge = bank.speaking.find((c) => c.id === params.id && (!cat || c.category === cat)) || randomChallenge(cat, null, focus);
  let seconds = getState().settings.speakSeconds || 120;
  const stage = h('div');
  const picker = h('div');

  function show() {
    const c = challenge;
    if (!c) return stage.replaceChildren(h('p', null, 'No hay retos en este bloque. Añádelos en content/speaking.json.'));
    const twist = h('p', { class: 'question en', lang: 'en', hidden: true }, h('strong', null, 'Unexpected turn: '), c.twist);
    const times = mine().filter((x) => x.challengeId === c.id).length;
    const variations = bank.config.variations || [];
    const variation = times && variations.length ? variations[(times - 1 + bank.speaking.indexOf(c)) % variations.length] : '';
    const expr = expressionWidget(c.category);
    const after = h('div');
    const voice = h('div');
    picker.replaceChildren(h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: () => { challenge = randomChallenge(cat, c.id, focus) || c; show(); } }, 'Otro reto al azar'),
      select(bank.speaking.filter((x) => !cat || x.category === cat).map((x) => [x.id, x.title]), c.id, (v) => { challenge = bank.speaking.find((x) => x.id === v); show(); })));

    const mount = () => voice.replaceChildren(voicePanel({
      prep: 30, seconds, minSeconds: Math.min(90, seconds), startLabel: 'Empezar',
      onStart: () => { picker.replaceChildren(); time.disabled = true; expr.lock(); },
      onHalf: () => { twist.hidden = !c.twist; },
      onDone: (r) => {
        twist.hidden = !c.twist;
        const s = { id: uid(), kind: 'speaking', date: today(), challengeId: c.id, title: c.title, topic: c.category, transcript: r.text, seconds: r.seconds, suggested: expr.suggested(), used: [], notes: '' };
        const store = () => { s.used = expr.used(); update((st) => { const i = st.sessions.findIndex((x) => x.id === s.id); if (i >= 0) st.sessions[i] = { ...s }; else st.sessions.push({ ...s }); }); };
        expr.detect(r.text);
        store();
        changed = store;
        after.replaceChildren(
          transcriptBox('Tu respuesta', r, (t) => { s.transcript = t; expr.detect(t); store(); }),
          h('p', { class: 'muted' }, 'Marca arriba las expresiones que hayas usado si no se han detectado solas. Ya está guardado en el historial.'),
          h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => copyText(speakingPrompt(c, s)) }, 'Copiar prompt para Claude'),
            h('button', { class: 'btn', onclick: show }, 'Repetir este reto'),
            h('button', { class: 'btn', onclick: () => { challenge = randomChallenge(cat, c.id, focus) || c; show(); } }, 'Siguiente reto')),
          blockBar('speaking', params.block));
      },
    }));
    const time = select([['90', '90 segundos'], ['120', '120 segundos']], String(seconds), (v) => { seconds = Number(v); mount(); });
    mount();
    stage.replaceChildren(h('section', { class: 'panel challenge' },
      h('p', { class: 'hint' }, BLOCKS.find(([v]) => v === c.category)[1]), h('h2', { class: 'en', lang: 'en' }, c.title),
      h('p', { class: 'en', lang: 'en' }, c.situation), h('ul', { class: 'en', lang: 'en' }, c.tasks.map((t) => h('li', null, t))),
      variation && h('p', { class: 'notice' }, 'Ya lo has hecho. Esta vez, con una regla nueva: ', h('span', { class: 'en', lang: 'en' }, variation)), twist),
    expr.el, field('Tiempo de respuesta', time), voice, after);
  }
  let changed = null;
  stage.addEventListener('change', (e) => { if (e.target.type === 'checkbox') changed?.(); });
  show();
  return h('div', null, pageHead('Speaking Lab', '30 segundos para preparar. A mitad de respuesta llega un imprevisto.'),
    lessonBar('speaking', params.block),
    chips(BLOCKS, cat, (v) => go('speaking', { cat: v, block: params.block }), 'Bloque'), picker, stage, history());
}
