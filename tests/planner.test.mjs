// Ejecutar con: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BRANCHES, allocate, splitBlocks, generateWeek, readjust, closeWeek, creditListening, balance, streak, assignLessons } from '../js/planner.js';
import { addDays, mondayOf, weekdayIndex, monthsBetween } from '../js/dates.js';

const W = '2027-01-04';
const sum = (l) => l.reduce((a, b) => a + b.minutes, 0);
const cfg = (o = {}) => ({ hours: 5, days: [0, 1, 3, 5], footballPct: 60, ...o });
const daySets = Array.from({ length: 127 }, (_, m) => [0, 1, 2, 3, 4, 5, 6].filter((d) => (m + 1) & (1 << d)));

test('fechas: lunes, cambio de hora y meses', () => {
  assert.equal(mondayOf('2026-12-27'), '2026-12-21');
  assert.equal(addDays('2027-03-27', 2), '2027-03-29');
  assert.equal(weekdayIndex('2027-05-31'), 0);
  assert.deepEqual(monthsBetween('2026-12-27', '2027-02-01'), ['2026-12', '2027-01', '2027-02']);
});

test('bloques siempre de 15 a 45 min y suma exacta', () => {
  for (let m = 15; m <= 600; m += 5) for (const p of [15, 20, 30]) {
    const b = splitBlocks(m, p);
    assert.equal(b.reduce((x, y) => x + y, 0), m);
    assert.ok(b.every((x) => x >= 15 && x <= 45 && x % 5 === 0));
  }
});

test('reparto: con poco tiempo prioriza y no deja migas', () => {
  const eq = Object.fromEntries(BRANCHES.map((b) => [b, 1]));
  assert.deepEqual(allocate(30, eq), { speaking: 15, writing: 15 });
  assert.deepEqual(allocate(10, eq), {});
  assert.equal(Object.keys(allocate(75, eq)).length, 5);
});

test('todas las combinaciones de horas, días y porcentaje cumplen las reglas', () => {
  for (let hours = 1.5; hours <= 20; hours += 0.5) for (const days of daySets) for (const footballPct of [0, 35, 60, 100]) {
    const p = generateWeek(cfg({ hours, days, footballPct }), W, W);
    assert.equal(sum(p.blocks), hours * 60);
    assert.ok(p.blocks.every((b) => days.includes(b.day) && b.topic));
    assert.equal(new Set(p.blocks.map((b) => b.id)).size, p.blocks.length);
    const per = BRANCHES.map((x) => sum(p.blocks.filter((b) => b.branch === x)));
    assert.ok(Math.max(...per) - Math.min(...per) <= 5);
    const fut = sum(p.blocks.filter((b) => b.topic === 'futbol'));
    assert.ok(Math.abs(fut - (hours * 60 * footballPct) / 100) <= 22.5 + 1e-6, `${hours} ${footballPct} ${fut}`);
    if (hours >= days.length) { // carga diaria equilibrada
      const loads = days.map((d) => sum(p.blocks.filter((b) => b.day === d)));
      assert.ok(Math.max(...loads) - Math.min(...loads) <= 45, `${hours} ${days} ${loads}`);
    }
  }
});

test('es determinista', () => assert.deepEqual(generateWeek(cfg(), W, W), generateWeek(cfg(), W, W)));

test('empezar a mitad de semana reduce el tiempo en proporción', () => {
  const p = generateWeek(cfg(), W, addDays(W, 2));
  assert.equal(sum(p.blocks), 150);
  assert.ok(p.blocks.every((b) => b.day >= 3));
  assert.equal(generateWeek(cfg(), W, addDays(W, 6)).blocks.length, 0);
});

test('cambiar ajustes conserva lo hecho', () => {
  const p = generateWeek(cfg(), W, W);
  const b = p.blocks.find((x) => x.day === 0);
  Object.assign(b, { status: 'done', doneAt: W, doneBy: 'manual' });
  const q = generateWeek(cfg({ hours: 8 }), W, addDays(W, 1), p);
  assert.ok(q.blocks.some((x) => x.id === b.id && x.status === 'done'));
  assert.equal(new Set(q.blocks.map((x) => x.id)).size, q.blocks.length);
  assert.ok(sum(q.blocks) <= 480);
});

test('reajustar: nada atrasado, sin pasar el máximo diario y sin tocar lo hecho ni lo futuro', () => {
  for (const hours of [1.5, 3, 5, 9, 14]) for (const days of daySets) for (let t = 1; t < 7; t++) {
    const today = addDays(W, t);
    const p = generateWeek(cfg({ hours, days }), W, W);
    p.blocks.filter((b, i) => b.day < t && i % 3 === 0).forEach((b) => Object.assign(b, { status: 'done', doneAt: addDays(W, b.day), doneBy: 'manual' }));
    const before = structuredClone(p);
    const r = readjust(p, today);
    assert.deepEqual(p, before);
    assert.ok(!r.plan.blocks.some((b) => b.status === 'pending' && b.day < t));
    assert.equal(r.plan.blocks.length, p.blocks.length);
    const cap = Math.max(15, Math.floor((hours * 60 / days.length) * 1.5 / 5) * 5);
    for (const d of days) {
      const now = r.plan.blocks.filter((b) => b.day === d && b.status !== 'trimmed');
      const was = p.blocks.filter((b) => b.day === d);
      if (d >= t && now.length > was.length) assert.ok(sum(now) <= cap);
    }
    for (const b of p.blocks) if (b.status === 'done' || b.day >= t) assert.deepEqual(r.plan.blocks.find((x) => x.id === b.id), b);
    assert.ok(r.plan.blocks.filter((b) => b.status === 'pending').every((b) => b.minutes >= 15 && b.minutes <= b.planned));
  }
});

test('la racha sobrevive a un reajuste y se rompe sin él', () => {
  const p = generateWeek(cfg(), W, W);
  p.blocks.filter((b) => b.day === 0).forEach((b) => Object.assign(b, { status: 'done', doneAt: W, doneBy: 'manual' }));
  const wed = addDays(W, 2);
  assert.equal(streak({ [W]: p }, [], wed), 0);
  assert.equal(streak({ [W]: readjust(p, wed).plan }, [], wed), 1);
  assert.equal(streak({ [W]: p }, [], addDays(W, 1)), 1); // hoy aún no cuenta como fallo
});

test('una semana sin actividad rompe la racha aunque se cierre', () => {
  const w2 = addDays(W, 7), w3 = addDays(W, 14);
  const done = (p) => { p.blocks.forEach((b) => Object.assign(b, { status: 'done', doneAt: addDays(p.week, b.day), doneBy: 'manual' })); return p; };
  const plans = { [W]: done(generateWeek(cfg(), W, W)), [w2]: closeWeek(generateWeek(cfg(), w2, w2)), [w3]: done(generateWeek(cfg(), w3, w3)) };
  assert.equal(streak(plans, [], addDays(w3, 6)), 4);
  plans[w2] = done(generateWeek(cfg(), w2, w2));
  assert.equal(streak(plans, [], addDays(w3, 6)), 12);
});

test('listening: descuenta, es parcial y se deshace al borrar', () => {
  const p = generateWeek(cfg(), W, W);
  const log = (minutes, topic) => ({ id: 'x', date: addDays(W, 1), minutes, topic });
  const a = creditListening(p, [log(40, 'futbol')]);
  const L = (q) => q.blocks.filter((b) => b.branch === 'listening');
  assert.equal(L(a).filter((b) => b.status === 'done').length, 1);
  assert.equal(L(a).find((b) => b.status === 'pending').credit, 10);
  assert.equal(balance(a, [log(40, 'futbol')]).find((x) => x.branch === 'listening').done, 40);
  assert.ok(L(creditListening(a, [])).every((b) => b.status === 'pending' && b.credit === 0));
  assert.ok(L(creditListening(p, [{ ...log(300, 'futbol'), date: addDays(W, 8) }])).every((b) => b.status === 'pending'));
});

test('teoría: cada bloque recibe una lección de su rama y temática, sin repetir y estable', () => {
  const lessons = JSON.parse(readFileSync(new URL('../content/theory.json', import.meta.url)));
  const byId = Object.fromEntries(lessons.map((l) => [l.id, l]));
  const p = assignLessons(generateWeek(cfg(), W, W), lessons, {});
  for (const b of p.blocks) {
    assert.equal(byId[b.lesson].branch, b.branch);
    assert.ok([b.topic, 'general'].includes(byId[b.lesson].topic));
  }
  assert.equal(new Set(p.blocks.map((b) => b.lesson)).size, p.blocks.length);
  assert.deepEqual(assignLessons(p, lessons, { 't-finance': W }), p);
  // Leer lo de esta semana trae lecciones nuevas la siguiente mientras queden
  const read = Object.fromEntries(p.blocks.map((b) => [b.lesson, W]));
  const next = assignLessons(generateWeek(cfg(), addDays(W, 7), addDays(W, 7)), lessons, read);
  assert.ok(next.blocks.filter((b) => b.branch === 'vocab').every((b) => !read[b.lesson]));
});

test('contenido: ids únicos, huecos marcados y cada tema de teoría tiene ejercicios', () => {
  const read = (f) => JSON.parse(readFileSync(new URL(`../content/${f}.json`, import.meta.url)));
  const cards = read('flashcards'), speaking = read('speaking'), writing = read('writing'), theory = read('theory');
  for (const list of [cards, speaking, writing, theory, read('readings').items]) assert.equal(new Set(list.map((x) => x.id)).size, list.length);
  assert.ok(cards.every((c) => /\{\{[^{}]+\}\}/.test(c.example) && c.definition));
  assert.equal(new Set(cards.map((c) => c.expression.toLowerCase())).size, cards.length);
  for (const t of theory.filter((x) => x.focus)) {
    const pool = { vocab: cards, speaking, writing: writing.map((w) => ({ focus: w.format })) }[t.branch];
    assert.ok(pool.some((x) => x.focus === t.focus), t.id);
  }
});
