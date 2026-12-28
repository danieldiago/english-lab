import test from 'node:test';
import assert from 'node:assert/strict';
import { intervals, review, newCard, makeCloze, splitCloze, detectUse } from '../js/srs.js';

const T = '2027-01-04';
test('primera secuencia: 1 día, 6 días y luego según facilidad', () => {
  let s = review(null, 'good', T); assert.equal(s.due, '2027-01-05');
  s = review(s, 'good', s.due); assert.equal(s.interval, 6);
  s = review(s, 'good', s.due); assert.equal(s.interval, 15);
});
test('again reinicia, cuenta el fallo y vuelve hoy', () => {
  const s = review(review(null, 'good', T), 'again', T);
  assert.deepEqual([s.reps, s.lapses, s.due, s.ease], [0, 1, T, 2.3]);
});
test('los botones siempre están ordenados y la facilidad no baja de 1,3', () => {
  const seq = ['hard', 'again', 'good', 'easy', 'hard', 'hard'];
  let s = newCard();
  for (let i = 0; i < 400; i++) {
    const n = intervals(s);
    assert.ok(n.again < n.hard && n.hard <= n.good && n.good <= n.easy && n.easy <= 365);
    if (s.reps > 0 && n.easy < 365) assert.ok(n.hard < n.good && n.good < n.easy);
    s = review(s, seq[i % seq.length], T);
    assert.ok(s.ease >= 1.3);
  }
});
test('huecos y detección de uso', () => {
  assert.equal(makeCloze('We need to Break even soon.', 'break even'), 'We need to {{Break even}} soon.');
  assert.equal(makeCloze('Nothing here.', 'break even'), null);
  assert.deepEqual(splitCloze('A {{b c}} d'), ['A ', 'b c', ' d']);
  const seeCard = { expression: 'see where someone is coming from', example: "I {{see where you're coming from}}, but no." };
  assert.ok(detectUse(seeCard, 'well I see where you are coming from'));
  const card = { expression: 'fall through', example: 'The deal {{fell through}}.' };
  assert.ok(detectUse(card, 'So it Fell through, sadly') && !detectUse(card, 'it fell'));
});
