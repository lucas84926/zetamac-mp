import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuestion, makeFreshQuestion, parseAnswer, answerMatches, normalizeSettings, publicQuestion } from '../game.js';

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

test('custom arithmetic ranges are validated and used for every operation', () => {
  const base = { arithmetic: { operations: ['addition'], difficulty: 'custom', customRanges: { addition: [7, 7], subtraction: [8, 8], multiplicationFirst: [3, 3], multiplicationSecond: [5, 5], divisionFirst: [4, 4], divisionSecond: [6, 6] } }, trig: { functions: [], difficulty: 'easy' } };
  const expected = { addition: ['7 + 7', 14], subtraction: ['8 − 8', 0], multiplication: ['3 × 5', 15] };
  for (const operation of ['addition', 'subtraction', 'multiplication', 'division']) {
    const settings = normalizeSettings({ ...base, arithmetic: { ...base.arithmetic, operations: [operation] } });
    assert.ok(settings);
    for (let i = 0; i < 20; i++) {
      const question = makeQuestion(settings);
      if (operation === 'division') {
        assert.ok(['24 ÷ 4', '24 ÷ 6'].includes(question.text));
        assert.equal(question.answer, question.text === '24 ÷ 4' ? 6 : 4);
      } else assert.deepEqual([question.text, question.answer], expected[operation]);
    }
  }
  for (const customRanges of [
    { ...base.arithmetic.customRanges, addition: [8, 7] },
    { ...base.arithmetic.customRanges, multiplicationFirst: [0, 3] },
    { ...base.arithmetic.customRanges, divisionSecond: [1.5, 9] },
    { ...base.arithmetic.customRanges, subtraction: [0, 10001] },
    { addition: [1, 2], multiplicationFirst: [1, 2] },
  ]) assert.equal(normalizeSettings({ ...base, arithmetic: { ...base.arithmetic, customRanges } }), null);
  assert.equal(normalizeSettings({ ...base, arithmetic: { operations: ['addition'], difficulty: 'custom' } }), null);
});

test('fraction and decimal arithmetic use exact generated values and short typed answers', () => {
  const empty = { arithmetic: { operations: [], difficulty: 'easy' }, trig: { functions: [], difficulty: 'easy' } };
  for (const topic of ['fractions', 'decimals']) {
    assert.equal(normalizeSettings({ ...empty, [topic]: { types: ['power'], difficulty: 'easy' } }), null);
    assert.equal(normalizeSettings({ ...empty, [topic]: { types: ['addition'], difficulty: 'extreme' } }), null);
    for (const difficulty of ['easy', 'medium', 'hard']) {
      for (const type of ['addition', 'subtraction', 'multiplication', 'division']) {
        const settings = normalizeSettings({ ...empty, [topic]: { types: [type], difficulty } });
        assert.ok(settings);
        for (let i = 0; i < 40; i++) {
          const question = makeQuestion(settings);
          assert.equal(question.topic, topic);
          const { left, right } = question.math;
          const a = Array.isArray(left) ? left[0] / left[1] : Number(left);
          const b = Array.isArray(right) ? right[0] / right[1] : Number(right);
          const expected = type === 'addition' ? a + b : type === 'subtraction' ? a - b : type === 'multiplication' ? a * b : a / b;
          assert.ok(Math.abs(question.answer - expected) < 1e-9, question.text);
          assert.ok(answerMatches(question.answerLabel, question.answer, topic), question.text);
          assert.equal(publicQuestion(question, 0).answer, undefined);
        }
      }
    }
  }
  assert.equal(answerMatches('2/4', .5, 'fractions'), true);
  assert.equal(answerMatches('1/2+1/2', 1, 'fractions'), false);
  assert.equal(answerMatches('1+2', 3, 'decimals'), false);
});

test('differentiation questions have correct point derivatives', () => {
  const empty = { arithmetic: { operations: [], difficulty: 'easy' }, trig: { functions: [], difficulty: 'easy' } };
  assert.equal(normalizeSettings({ ...empty, differentiation: { types: ['implicit'], difficulty: 'easy' } }), null);
  for (const difficulty of ['easy', 'medium', 'hard']) {
    for (const type of ['polynomial', 'product', 'quotient', 'chain', 'trig', 'exponential', 'logarithm']) {
      const settings = normalizeSettings({ ...empty, differentiation: { types: [type], difficulty } });
      assert.ok(settings);
      for (let i = 0; i < 30; i++) {
        const question = makeQuestion(settings);
        const m = question.math;
        const point = m.point === 'π/2' ? Math.PI / 2 : m.point === 'π' ? Math.PI : Number(m.point);
        const f = x => m.type === 'polynomial' ? m.a * x ** m.n + m.b * x + m.c
          : m.type === 'product' ? (m.a * x + m.b) * (m.c * x + m.d)
          : m.type === 'quotient' ? (m.a * x + m.b) / (m.c * x + m.d)
          : m.type === 'chain' ? (m.a * x + m.b) ** m.n
          : m.type === 'trig' ? m.amplitude * Math[m.fn](m.frequency * x)
          : m.type === 'exponential' ? m.a * Math.exp(m.b * x) + m.c * x
          : m.a * Math.log(m.b * x + m.c);
        const numerical = (f(point + 1e-6) - f(point - 1e-6)) / 2e-6;
        assert.ok(Math.abs(question.answer - numerical) < 1e-3, question.text);
        assert.ok(Number.isInteger(question.answer));
        assert.equal(answerMatches(String(question.answer), question.answer, 'differentiation'), true);
        assert.equal(answerMatches(`${question.answer}+0`, question.answer, 'differentiation'), false);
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
  assert.equal(parseAnswer('30°'), 30);
  assert.equal(parseAnswer('1/sqrt(3)'), 1 / Math.sqrt(3));
  assert.equal(parseAnswer('sqrt(-1)'), null);
  assert.equal(parseAnswer('1/0'), null);
  assert.equal(parseAnswer('process.exit()'), null);
  assert.equal(parseAnswer('2pi'), 2 * Math.PI);
  assert.equal(parseAnswer('−π/6'), -Math.PI / 6);
  assert.equal(parseAnswer('2√3/3'), 2 * Math.sqrt(3) / 3);
  assert.equal(answerMatches('sqrt(3)/3', 1 / Math.sqrt(3)), true);
  assert.equal(answerMatches('0.7071', Math.sqrt(2) / 2), true);
  assert.equal(answerMatches('0.7', Math.sqrt(2) / 2), false);
  assert.equal(answerMatches('13+7', 20, 'arithmetic'), false);
  assert.equal(answerMatches('20', 20, 'arithmetic'), true);
  assert.equal(answerMatches('sqrt(3)', Math.cos(Math.PI / 6) / Math.sin(Math.PI / 6), 'trig'), true);
});

test('trig settings generate degrees, principal inverse values, and safe MCQ choices', () => {
  const empty = { arithmetic: { operations: [], difficulty: 'easy' }, integration: { types: [], difficulty: 'easy' } };
  assert.equal(normalizeSettings({ ...empty, trig: { functions: ['sin'], difficulty: 'easy', format: 'guess', unit: 'degrees' } }), null);
  assert.equal(normalizeSettings({ ...empty, trig: { functions: ['sin'], difficulty: 'easy', format: 'mcq', unit: 'gradians' } }), null);
  for (const unit of ['degrees', 'radians']) {
    for (const fn of ['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'asin', 'acos', 'atan']) {
      const settings = normalizeSettings({ ...empty, trig: { functions: [fn], difficulty: 'hard', format: 'mcq', unit } });
      for (let i = 0; i < 100; i++) {
        const question = makeQuestion(settings);
        const publicView = publicQuestion(question, i);
        assert.equal(question.topic, 'trig');
        assert.equal(question.choices.length, 4);
        assert.equal(new Set(question.choices).size, 4);
        assert.equal(question.choices[question.choiceIndex], question.answerLabel);
        assert.equal(publicView.answer, undefined);
        assert.equal(publicView.choiceIndex, undefined);
        assert.deepEqual(publicView.choices, question.choices);
        if (fn.startsWith('a')) {
          assert.ok(answerMatches(unit === 'degrees' ? String(question.answer) : question.answerLabel.replaceAll('−', '-'), question.answer, 'trig'));
          if (fn === 'asin' || fn === 'atan') assert.ok(Math.abs(question.answer) <= (unit === 'degrees' ? 90 : Math.PI / 2));
          if (fn === 'acos') assert.ok(question.answer >= 0 && question.answer <= (unit === 'degrees' ? 180 : Math.PI));
        } else assert.match(question.math.angle, unit === 'degrees' ? /°$/ : /^(?:0|.*π.*)$/);
      }
    }
  }
});

test('angle conversions use exact common angles in FRQ and MCQ', () => {
  const empty = { arithmetic: { operations: [], difficulty: 'easy' }, bases: { types: [], difficulty: 'easy' }, integration: { types: [], difficulty: 'easy' } };
  for (const difficulty of ['easy', 'medium', 'hard']) for (const fn of ['degreesToRadians', 'radiansToDegrees']) for (const format of ['frq', 'mcq']) {
    const settings = normalizeSettings({ ...empty, trig: { functions: [fn], difficulty, format, unit: 'radians' } });
    for (let i = 0; i < 80; i++) {
      const question = makeQuestion(settings);
      assert.equal(question.math.kind, 'angleConversion');
      assert.equal(question.topic, 'trig');
      const input = question.math.input;
      const expected = fn === 'degreesToRadians' ? Number(input.slice(0, -1)) * Math.PI / 180 : parseAnswer(input) * 180 / Math.PI;
      assert.ok(Math.abs(question.answer - expected) < 1e-8, question.text);
      assert.ok(answerMatches(question.answerLabel, question.answer, 'trig'));
      if (format === 'mcq') {
        assert.equal(question.choices.length, 4);
        assert.equal(new Set(question.choices).size, 4);
        assert.equal(question.choices[question.choiceIndex], question.answerLabel);
      } else assert.equal(question.choices, undefined);
      assert.equal(publicQuestion(question, i).answer, undefined);
    }
  }
});

test('base conversions, base arithmetic, and modulo have independently checked answers', () => {
  const empty = { arithmetic: { operations: [], difficulty: 'easy' }, trig: { functions: [], difficulty: 'easy' }, integration: { types: [], difficulty: 'easy' } };
  assert.equal(normalizeSettings({ ...empty, bases: { types: [], difficulty: 'easy' } }), null);
  assert.equal(normalizeSettings({ ...empty, bases: { types: ['power'], difficulty: 'easy' } }), null);
  assert.equal(normalizeSettings({ ...empty, bases: { types: ['conversion'], difficulty: 'extreme' } }), null);
  for (const difficulty of ['easy', 'medium', 'hard']) for (const type of ['conversion', 'addition', 'subtraction', 'multiplication', 'division', 'modulo']) {
    const settings = normalizeSettings({ ...empty, bases: { types: [type], difficulty } });
    assert.ok(settings);
    for (let i = 0; i < 150; i++) {
      const question = makeQuestion(settings);
      assert.equal(question.topic, 'bases');
      const math = question.math;
      let expected;
      if (type === 'conversion') expected = parseInt(math.source, math.base).toString(math.targetBase).toUpperCase();
      else if (type === 'modulo') expected = String(math.dividend % math.modulus);
      else {
        const left = parseInt(math.left, math.base), right = parseInt(math.right, math.base);
        const value = math.symbol === '+' ? left + right : math.symbol === '−' ? left - right : math.symbol === '×' ? left * right : left / right;
        assert.ok(Number.isInteger(value) && value >= 0, question.text);
        expected = value.toString(math.base).toUpperCase();
        assert.notEqual(math.base, 10);
      }
      assert.equal(question.answer, expected, question.text);
      assert.equal(answerMatches(expected.toLowerCase(), question.answer, 'bases'), true);
      assert.equal(answerMatches(`00${expected}`, question.answer, 'bases'), true);
      assert.equal(answerMatches(`${expected}+0`, question.answer, 'bases'), false);
      assert.equal(publicQuestion(question, i).answer, undefined);
    }
  }
});

test('advanced integral templates have independently checked short answers', () => {
  const base = { arithmetic: { operations: [], difficulty: 'easy' }, trig: { functions: [], difficulty: 'easy' } };
  const bound = value => ({ '−π/4': -Math.PI / 4, '3π/4': 3 * Math.PI / 4, 'ln 2': Math.log(2), e: Math.E })[value] ?? (/^π\/(\d+)$/.test(value) ? Math.PI / Number(value.slice(2)) : Number(value));
  const trigValue = (fn, x) => ({ sin: Math.sin(x), cos: Math.cos(x), tan: Math.tan(x), cot: 1 / Math.tan(x), sec: 1 / Math.cos(x), csc: 1 / Math.sin(x) })[fn];
  const integrand = (math, x) => {
    if (math.kind === 'substitution') {
      if (math.variant === 'power') return math.outerPower * math.power * math.k * x ** (math.power - 1) * (x ** math.power + math.offset) ** (math.outerPower - 1);
      if (math.variant === 'affine') return math.outerPower * math.slope * math.k * (math.slope * x + math.offset) ** (math.outerPower - 1);
      if (math.variant === 'trigPower') {
        const angle = math.frequency * x;
        return math.frequency * math.power * math.k * (math.fn === 'sin' ? Math.cos(angle) * Math.sin(angle) ** (math.power - 1) : Math.sin(angle) * Math.cos(angle) ** (math.power - 1));
      }
      if (math.variant === 'trigComposite') return math.frequency * math.power * math.k * Math.cos(math.frequency * x) * (1 + Math.sin(math.frequency * x)) ** (math.power - 1);
      if (math.variant === 'trigShifted') return math.frequency * math.power * 2 ** math.power * math.k * Math.cos(math.frequency * x + Math.PI / 6) * Math.sin(math.frequency * x + Math.PI / 6) ** (math.power - 1);
      return math.power * math.k * Math.exp(x) * (Math.exp(x) + 1) ** (math.power - 1);
    }
    if (math.kind === 'parts') return math.variant === 'logarithm' ? math.k * Math.log(x) : math.k * x * Math.exp(x);
    if (math.kind === 'trig') return math.scale / (math.overPi ? Math.PI : 1) * math.terms.reduce((sum, term) => sum + term.coefficient * term.factors.reduce((product, [fn, power]) => product * trigValue(fn, x) ** power, 1), 0);
    if (math.kind === 'partialFractions') return math.k + (math.profile === 1 ? (3 * x - 1) / ((x + 1) * (3 * x + 1)) : (4 * x - 2) / ((x + 1) * (4 * x + 1)));
    return 4 * math.k / (Math.PI * (1 + x * x));
  };
  const simpson = (fn, a, b) => {
    const n = 600, step = (b - a) / n;
    let total = fn(a) + fn(b);
    for (let i = 1; i < n; i++) total += (i % 2 ? 4 : 2) * fn(a + i * step);
    return total * step / 3;
  };
  const families = { easy: new Set(), medium: new Set(), hard: new Set() };
  const substitutionVariants = new Set(), errorRules = new Set(), partialProfiles = new Set();
  let scaledSin3Seen = false;
  for (const difficulty of ['easy', 'medium', 'hard']) {
    for (const type of ['substitution', 'parts', 'trig', 'partialFractions', 'numeric', 'inverseTrig']) {
      const settings = normalizeSettings({ ...base, integration: { types: [type], difficulty } });
      for (let i = 0; i < 120; i++) {
        const question = makeQuestion(settings), { math } = question;
        assert.equal(math.kind, type);
        assert.ok(Number.isInteger(question.answer) && question.answer >= 0 && question.answer <= 100, question.text);
        assert.ok(answerMatches(String(question.answer), question.answer, 'integration'));
        assert.equal(publicQuestion(question, i).answer, undefined);
        if (type === 'trig') {
          families[difficulty].add(math.family);
          assert.ok((difficulty === 'easy' ? [1, 3] : difficulty === 'medium' ? [1, 2, 3, 4] : [1, 2, 3, 4, 5, 6]).includes(math.family));
        }
        if (type === 'substitution') {
          if (difficulty === 'hard') substitutionVariants.add(math.variant);
          if (math.frequency === 3 && question.text.includes('sin(3x)')) scaledSin3Seen = true;
          if (difficulty === 'easy') assert.ok(['power', 'affine'].includes(math.variant));
          if (difficulty === 'medium') assert.ok(['power', 'affine', 'trigPower', 'trigComposite'].includes(math.variant));
          if (difficulty === 'hard' && ['power', 'affine'].includes(math.variant)) assert.equal(math.outerPower, 3);
          if (difficulty === 'hard' && ['trigComposite', 'trigShifted', 'exponential'].includes(math.variant)) assert.equal(math.power, 3);
        }
        if (type === 'partialFractions') {
          partialProfiles.add(math.profile);
          assert.ok(math.profile === 1 || math.profile === 2);
          assert.ok(!question.text.includes(')²'));
        }
        if (type === 'numeric') {
          errorRules.add(math.rule);
          const errorBound = math.K * (math.upper - math.lower) ** 3 / ((math.rule === 'trapezoid' ? 12 : 24) * math.intervals ** 2);
          assert.ok(Math.abs(question.answer - errorBound) < 1e-8, question.text);
          assert.ok(math.K >= (math.cubic ? 6 * math.a * math.upper : 2 * math.a));
        } else {
          const estimate = simpson(x => integrand(math, x), bound(math.lower), bound(math.upper));
          assert.ok(Math.abs(question.answer - estimate) < 1e-6, `${question.text}: expected ${estimate}, got ${question.answer}`);
        }
      }
    }
  }
  assert.deepEqual([...families.easy].sort(), [1, 3]);
  assert.deepEqual([...families.medium].sort(), [1, 2, 3, 4]);
  assert.deepEqual([...families.hard].sort(), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual([...substitutionVariants].sort(), ['affine', 'exponential', 'power', 'trigComposite', 'trigPower', 'trigShifted']);
  assert.equal(scaledSin3Seen, true);
  assert.deepEqual([...errorRules].sort(), ['midpoint', 'trapezoid']);
  assert.deepEqual([...partialProfiles].sort(), [1, 2]);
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

test('regex questions have nonempty whole-match spans and keep answers private', () => {
  for (const difficulty of ['easy', 'medium', 'hard']) {
    const settings = normalizeSettings({
      arithmetic: { operations: [], difficulty: 'easy' },
      trig: { functions: [], difficulty: 'easy' },
      regex: { enabled: true, difficulty },
    });
    assert.ok(settings);
    for (let i = 0; i < 600; i++) {
      const question = makeQuestion(settings);
      assert.equal(question.topic, 'regex');
      assert.match(question.text, /^[\x20-\x7e]+$/);
      assert.ok(question.answer.length >= 1 && question.answer.length <= 6);
      assert.deepEqual(question.answer, [...question.text.matchAll(new RegExp(question.pattern, 'g'))].map(match => [match.index, match.index + match[0].length]));
      assert.ok(question.answer.every(([start, end]) => end > start));
      assert.equal(publicQuestion(question, i).answer, undefined);
      assert.equal(publicQuestion(question, i).explanation, undefined);
      assert.ok(question.explanation.length > 20);
    }
  }
  assert.equal(normalizeSettings({ arithmetic: { operations: [], difficulty: 'easy' }, trig: { functions: [], difficulty: 'easy' }, regex: { enabled: true, difficulty: 'expert' } }), null);
});

test('medium and hard regex use distinct syntax and shared questions avoid recent repeats', () => {
  const patterns = {};
  for (const difficulty of ['easy', 'medium', 'hard']) {
    const settings = normalizeSettings({ arithmetic: { operations: [], difficulty: 'easy' }, trig: { functions: [], difficulty: 'easy' }, regex: { enabled: true, difficulty } });
    const history = [];
    patterns[difficulty] = new Set();
    for (let i = 0; i < 180; i++) {
      const question = makeFreshQuestion(settings, history);
      const key = `${question.pattern}:${question.text}`;
      assert.equal(history.slice(-12).some(previous => `${previous.pattern}:${previous.text}` === key), false);
      patterns[difficulty].add(question.pattern);
      history.push(question);
    }
  }
  assert.equal([...patterns.hard].some(pattern => pattern.includes('(?<=')), true);
  assert.equal([...patterns.hard].some(pattern => pattern.includes('\\1')), true);
  assert.equal([...patterns.hard].some(pattern => pattern.includes('(?!')), true);
  assert.equal([...patterns.medium].some(pattern => patterns.easy.has(pattern)), false);
  assert.equal([...patterns.hard].some(pattern => patterns.medium.has(pattern) || patterns.easy.has(pattern)), false);

  const groups = [
    { arithmetic: { operations: ['addition'], difficulty: 'easy' }, trig: { functions: [], difficulty: 'easy' } },
    { arithmetic: { operations: [], difficulty: 'easy' }, trig: { functions: ['sin'], difficulty: 'medium', format: 'mcq', unit: 'radians' } },
    { arithmetic: { operations: [], difficulty: 'easy' }, trig: { functions: [], difficulty: 'easy' }, bases: { types: ['conversion'], difficulty: 'medium' } },
    { arithmetic: { operations: [], difficulty: 'easy' }, trig: { functions: [], difficulty: 'easy' }, integration: { types: ['substitution'], difficulty: 'hard' } },
  ];
  for (const group of groups) {
    const settings = normalizeSettings(group);
    let previous = makeFreshQuestion(settings);
    for (let i = 0; i < 100; i++) {
      const next = makeFreshQuestion(settings, [previous]);
      assert.notEqual(`${next.topic}:${next.text}`, `${previous.topic}:${previous.text}`);
      previous = next;
    }
  }
});

test('hard regex favors advanced syntax', () => {
  const settings = normalizeSettings({ arithmetic: { operations: [], difficulty: 'easy' }, trig: { functions: [], difficulty: 'easy' }, regex: { enabled: true, difficulty: 'hard' } });
  let advanced = 0;
  for (let i = 0; i < 1000; i++) {
    const pattern = makeQuestion(settings).pattern;
    if (pattern.includes('(?<=') || pattern.includes('\\1') || pattern.includes('(?!') || pattern.includes('[^aeiou')) advanced++;
  }
  assert.ok(advanced >= 750, `expected at least 75% advanced patterns; saw ${advanced / 10}%`);
});

test('integration questions have correctly evaluated integer answers at every level', () => {
  for (const difficulty of ['easy', 'medium', 'hard']) {
    for (const type of ['constant', 'linear', 'quadratic']) {
      const settings = normalizeSettings({
        arithmetic: { operations: [], difficulty: 'easy' },
        trig: { functions: [], difficulty: 'easy' },
        integration: { types: [type], difficulty },
      });
      assert.ok(settings);
      for (let i = 0; i < 200; i++) {
        const question = makeQuestion(settings);
        const { lower, upper, integrand } = question.math;
        assert.equal(question.topic, 'integration');
        assert.ok(Number.isInteger(question.answer));
        assert.ok(question.answer >= 0 && question.answer <= 100);
        assert.ok(lower >= 0 && upper > lower && upper <= (difficulty === 'easy' ? 3 : difficulty === 'medium' ? 4 : 5));
        assert.equal(publicQuestion(question, i).answer, undefined);
        const coefficients = [0, 0, 0];
        for (const match of integrand.replaceAll('−', '-').matchAll(/([+-]?\s*\d*)(x²|x)?/g)) {
          if (!match[0].trim()) continue;
          const raw = match[1].replaceAll(' ', '');
          const coefficient = raw === '' || raw === '+' ? 1 : raw === '-' ? -1 : Number(raw);
          coefficients[match[2] === 'x²' ? 2 : match[2] === 'x' ? 1 : 0] = coefficient;
        }
        const integral = x => coefficients[2] * x ** 3 / 3 + coefficients[1] * x ** 2 / 2 + coefficients[0] * x;
        assert.equal(question.answer, integral(upper) - integral(lower), question.text);
        assert.equal(answerMatches(String(question.answer), question.answer, 'integration'), true);
        assert.equal(answerMatches('1+1', 2, 'integration'), false);
      }
    }
  }
});
