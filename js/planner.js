// Planificador semanal: funciones puras (sin DOM ni almacenamiento), probadas en tests/planner.test.mjs.
// La explicación paso a paso está en LEEME.md.
import { addDays, diffDays, mondayOf, weekdayIndex } from './dates.js';

export const STEP = 5;        // todo se cuenta en unidades de 5 minutos
export const MIN_BLOCK = 15;
export const MAX_BLOCK = 45;

// El orden es también la prioridad cuando no hay tiempo para todo:
// primero lo productivo, que es lo que más se suele evitar.
export const BRANCHES = ['speaking', 'writing', 'reading', 'vocab', 'listening'];
export const BRANCH_LABEL = {
  speaking: 'Speaking', writing: 'Writing', reading: 'Reading + defensa', vocab: 'Vocabulario', listening: 'Listening',
};
const PREFERRED = { speaking: 20, writing: 30, reading: 30, vocab: 15, listening: 30 };

const sumMinutes = (list) => list.reduce((a, b) => a + b.minutes, 0);
const roundDown = (n) => Math.floor(n / STEP) * STEP;
const isoOf = (plan, block) => addDays(plan.week, block.day);

/** Reparte `total` minutos según pesos. Cada rama recibe 0 o al menos 15 min, y la suma es exacta. */
export function allocate(total, weights) {
  const units = Math.floor(total / STEP);
  const minUnits = MIN_BLOCK / STEP;
  let active = BRANCHES.filter((b) => weights[b] > 0);
  while (active.length) {
    const sum = active.reduce((a, b) => a + weights[b], 0);
    const rows = active.map((b) => {
      const exact = (units * weights[b]) / sum;
      return { b, n: Math.floor(exact), frac: exact - Math.floor(exact) };
    });
    let left = units - rows.reduce((a, r) => a + r.n, 0);
    // Las unidades sobrantes van a los restos mayores (en empate, por prioridad).
    for (const r of [...rows].sort((x, y) => y.frac - x.frac)) {
      if (left <= 0) break;
      r.n++; left--;
    }
    if (rows.every((r) => r.n >= minUnits)) {
      return Object.fromEntries(rows.map((r) => [r.b, r.n * STEP]));
    }
    // Alguna no llega a 15 min: se quita la menor (en empate, la menos prioritaria) y se repite.
    let drop = rows[0];
    for (const r of rows) if (r.n <= drop.n) drop = r;
    active = active.filter((b) => b !== drop.b);
  }
  return {};
}

/** Parte los minutos de una rama en bloques de 15 a 45 min lo más iguales posible. */
export function splitBlocks(minutes, preferred) {
  if (minutes < MIN_BLOCK) return [];
  const lo = Math.ceil(minutes / MAX_BLOCK);
  const hi = Math.floor(minutes / MIN_BLOCK);
  const n = Math.min(hi, Math.max(lo, Math.round(minutes / preferred)));
  const units = minutes / STEP;
  return Array.from({ length: n }, (_, i) => (Math.floor(units / n) + (i < units % n ? 1 : 0)) * STEP);
}

const weekNumber = (week) => Math.round(diffDays('2024-01-01', week) / 7);

/** Asigna temática por difusión de error: el desvío nunca supera medio bloque. */
export function assignTopics(blocks, footballPct, week) {
  const f = footballPct / 100;
  const start = ((weekNumber(week) % BRANCHES.length) + BRANCHES.length) % BRANCHES.length;
  const order = [...BRANCHES.slice(start), ...BRANCHES.slice(0, start)];
  let acc = 0;
  let turn = weekNumber(week);
  for (const branch of order) {
    for (const b of blocks.filter((x) => x.branch === branch)) {
      acc += b.minutes * f;
      if (acc >= b.minutes / 2 && f > 0) {
        b.topic = 'futbol';
        acc -= b.minutes;
      } else if (branch === 'reading') b.topic = 'exigente';
      else if (branch === 'listening') b.topic = 'general';
      else b.topic = turn++ % 2 === 0 ? 'cotidiano' : 'exigente';
    }
  }
  return blocks;
}

function bestDay(block, days, placed, capacity = Infinity) {
  let best = null;
  for (const day of days) {
    const here = placed.filter((b) => b.day === day);
    const load = sumMinutes(here);
    if (load + block.minutes > capacity) continue;
    const same = here.filter((b) => b.branch === block.branch).length;
    const near = placed.filter((b) => b.branch === block.branch && Math.abs(b.day - day) === 1).length;
    const cost = load + 60 * same + near; // `near` solo desempata: separa repeticiones de la misma rama
    if (!best || cost < best.cost) best = { day, cost };
  }
  return best ? best.day : null;
}

function buildBlocks(byBranch, week, tag) {
  const blocks = [];
  for (const branch of BRANCHES) {
    splitBlocks(byBranch[branch] || 0, PREFERRED[branch]).forEach((minutes, i) => blocks.push({
      id: `${week}-${tag}-${branch}-${i + 1}`,
      branch, topic: null, minutes, planned: minutes, day: null, status: 'pending', doneAt: null, doneBy: null,
    }));
  }
  return blocks;
}

function placeAll(blocks, days, existing) {
  const placed = [...existing];
  const order = [...blocks].sort((a, b) => b.minutes - a.minutes || BRANCHES.indexOf(a.branch) - BRANCHES.indexOf(b.branch));
  for (const b of order) {
    b.day = bestDay(b, days, placed);
    placed.push(b);
  }
}

/**
 * Genera el plan de una semana. `settings`: { hours, days:[0..6], footballPct }.
 * `previous` (opcional): plan ya empezado; se conserva lo hecho y solo se planifica lo que queda.
 */
export function generateWeek(settings, week, todayIso, previous = null) {
  const total = roundDown(settings.hours * 60);
  const days = [...settings.days].sort((a, b) => a - b);
  const from = todayIso > week ? diffDays(week, todayIso) : 0;
  const open = days.filter((d) => d >= from);
  const done = previous ? previous.blocks.filter((b) => b.status === 'done') : [];
  const share = days.length ? (total * open.length) / days.length : 0;
  const budget = roundDown(Math.max(0, Math.min(share, total - sumMinutes(done))));

  const weights = {};
  for (const b of BRANCHES) {
    const did = sumMinutes(done.filter((x) => x.branch === b));
    weights[b] = Math.max(0, total / BRANCHES.length - did);
  }
  const blocks = buildBlocks(open.length ? allocate(budget, weights) : {}, week, previous ? `r${(previous.revision || 0) + 1}` : 'a');
  assignTopics(blocks, settings.footballPct, week);
  placeAll(blocks, open, done);
  return {
    week, minutes: total, footballPct: settings.footballPct, days,
    revision: previous ? (previous.revision || 0) + 1 : 0,
    blocks: [...done, ...blocks],
    extras: previous ? previous.extras : [],
  };
}

export const overdueBlocks = (plan, todayIso) =>
  plan.blocks.filter((b) => b.status === 'pending' && isoOf(plan, b) < todayIso);

/** Redistribuye lo atrasado sin tocar lo hecho ni lo que ya tenía día. Devuelve { plan, moved, shortened, trimmed }. */
export function readjust(original, todayIso) {
  const plan = structuredClone(original);
  const stats = { moved: 0, shortened: 0, trimmed: 0 };
  const queue = overdueBlocks(plan, todayIso);
  const from = diffDays(plan.week, todayIso);
  const days = plan.days.filter((d) => d >= from);
  const daily = plan.minutes / Math.max(1, plan.days.length);
  const capacity = Math.max(MIN_BLOCK, roundDown(daily * 1.5));
  const secured = plan.blocks.filter((b) => b.status !== 'trimmed' && !queue.includes(b));

  while (queue.length) {
    // La siguiente rama es la menos cubierta por lo hecho + lo que ya tiene sitio.
    const coverage = (branch) => {
      const goal = plan.blocks.filter((b) => b.branch === branch).reduce((a, b) => a + b.planned, 0);
      return goal ? sumMinutes(secured.filter((b) => b.branch === branch)) / goal : 1;
    };
    queue.sort((a, b) => coverage(a.branch) - coverage(b.branch) || BRANCHES.indexOf(a.branch) - BRANCHES.indexOf(b.branch));
    const block = queue.shift();
    let size = block.minutes;
    let day = null;
    for (; size >= MIN_BLOCK; size -= STEP) {
      day = bestDay({ ...block, minutes: size }, days, secured, capacity);
      if (day !== null) break;
    }
    if (day === null) { block.status = 'trimmed'; stats.trimmed++; continue; }
    if (size < block.minutes) stats.shortened++;
    block.minutes = size;
    block.day = day;
    secured.push(block);
    stats.moved++;
  }
  return { plan, ...stats };
}

/** Cierra una semana pasada: lo pendiente queda recortado, sin deuda para la siguiente. */
export function closeWeek(original) {
  const plan = structuredClone(original);
  for (const b of plan.blocks) if (b.status === 'pending') b.status = 'trimmed';
  return plan;
}

const logsOfWeek = (plan, logs) => logs.filter((l) => mondayOf(l.date) === plan.week);

/**
 * Descuenta bloques de listening con los minutos registrados. Se recalcula entero cada vez,
 * así que editar o borrar un registro nunca descuadra el plan. Primero cuenta el input de la
 * misma temática y después cualquier otro.
 */
export function creditListening(original, logs) {
  const plan = structuredClone(original);
  const blocks = plan.blocks.filter((b) => b.branch === 'listening' && b.status !== 'trimmed').sort((a, b) => a.day - b.day);
  for (const b of blocks) {
    if (b.doneBy === 'log') Object.assign(b, { status: 'pending', doneAt: null, doneBy: null });
    b.credit = 0;
  }
  const own = logsOfWeek(plan, logs).map((l) => ({ ...l, left: l.minutes })).sort((a, b) => (a.date < b.date ? -1 : 1));
  const open = blocks.filter((b) => b.status === 'pending');
  for (const sameTopic of [true, false]) {
    for (const b of open) {
      for (const l of own) {
        const need = b.minutes - b.credit;
        if (need <= 0) break;
        if (l.left <= 0 || (sameTopic && l.topic !== b.topic)) continue;
        const use = Math.min(need, l.left);
        b.credit += use; l.left -= use; b.lastLog = l.date;
      }
    }
  }
  for (const b of open) {
    if (b.credit >= b.minutes) Object.assign(b, { status: 'done', doneAt: b.lastLog, doneBy: 'log' });
    delete b.lastLog;
  }
  return plan;
}

/** Minutos hechos y previstos por rama en una semana. */
export function balance(plan, logs) {
  return BRANCHES.map((branch) => {
    const own = plan.blocks.filter((b) => b.branch === branch);
    let done = sumMinutes(own.filter((b) => b.status === 'done' && b.doneBy !== 'log'))
      + sumMinutes(plan.extras.filter((e) => e.branch === branch));
    if (branch === 'listening') done += sumMinutes(logsOfWeek(plan, logs));
    return { branch, done, goal: own.reduce((a, b) => a + b.planned, 0) };
  });
}

function activityDays(plan, logs) {
  return new Set([
    ...plan.blocks.filter((b) => b.status === 'done').map((b) => b.doneAt),
    ...plan.extras.map((e) => e.date),
    ...logsOfWeek(plan, logs).map((l) => l.date),
  ]);
}

/** Racha: días con actividad hasta el primer día que dejó bloques pendientes sin reajustar. */
export function streak(plans, logs, todayIso) {
  let count = 0;
  const current = mondayOf(todayIso);
  for (let week = current; plans[week]; week = addDays(week, -7)) {
    const plan = plans[week];
    const active = activityDays(plan, logs);
    if (week < current && plan.blocks.length && active.size === 0) break;
    for (let i = week === current ? weekdayIndex(todayIso) : 6; i >= 0; i--) {
      const iso = addDays(week, i);
      if (active.has(iso)) count++;
      else if (iso < todayIso && plan.blocks.some((b) => b.status === 'pending' && b.day === i)) return count;
    }
  }
  return count;
}

/**
 * Asigna a cada bloque pendiente una lección de teoría de su rama y temática. Prioriza las no leídas,
 * no repite dentro de la semana si puede y, cuando están todas leídas, vuelve a las más antiguas.
 */
export function assignLessons(original, lessons, read) {
  const plan = structuredClone(original);
  const ids = new Set(lessons.map((l) => l.id));
  const used = new Set(plan.blocks.map((b) => b.lesson).filter((id) => ids.has(id)));
  const open = plan.blocks.filter((b) => b.status === 'pending' && !ids.has(b.lesson)).sort((a, b) => a.day - b.day);
  for (const block of open) {
    const own = lessons.filter((l) => l.branch === block.branch);
    const near = own.filter((l) => l.topic === block.topic || l.topic === 'general');
    const rank = (l) => [used.has(l.id) ? 1 : 0, read[l.id] || '', l.topic === block.topic ? 0 : 1];
    const best = (near.length ? near : own).map((l) => ({ l, r: rank(l) })).sort((a, b) => {
      for (let i = 0; i < 3; i++) if (a.r[i] !== b.r[i]) return a.r[i] < b.r[i] ? -1 : 1;
      return 0;
    })[0];
    if (!best) continue;
    block.lesson = best.l.id;
    used.add(best.l.id);
  }
  return plan;
}
