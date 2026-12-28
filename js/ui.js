// Utilidades de interfaz: crear elementos, avisos, diálogos, copiar y navegación.

/** h('button', { class: 'x', onclick: fn }, 'texto', nodo…). El texto nunca se interpreta como HTML. */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (['value', 'checked', 'disabled', 'selected', 'open', 'hidden'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  if (tag === 'select' && props?.value !== undefined) el.value = props.value;
  return el;
}

const leaveHandlers = new Set();
/** Registra una limpieza (temporizadores, micrófono, atajos) para cuando se cambie de pantalla. */
export const onLeave = (fn) => leaveHandlers.add(fn);
export function runLeave() {
  for (const fn of leaveHandlers) fn();
  leaveHandlers.clear();
}

export const go = (path, params = {}) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  location.hash = `#/${path}${q ? `?${q}` : ''}`;
};
export const href = (path, params = {}) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  return `#/${path}${q ? `?${q}` : ''}`;
};
export const refresh = () => window.dispatchEvent(new Event('app:refresh'));

export function toast(message, { action, onAction, error = false, sticky = false } = {}) {
  if (sticky && [...document.querySelectorAll('.toast.sticky span')].some((x) => x.textContent === message)) return;
  const box = h('div', { class: `toast${sticky ? ' sticky' : ''}${error ? ' toast-error' : ''}` }, h('span', null, message));
  const close = () => box.remove();
  if (action) box.append(h('button', { class: 'link', onclick: () => { close(); onAction(); } }, action));
  document.getElementById('toasts').append(box);
  if (!sticky) setTimeout(close, action || error ? 9000 : 3500);
}

export function openDialog(title, build) {
  const dlg = h('dialog', { 'aria-label': title });
  const close = () => dlg.close();
  dlg.append(h('div', { class: 'dialog-head' }, h('h2', null, title), h('button', { class: 'ghost', type: 'button', onclick: close, 'aria-label': 'Cerrar' }, '✕')), build(close));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  dlg.querySelector('input, textarea')?.focus();
  return dlg;
}

export function confirmDialog(title, message, action) {
  return new Promise((resolve) => {
    let answer = false;
    const dlg = openDialog(title, (close) => h('div', null,
      h('p', null, message),
      h('div', { class: 'row end' },
        h('button', { class: 'btn', onclick: close }, 'Cancelar'),
        h('button', { class: 'btn primary', onclick: () => { answer = true; close(); } }, action))));
    dlg.addEventListener('close', () => resolve(answer));
  });
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copiado. Pégalo en Claude.');
  } catch {
    openDialog('Copia el texto', () => {
      const area = h('textarea', { rows: 14, readonly: true, value: text });
      setTimeout(() => area.select(), 50);
      return h('div', null, h('p', null, 'Chrome no ha permitido copiar solo. Pulsa Ctrl+C (o ⌘C).'), area);
    });
  }
}

export function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const field = (label, control, hint) =>
  h('label', { class: 'field' }, h('span', { class: 'label' }, label), control, hint && h('span', { class: 'hint' }, hint));

export const select = (options, value, onchange) =>
  h('select', { value, onchange: onchange && ((e) => onchange(e.target.value)) }, options.map(([v, l]) => h('option', { value: v }, l)));

/** Fila de filtros o pestañas: [[valor, etiqueta], …] */
export const chips = (options, value, onpick, label) =>
  h('div', { class: 'chips', role: 'group', 'aria-label': label }, options.map(([v, l]) =>
    h('button', { type: 'button', class: 'chip', 'aria-pressed': String(v === value), onclick: () => onpick(v) }, l)));

export const pageHead = (title, sub, ...right) =>
  h('header', { class: 'page-head' }, h('div', null, h('h1', null, title), sub && h('p', { class: 'muted' }, sub)), h('div', { class: 'row' }, right));

export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export function hours(min) {
  const m = Math.round(min);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}
