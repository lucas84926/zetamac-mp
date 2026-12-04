import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuestion, parseAnswer, answerMatches, normalizeSettings } from '../game.js';

test('generated arithmetic has whole-number answers', () => {
  for (let i = 0; i < 500; i++) {
    const question = makeQuestion();
    const [left, sign, right] = question.text.split(' ');
    const a = Number(left), b = Number(right);
    const expected = sign === '+' ? a + b : sign === '−' ? a - b : sign === '×' ? a * b : a / b;
    assert.equal(question.answer, expected);
    assert.ok(Number.isInteger(expected) && expected >= 0);
  }
});

test('arithmetic difficulty bounds match the familiar easy, medium, and hard ranges', () => {
  const bounds = {
    easy: { add: 20, first: 12, second: 12 },
    medium: { add: 100, first: 12, second: 100 },
    hard: { add: 300, first: 20, second: 200 },
  };
  const within = (value, max) => value >= 2 && value <= max;
  for (const [difficulty, range] of Object.entries(bounds)) {
    for (const operation of ['addition', 'subtraction', 'multiplication', 'division']) {
      const settings = { arithmetic: { operations: [operation], difficulty }, trig: { functions: [], difficulty: 'easy' } };
      for (let i = 0; i < 300; i++) {
        const question = makeQuestion(settings);
        const [left, , right] = question.text.split(' ');
        const a = Number(left), b = Number(right);
        if (operation === 'addition' || operation === 'subtraction') {
          assert.ok(within(a, range.add) && within(b, range.add), question.text);
          if (operation === 'subtraction') assert.ok(a >= b);
        } else if (operation === 'multiplication') {
          assert.ok(within(a, range.first) && within(b, range.second), question.text);
        } else {
          assert.equal(a % b, 0);
          const other = a / b;
          assert.ok((within(b, range.first) && within(other, range.second)) || (within(b, range.second) && within(other, range.first)), question.text);
        }
      }
    }
  }
});

test('safe expression parser accepts fractions, radicals, and pi', () => {
  assert.equal(parseAnswer(' 12 '), 12);
  assert.equal(parseAnswer('-2'), -2);
  assert.equal(parseAnswer('2.5'), 2.5);
  assert.equal(parseAnswer('2+2'), 4);
  assert.equal(parseAnswer('1/2'), .5);
  assert.equal(parseAnswer('sqrt(2)/2'), Math.sqrt(2) / 2);
  assert.equal(parseAnswer('pi'), Math.PI);
  assert.equal(parseAnswer('π/6'), Math.PI / 6);
  assert.equal(parseAnswer('1/sqrt(3)'), 1 / Math.sqrt(3));
  assert.equal(parseAnswer('sqrt(-1)'), null);
  assert.equal(parseAnswer('1/0'), null);
  assert.equal(parseAnswer('process.exit()'), null);
  assert.equal(parseAnswer('2pi'), null);
  assert.equal(answerMatches('sqrt(3)/3', 1 / Math.sqrt(3)), true);
  assert.equal(answerMatches('0.7071', Math.sqrt(2) / 2), true);
  assert.equal(answerMatches('0.7', Math.sqrt(2) / 2), false);
  assert.equal(answerMatches('13+7', 20, 'arithmetic'), false);
  assert.equal(answerMatches('20', 20, 'arithmetic'), true);
  assert.equal(answerMatches('sqrt(3)', Math.cos(Math.PI / 6) / Math.sin(Math.PI / 6), 'trig'), true);
});

test('settings require a question type and generate only selected topics', () => {
  assert.equal(normalizeSettings({ arithmetic: { operations: [], difficulty: 'easy' }, trig: { functions: [], difficulty: 'easy' } }), null);
  const trigOnly = normalizeSettings({ arithmetic: { operations: [], difficulty: 'easy' }, trig: { functions: ['sin', 'cos', 'tan', 'sec', 'csc', 'cot'], difficulty: 'hard' } });
  assert.ok(trigOnly);
  for (let i = 0; i < 500; i++) {
    const question = makeQuestion(trigOnly);
    assert.equal(question.topic, 'trig');
    assert.ok(Number.isFinite(question.answer));
    assert.match(question.text, /^(sin|cos|tan|sec|csc|cot)\(/);
  }
  const additionOnly = normalizeSettings({ arithmetic: { operations: ['addition'], difficulty: 'hard' }, trig: { functions: [], difficulty: 'easy' } });
  for (let i = 0; i < 100; i++) assert.match(makeQuestion(additionOnly).text, / \+ /);
});
