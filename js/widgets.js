// Piezas compartidas: temporizador, panel de voz, expresiones sugeridas, bloque del plan, tarjetas e historial.
import { h, onLeave, toast, openDialog, copyText, confirmDialog, field, select, clock, href } from './ui.js';
import { getState, update, uid, exportText, importText } from './store.js';
import { today, mondayOf, formatDate, DAY_SHORT } from './dates.js';
import { BRANCH_LABEL } from './planner.js';
import { TOPIC_LABEL, CARD_TYPES, REGISTERS, CARD_TOPICS, suggestCards, allCards, cardProblem, lessonById, lessonMinutes } from './content.js';
import { makeCloze, detectUse } from './srs.js';
import { createTranscriber, createRecorder, openMic, closeMic, speechSupported, canRecordAudio } from './speech.js';
import { wordCount, pace } from './prompts.js';
import { download } from './ui.js';

function beep() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.value = 660; gain.gain.value = 0.08;
    osc.connect(gain).connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.25);
    osc.onended = () => ctx.close();
  } catch { /* sin sonido */ }
}

/** Cuenta atrás basada en el reloj: no se atrasa aunque la pestaña quede en segundo plano. */
export function countdown(seconds, { onTick, onEnd }) {
  const start = Date.now();
  const elapsed = () => Math.min(seconds, (Date.now() - start) / 1000);
  let id = setInterval(tick, 200);
  function stop() { clearInterval(id); id = null; }
  function tick() {
    const e = elapsed();
    onTick?.(Math.ceil(seconds - e), e);
    if (e >= seconds && id) { stop(); beep(); onEnd?.(); }
  }
  onLeave(stop);
  tick();
  return { stop, elapsed };
}

/** Temporizador opcional con botón de iniciar / parar. */
export function optionalTimer(minutes, label = 'Temporizador') {
  const face = h('span', { class: 'clock' }, clock(minutes * 60));
  const btn = h('button', { class: 'btn small', type: 'button' }, 'Iniciar');
  let run = null;
  btn.onclick = () => {
    if (run) { run.stop(); run = null; btn.textContent = 'Iniciar'; face.textContent = clock(minutes * 60); return; }
    btn.textContent = 'Parar';
    run = countdown(minutes * 60, {
      onTick: (left) => { face.textContent = clock(left); },
      onEnd: () => { run = null; btn.textContent = 'Iniciar'; toast('Tiempo.'); },
    });
  };
  return h('div', { class: 'row timer' }, h('span', { class: 'muted' }, label), face, btn);
}

/**
 * Panel de voz: preparación opcional → respuesta con límite estricto → onDone({ text, seconds, audio }).
 */
export function voicePanel({ prep = 0, seconds, minSeconds = 0, startLabel = 'Empezar', onHalf, onStart, onDone }) {
  const lang = getState().settings.voice || 'en-GB';
  const phase = h('p', { class: 'phase' }, prep ? `${prep} s para preparar y ${seconds} s para responder` : `Límite: ${seconds} s`);
  const face = h('div', { class: 'clock big' }, clock(prep || seconds));
  const live = h('p', { class: 'transcript en', lang: 'en', 'aria-live': 'off' });
  const buttons = h('div', { class: 'row center' });
  const note = h('div');
  const el = h('section', { class: 'panel voice' }, phase, face, buttons, note, live);
  let run = null, stream = null, transcriber = null, recorder = null, text = '', over = false;

  const problem = (msg) => note.replaceChildren(h('p', { class: 'notice warn' }, msg, ' Puedes seguir hablando con el temporizador y escribir después lo que has dicho.'));
  if (!speechSupported()) problem('Este navegador no permite transcribir voz. Usa Chrome en el ordenador.');

  const release = () => { over = true; run?.stop(); transcriber?.stop(); recorder?.stop(); closeMic(stream); };
  onLeave(release);

  async function begin() {
    buttons.replaceChildren(h('span', { class: 'muted' }, 'Permite el micrófono si Chrome te lo pide…'));
    stream = await openMic();
    if (over) return closeMic(stream);
    if (!stream && speechSupported()) problem('No hay acceso al micrófono.');
    if (!canRecordAudio()) { closeMic(stream); stream = null; } // solo hacía falta para pedir el permiso
    onStart?.();
    if (prep) prepare(); else answer();
  }
  function prepare() {
    phase.textContent = 'Preparación: piensa en 2 o 3 ideas, no en frases enteras';
    buttons.replaceChildren(h('button', { class: 'btn', onclick: () => { run.stop(); answer(); } }, 'Hablar ya'));
    run = countdown(prep, { onTick: (l) => { face.textContent = clock(l); }, onEnd: answer });
  }
  function answer() {
    phase.textContent = 'Habla';
    el.classList.add('recording');
    let half = false;
    const stopBtn = h('button', { class: 'btn primary', onclick: finish }, 'Terminar');
    buttons.replaceChildren(stopBtn);
    if (speechSupported()) {
      transcriber = createTranscriber({
        lang, onProblem: problem,
        onText: (final, interim) => { text = final; live.replaceChildren(final, ' ', h('span', { class: 'muted' }, interim)); },
      });
      transcriber.start();
    }
    recorder = createRecorder(stream);
    recorder?.start();
    run = countdown(seconds, {
      onTick: (l, e) => {
        face.textContent = clock(l);
        stopBtn.textContent = minSeconds && e < minSeconds ? `Terminar (intenta llegar a ${minSeconds} s)` : 'Terminar';
        if (!half && e >= seconds / 2) { half = true; onHalf?.(); }
      },
      onEnd: finish,
    });
  }
  async function finish() {
    if (over) return;
    over = true;
    const used = Math.round(run.elapsed());
    run.stop();
    el.classList.remove('recording');
    phase.textContent = 'Procesando…';
    buttons.replaceChildren();
    if (transcriber) text = await transcriber.stop();
    const audio = recorder ? await recorder.stop() : null;
    closeMic(stream);
    phase.textContent = 'Terminado';
    onDone({ text, seconds: used, audio });
  }
  buttons.append(h('button', { class: 'btn primary', onclick: begin }, startLabel));
  return el;
}

/** Transcripción editable con palabras, ritmo y audio para escucharte. */
export function transcriptBox(label, result, onChange) {
  const info = h('span', { class: 'hint' });
  const show = (t) => {
    const wpm = pace(t, result.seconds);
    info.textContent = `${result.seconds} s · ${wordCount(t)} palabras${wpm ? ` · ${wpm} por minuto` : ''}`;
  };
  const area = h('textarea', {
    rows: 6, class: 'en', lang: 'en', value: result.text, placeholder: 'No hay transcripción. Escribe aquí lo que has dicho, tal como lo dijiste.',
    oninput: (e) => { show(e.target.value); onChange(e.target.value); },
  });
  show(result.text);
  return h('div', { class: 'field' }, h('span', { class: 'label' }, label), area, info,
    result.audio && h('div', null, h('audio', { controls: true, src: result.audio }), h('span', { class: 'hint' }, 'El audio no se guarda: escúchalo ahora para detectar muletillas y pronunciación.')));
}

/** "2–3 expresiones de tu SRS para integrar". Lleva la cuenta de cuáles se han usado. */
export function expressionWidget(topic, initial = null, onChange = () => {}) {
  let cards = initial?.length ? allCards().filter((c) => initial.includes(c.expression)) : suggestCards(topic);
  const manual = new Map();
  let used = new Set();
  const list = h('ul', { class: 'expr-list' });
  const draw = () => {
    list.replaceChildren(...cards.map((c) => h('li', null, h('label', null,
      h('input', {
        type: 'checkbox', checked: used.has(c.expression),
        onchange: (e) => { manual.set(c.expression, e.target.checked); e.target.checked ? used.add(c.expression) : used.delete(c.expression); onChange(); },
      }),
      h('span', { class: 'en', lang: 'en' }, c.expression), h('span', { class: 'hint' }, `${c.definition} (${c.register})`)))));
  };
  const swap = h('button', { class: 'link', type: 'button', onclick: () => { cards = suggestCards(topic); used = new Set(); manual.clear(); draw(); onChange(); } }, 'Cambiar');
  draw();
  return {
    el: h('section', { class: 'panel expr' }, h('div', { class: 'row between' }, h('h3', null, 'Intenta colar al menos 2 de estas expresiones'), swap), list),
    /** Marca las que aparecen en el texto; lo que marques a mano manda. */
    detect(text) {
      used = new Set(cards.filter((c) => manual.get(c.expression) ?? detectUse(c, text)).map((c) => c.expression));
      draw();
    },
    setUsed(names) { names.forEach((n) => { used.add(n); manual.set(n, true); }); draw(); },
    suggested: () => cards.map((c) => c.expression),
    used: () => cards.map((c) => c.expression).filter((e) => used.has(e)),
    lock: () => swap.remove(),
  };
}

/** Lección que toca en una rama: la del bloque abierto o la del primer bloque pendiente de la semana. */
export function currentLesson(branch, blockId) {
  const plan = getState().plans[mondayOf(today())];
  if (!plan) return null;
  const own = plan.blocks.filter((b) => b.branch === branch && b.lesson);
  const block = own.find((b) => b.id === blockId) || own.filter((b) => b.status === 'pending').sort((a, b) => a.day - b.day)[0];
  return block ? { lesson: lessonById(block.lesson), block } : null;
}
/** Tema que deben priorizar los ejercicios: el pedido en la dirección o el de la teoría que toca. */
export const currentFocus = (branch, params) => params.focus || currentLesson(branch, params.block)?.lesson?.focus || '';

export function lessonBar(branch, blockId) {
  const now = currentLesson(branch, blockId);
  if (!now?.lesson) return '';
  const done = getState().theory[now.lesson.id];
  return h('a', { class: 'lesson-bar', href: href('teoria', { id: now.lesson.id, block: now.block.id }) },
    h('span', { class: 'hint' }, done ? 'Teoría de este bloque (leída)' : `Teoría de este bloque · ${lessonMinutes(now.lesson)} min`), h('strong', null, now.lesson.title));
}

/** Barra para descontar el trabajo de un bloque del plan, se haya llegado desde "Empezar" o no. */
export function blockBar(branch, blockId) {
  const week = mondayOf(today());
  const el = h('section', { class: 'block-bar' });
  function draw(message) {
    const plan = getState().plans[week];
    if (!plan) return el.replaceChildren();
    const pending = plan.blocks.filter((b) => b.branch === branch && b.status === 'pending').sort((a, b) => a.day - b.day);
    const options = [
      ...pending.map((b) => [b.id, `${DAY_SHORT[b.day]} · ${TOPIC_LABEL[b.topic]} · ${b.minutes} min`]),
      ['extra', 'Práctica extra · 15 min'],
    ];
    const pick = select(options, pending.some((b) => b.id === blockId) ? blockId : options[0][0]);
    el.replaceChildren(
      h('span', null, message || 'Cuenta para el bloque'), pick,
      h('button', {
        class: 'btn small', type: 'button', onclick: () => {
          update((s) => {
            const p = s.plans[week];
            if (pick.value === 'extra') p.extras.push({ id: uid(), date: today(), branch, minutes: 15 });
            else Object.assign(p.blocks.find((b) => b.id === pick.value), { status: 'done', doneAt: today(), doneBy: 'manual' });
          });
          toast(`${BRANCH_LABEL[branch]}: hecho.`);
          draw('Hecho. ¿Otro bloque?');
        },
      }, 'Marcar como hecho'),
      h('a', { href: href('plan') }, 'Volver al plan'));
  }
  draw();
  return el;
}

/** Diálogo para crear o editar una tarjeta. */
export function cardDialog(prefill = {}, onSaved = () => {}) {
  const editing = !!prefill.id;
  openDialog(editing ? 'Editar tarjeta' : 'Nueva tarjeta', (close) => {
    const expression = h('input', { required: true, value: prefill.expression || '', class: 'en', lang: 'en' });
    const example = h('textarea', { required: true, rows: 3, value: prefill.example || '', class: 'en', lang: 'en' });
    const definition = h('input', { required: true, value: prefill.definition || '', class: 'en', lang: 'en' });
    const type = select(CARD_TYPES.map((t) => [t, t]), prefill.type || 'expresión');
    const category = select(CARD_TOPICS.map((t) => [t, TOPIC_LABEL[t]]), prefill.category || 'futbol');
    const register = select(REGISTERS.map((t) => [t, t]), prefill.register || 'neutro');
    const error = h('p', { class: 'notice warn', hidden: true });
    const save = (e) => {
      e.preventDefault();
      const cloze = makeCloze(example.value.trim(), expression.value.trim());
      const fail = (msg) => { error.textContent = msg; error.hidden = false; };
      if (!cloze) return fail('La expresión no aparece igual en la frase. Rodea el hueco con llaves dobles, por ejemplo: The deal {{fell through}}.');
      const card = { id: prefill.id || `u-${uid()}`, expression: expression.value.trim(), type: type.value, category: category.value, register: register.value, example: cloze, definition: definition.value.trim() };
      if (cardProblem(card)) return fail(`No se puede guardar: ${cardProblem(card)}.`);
      if (!editing && allCards().some((c) => c.expression.toLowerCase() === card.expression.toLowerCase())) return fail('Ya tienes esta expresión en el mazo.');
      update((s) => {
        const i = s.userCards.findIndex((c) => c.id === card.id);
        if (i >= 0) s.userCards[i] = card; else s.userCards.push(card);
      });
      close();
      toast(editing ? 'Tarjeta actualizada.' : 'Guardada en tu mazo.');
      onSaved(card);
    };
    return h('form', { onsubmit: save },
      field('Expresión', expression),
      field('Frase de ejemplo en inglés', example, 'Si la expresión aparece igual, el hueco se crea solo. Si cambia de forma, márcala: {{fell through}}.'),
      field('Definición breve en inglés', definition),
      h('div', { class: 'grid3' }, field('Tipo', type), field('Categoría', category), field('Registro', register)),
      error,
      h('div', { class: 'row end' }, h('button', { class: 'btn', type: 'button', onclick: close }, 'Cancelar'), h('button', { class: 'btn primary' }, 'Guardar')));
  });
}

/** Entrada desplegable de historial con notas de corrección. `store` = 'sessions' | 'writings'. */
export function historyItem(item, { store, summary, body, prompt, extra, onDelete }) {
  return h('details', { class: 'history' },
    h('summary', null, h('span', { class: 'hist-date' }, formatDate(item.date)), h('span', null, summary)),
    body,
    field('Notas de la corrección', h('textarea', {
      rows: 3, value: item.notes || '', placeholder: 'Apunta aquí lo más importante que te haya corregido Claude.',
      onchange: (e) => update((s) => { const x = s[store].find((y) => y.id === item.id); if (x) x.notes = e.target.value; }),
    })),
    h('div', { class: 'row' }, extra,
      prompt && h('button', { class: 'btn small', onclick: () => copyText(prompt()) }, 'Copiar prompt para Claude'),
      h('button', {
        class: 'btn small danger', onclick: async () => {
          if (!await confirmDialog('Borrar del historial', 'Se borrará de forma definitiva.', 'Borrar')) return;
          update((s) => { s[store] = s[store].filter((y) => y.id !== item.id); });
          onDelete();
        },
      }, 'Borrar')));
}

export function exportBackup() {
  download(`english-lab-backup-${today()}.json`, exportText(today()));
  toast('Backup exportado a tu carpeta de descargas.');
}
export function importBackup(done) {
  const input = h('input', { type: 'file', accept: '.json,application/json' });
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    const text = await file.text();
    if (!await confirmDialog('Importar backup', `«${file.name}» sustituirá todo lo que hay ahora en la app. Antes guardaré una copia de lo actual, que podrás recuperar en Ajustes.`, 'Importar')) return;
    try { importText(text); toast('Backup importado.'); done(); } catch (e) { toast(e.message, { error: true }); }
  };
  input.click();
}
