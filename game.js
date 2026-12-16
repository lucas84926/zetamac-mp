import { randomInt } from 'node:crypto';

export const arithmeticOperations = ['addition', 'subtraction', 'multiplication', 'division'];
export const trigFunctions = ['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'asin', 'acos', 'atan', 'degreesToRadians', 'radiansToDegrees'];
export const baseTypes = ['conversion', 'addition', 'subtraction', 'multiplication', 'division', 'modulo'];
export const integrationTypes = ['constant', 'linear', 'quadratic', 'substitution', 'parts', 'trig', 'partialFractions', 'numeric', 'inverseTrig'];
export const fractionTypes = ['addition', 'subtraction', 'multiplication', 'division'];
export const decimalTypes = ['addition', 'subtraction', 'multiplication', 'division'];
export const differentiationTypes = ['polynomial', 'product', 'quotient', 'chain', 'trig', 'exponential', 'logarithm'];
export const regexDifficulties = ['easy', 'medium', 'hard'];
export const difficulties = ['easy', 'medium', 'hard'];
export const defaultCustomRanges = { addition: [2, 100], subtraction: [2, 100], multiplicationFirst: [2, 12], multiplicationSecond: [2, 100], divisionFirst: [2, 12], divisionSecond: [2, 100] };
export const defaultSettings = {
  skipLimit: 2,
  arithmetic: { operations: [...arithmeticOperations], difficulty: 'medium', customRanges: structuredClone(defaultCustomRanges) },
  trig: { functions: [], difficulty: 'easy', format: 'mcq', unit: 'radians' },
  bases: { types: [], difficulty: 'easy' },
  integration: { types: [], difficulty: 'easy' },
  fractions: { types: [], difficulty: 'easy' },
  decimals: { types: [], difficulty: 'easy' },
  differentiation: { types: [], difficulty: 'easy' },
  regex: { enabled: false, difficulty: 'easy' },
};

export function normalizeSettings(value) {
  if (!value || typeof value !== 'object') return null;
  const skipLimit = value.skipLimit ?? 2;
  if (!Number.isInteger(skipLimit) || skipLimit < 0 || skipLimit > 10) return null;
  const arithmetic = value.arithmetic;
  const trig = value.trig;
  const bases = value.bases ?? { types: [], difficulty: 'easy' };
  const integration = value.integration ?? { types: [], difficulty: 'easy' };
  const fractions = value.fractions ?? { types: [], difficulty: 'easy' };
  const decimals = value.decimals ?? { types: [], difficulty: 'easy' };
  const differentiation = value.differentiation ?? { types: [], difficulty: 'easy' };
  const regex = value.regex ?? { enabled: false, difficulty: 'easy' };
  if (!arithmetic || !trig || !bases || !Array.isArray(arithmetic.operations) || !Array.isArray(trig.functions) || !Array.isArray(bases.types) || !Array.isArray(integration.types) || !Array.isArray(fractions.types) || !Array.isArray(decimals.types) || !Array.isArray(differentiation.types)) return null;
  if (![...difficulties, 'custom'].includes(arithmetic.difficulty) || ![trig, bases, integration, fractions, decimals, differentiation].every(group => difficulties.includes(group.difficulty))) return null;
  if (typeof regex.enabled !== 'boolean' || !regexDifficulties.includes(regex.difficulty)) return null;
  const format = trig.format ?? 'frq', unit = trig.unit ?? 'radians';
  if (!['frq', 'mcq'].includes(format) || !['radians', 'degrees'].includes(unit)) return null;
  const operations = [...new Set(arithmetic.operations)];
  const functions = [...new Set(trig.functions)];
  const baseTopics = [...new Set(bases.types)];
  const types = [...new Set(integration.types)];
  const fractionTopics = [...new Set(fractions.types)];
  const decimalTopics = [...new Set(decimals.types)];
  const derivativeTopics = [...new Set(differentiation.types)];
  if (operations.some(item => !arithmeticOperations.includes(item)) || functions.some(item => !trigFunctions.includes(item)) || baseTopics.some(item => !baseTypes.includes(item)) || types.some(item => !integrationTypes.includes(item)) || fractionTopics.some(item => !fractionTypes.includes(item)) || decimalTopics.some(item => !decimalTypes.includes(item)) || derivativeTopics.some(item => !differentiationTypes.includes(item))) return null;
  if (!operations.length && !functions.length && !baseTopics.length && !types.length && !fractionTopics.length && !decimalTopics.length && !derivativeTopics.length && !regex.enabled) return null;
  if (arithmetic.difficulty === 'custom' && !arithmetic.customRanges) return null;
  const customRanges = arithmetic.customRanges ?? defaultCustomRanges;
  if (!customRanges || typeof customRanges !== 'object' || Array.isArray(customRanges)) return null;
  const rangeNames = Object.keys(defaultCustomRanges);
  if (Object.keys(customRanges).some(name => !rangeNames.includes(name))) return null;
  for (const name of rangeNames) {
    const pair = customRanges[name];
    const minimum = name === 'addition' || name === 'subtraction' ? 0 : 1;
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isInteger) || pair[0] < minimum || pair[1] > 10000 || pair[0] > pair[1]) return null;
  }
  return { skipLimit, arithmetic: { operations, difficulty: arithmetic.difficulty, customRanges: structuredClone(customRanges) }, trig: { functions, difficulty: trig.difficulty, format, unit }, bases: { types: baseTopics, difficulty: bases.difficulty }, integration: { types, difficulty: integration.difficulty }, fractions: { types: fractionTopics, difficulty: fractions.difficulty }, decimals: { types: decimalTopics, difficulty: decimals.difficulty }, differentiation: { types: derivativeTopics, difficulty: differentiation.difficulty }, regex: { enabled: regex.enabled, difficulty: regex.difficulty } };
}

const ranges = {
  easy: { addSubtract: [2, 20], multiplyFirst: [2, 12], multiplySecond: [2, 12] },
  medium: { addSubtract: [2, 100], multiplyFirst: [2, 12], multiplySecond: [2, 100] },
  hard: { addSubtract: [2, 300], multiplyFirst: [2, 20], multiplySecond: [2, 200] },
};
const between = ([min, max]) => randomInt(min, max + 1);

function arithmeticQuestion(operation, arithmetic) {
  const range = arithmetic.difficulty === 'custom' ? arithmetic.customRanges : ranges[arithmetic.difficulty];
  let a, b, answer, symbol;
  if (operation === 'addition') {
    a = between(range.addition ?? range.addSubtract); b = between(range.addition ?? range.addSubtract); answer = a + b; symbol = '+';
  } else if (operation === 'subtraction') {
    const first = between(range.subtraction ?? range.addSubtract), second = between(range.subtraction ?? range.addSubtract);
    a = Math.max(first, second); b = Math.min(first, second); answer = a - b; symbol = '−';
  } else if (operation === 'multiplication') {
    a = between(range.multiplicationFirst ?? range.multiplyFirst); b = between(range.multiplicationSecond ?? range.multiplySecond); answer = a * b; symbol = '×';
  } else {
    const first = between(range.divisionFirst ?? range.multiplyFirst), second = between(range.divisionSecond ?? range.multiplySecond);
    a = first * second;
    if (randomInt(2) === 0) { b = first; answer = second; }
    else { b = second; answer = first; }
    symbol = '÷';
  }
  return { text: `${a} ${symbol} ${b}`, answer, topic: 'arithmetic' };
}

const gcd = (a, b) => b ? gcd(b, a % b) : Math.abs(a);
const reducedFraction = (numerator, denominator) => {
  const divisor = gcd(numerator, denominator);
  return [numerator / divisor, denominator / divisor];
};
const fractionLabel = ([numerator, denominator]) => denominator === 1 ? String(numerator) : `${numerator}/${denominator}`;
function fractionQuestion(operation, difficulty) {
  const level = difficulties.indexOf(difficulty);
  const maxDenominator = [6, 9, 12][level];
  const makeOperand = () => {
    const denominator = randomInt(2, maxDenominator + 1);
    const numerator = randomInt(1, (level ? denominator + level * 2 : denominator - 1) + 1);
    return reducedFraction(level === 2 && randomInt(4) === 0 ? -numerator : numerator, denominator);
  };
  let left = makeOperand(), right = makeOperand();
  let [a, b] = left, [c, d] = right;
  if (operation === 'subtraction' && level === 0 && a / b < c / d) {
    [left, right] = [right, left];
    [[a, b], [c, d]] = [left, right];
  }
  const symbol = { addition: '+', subtraction: '−', multiplication: '×', division: '÷' }[operation];
  const numerator = operation === 'addition' ? a * d + c * b : operation === 'subtraction' ? a * d - c * b : operation === 'multiplication' ? a * c : a * d;
  const denominator = operation === 'addition' || operation === 'subtraction' ? b * d : operation === 'multiplication' ? b * d : b * c;
  const sign = Math.sign(denominator);
  const result = reducedFraction(numerator * sign, denominator * sign);
  return { text: `${fractionLabel(left)} ${symbol} ${fractionLabel(right)}`, math: { left, right, symbol }, answer: result[0] / result[1], answerLabel: fractionLabel(result), topic: 'fractions' };
}

const decimalLabel = (ticks, places) => {
  const scale = 10 ** places;
  const sign = ticks < 0 ? '−' : '';
  const whole = Math.floor(Math.abs(ticks) / scale);
  const decimal = String(Math.abs(ticks) % scale).padStart(places, '0').replace(/0+$/, '');
  return `${sign}${whole}${decimal ? `.${decimal}` : ''}`;
};
function decimalQuestion(operation, difficulty) {
  const level = difficulties.indexOf(difficulty);
  const places = operation === 'multiplication' || operation === 'division' ? level === 0 ? 1 : 2 : level + 1;
  const scale = 10 ** places;
  const symbol = { addition: '+', subtraction: '−', multiplication: '×', division: '÷' }[operation];
  let left, right, answerTicks, answerPlaces;
  if (operation === 'division') {
    const quotientTicks = randomInt(2, [41, 121, 251][level]);
    const divisorTicks = randomInt(2, [10, 21, 31][level]);
    left = decimalLabel(quotientTicks * divisorTicks, places + 1);
    right = decimalLabel(divisorTicks, 1);
    answerTicks = quotientTicks;
    answerPlaces = places;
  } else {
    let a = randomInt(1, [91, 501, 2001][level]);
    let b = randomInt(1, [91, 501, 2001][level]);
    if (operation === 'multiplication') { a = randomInt(1, [41, 201, 501][level]); b = randomInt(1, [41, 201, 501][level]); }
    if (operation === 'subtraction' && level === 0 && a < b) [a, b] = [b, a];
    left = decimalLabel(a, places);
    right = decimalLabel(b, places);
    answerTicks = operation === 'addition' ? a + b : operation === 'subtraction' ? a - b : a * b;
    answerPlaces = operation === 'multiplication' ? places * 2 : places;
  }
  const answerLabel = decimalLabel(answerTicks, answerPlaces);
  return { text: `${left} ${symbol} ${right}`, math: { left, right, symbol }, answer: answerTicks / 10 ** answerPlaces, answerLabel, topic: 'decimals' };
}

function differentiationQuestion(type, difficulty) {
  const level = difficulties.indexOf(difficulty);
  const point = level === 0 ? randomInt(0, 3) : randomInt(-2, 4);
  const coefficient = value => value === 1 ? '' : String(value);
  const linearText = (slope, intercept) => `${coefficient(slope)}x ${intercept < 0 ? '−' : '+'} ${Math.abs(intercept)}`;
  let math, answer, expression;
  if (type === 'polynomial') {
    const a = randomInt(1, level + 4), n = level + 2, b = randomInt(1, level + 5), c = randomInt(0, 7);
    math = { type, a, n, b, c, point };
    expression = `${coefficient(a)}x^${n} + ${coefficient(b)}x + ${c}`;
    answer = a * n * point ** (n - 1) + b;
  } else if (type === 'product') {
    const a = randomInt(1, level + 3), b = randomInt(1, 5), c = randomInt(1, level + 3), d = randomInt(1, 5);
    math = { type, a, b, c, d, point };
    expression = `(${linearText(a, b)})(${linearText(c, d)})`;
    answer = a * (c * point + d) + c * (a * point + b);
  } else if (type === 'quotient') {
    const a = randomInt(1, level + 4), c = randomInt(1, level + 3), q = randomInt(1, 5);
    const b = q - a * point, d = 1 - c * point;
    math = { type, a, b, c, d, point };
    expression = `(${linearText(a, b)})/(${linearText(c, d)})`;
    answer = a - q * c;
  } else if (type === 'chain') {
    const a = randomInt(1, level + 3), inner = randomInt(1, 4), n = level === 0 ? 2 : randomInt(2, level + 4);
    const b = inner - a * point;
    math = { type, a, b, n, point };
    expression = `(${linearText(a, b)})^${n}`;
    answer = n * a * inner ** (n - 1);
  } else if (type === 'trig') {
    const fn = randomInt(2) ? 'sin' : 'cos';
    const frequency = fn === 'cos' ? 2 * randomInt(0, level + 2) + 1 : randomInt(1, level + 3);
    const amplitude = randomInt(1, level + 5);
    const candidates = level === 0 ? ['0', 'π/2'] : ['0', 'π/2', 'π'];
    const valid = candidates.filter(value => Math.abs(fn === 'sin' ? Math.cos(frequency * (value === '0' ? 0 : value === 'π' ? Math.PI : Math.PI / 2)) : Math.sin(frequency * (value === '0' ? 0 : value === 'π' ? Math.PI : Math.PI / 2))) > .5);
    const at = valid[randomInt(valid.length)];
    const angle = at === '0' ? 0 : at === 'π' ? Math.PI : Math.PI / 2;
    math = { type, fn, frequency, amplitude, point: at };
    expression = `${coefficient(amplitude)}${fn}(${coefficient(frequency)}x)`;
    answer = Math.round((fn === 'sin' ? Math.cos(frequency * angle) : -Math.sin(frequency * angle)) * amplitude * frequency);
  } else if (type === 'exponential') {
    const a = randomInt(1, level + 5), b = randomInt(1, level + 4), c = randomInt(1, level + 4);
    math = { type, a, b, c, point: 0 };
    expression = `${coefficient(a)}e^(${coefficient(b)}x) + ${coefficient(c)}x`;
    answer = a * b + c;
  } else {
    const b = randomInt(1, level + 3), inside = randomInt(1, level + 2), a = inside * randomInt(1, level + 5);
    const c = inside - b * point;
    math = { type, a, b, c, point };
    expression = `${coefficient(a)}ln(${linearText(b, c)})`;
    answer = a * b / inside;
  }
  return { text: `f(x) = ${expression}; find f′(${math.point})`, math, answer, topic: 'differentiation' };
}

const angles = {
  easy: [['0', 0], ['π/6', 1 / 6], ['π/4', 1 / 4], ['π/3', 1 / 3], ['π/2', 1 / 2]],
  medium: [['0', 0], ['π/6', 1 / 6], ['π/4', 1 / 4], ['π/3', 1 / 3], ['π/2', 1 / 2], ['2π/3', 2 / 3], ['3π/4', 3 / 4], ['5π/6', 5 / 6], ['π', 1], ['7π/6', 7 / 6], ['5π/4', 5 / 4], ['4π/3', 4 / 3], ['3π/2', 3 / 2], ['5π/3', 5 / 3], ['7π/4', 7 / 4], ['11π/6', 11 / 6]],
  hard: [['−π/6', -1 / 6], ['−π/4', -1 / 4], ['−π/3', -1 / 3], ['−π/2', -1 / 2], ['−2π/3', -2 / 3], ['−3π/4', -3 / 4], ['−5π/6', -5 / 6], ['−π', -1], ['13π/6', 13 / 6], ['9π/4', 9 / 4], ['7π/3', 7 / 3], ['5π/2', 5 / 2], ['8π/3', 8 / 3], ['11π/4', 11 / 4], ['17π/6', 17 / 6]],
};

const trigValues = [
  ['0', 0], ['1/2', .5], ['√2/2', Math.SQRT1_2], ['√3/2', Math.sqrt(3) / 2],
  ['1', 1], ['√3/3', 1 / Math.sqrt(3)], ['√3', Math.sqrt(3)], ['√2', Math.SQRT2],
  ['2', 2], ['2√3/3', 2 / Math.sqrt(3)],
].flatMap(([label, value]) => value === 0 ? [[label, value]] : [[label, value], [`−${label}`, -value]]);
const close = (a, b) => Math.abs(a - b) < 1e-8;
const valueLabel = value => trigValues.find(([, candidate]) => close(candidate, value))?.[0];
const angleLabel = (label, multiple, unit) => unit === 'degrees' ? `${Math.round(multiple * 180)}°` : label;
function trigValue(fn, multiple) {
  const sine = Math.sin(multiple * Math.PI), cosine = Math.cos(multiple * Math.PI);
  const denominator = fn === 'tan' || fn === 'sec' ? cosine : fn === 'cot' || fn === 'csc' ? sine : 1;
  if (Math.abs(denominator) < 1e-9) return null;
  const value = fn === 'sin' || fn === 'csc' ? sine : fn === 'cos' || fn === 'sec' ? cosine : sine / cosine;
  return fn === 'sec' || fn === 'csc' ? 1 / value : fn === 'cot' ? cosine / sine : Math.abs(value) < 1e-9 ? 0 : value;
}
function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
function trigQuestion(fn, difficulty, format = 'frq', unit = 'radians') {
  if (fn === 'degreesToRadians' || fn === 'radiansToDegrees') return angleConversionQuestion(fn, difficulty, format);
  const inverse = fn.startsWith('a');
  const base = inverse ? fn.slice(1) : fn;
  const pool = difficulty === 'easy' ? angles.easy : difficulty === 'medium' ? angles.medium : [...angles.medium, ...angles.hard];
  const candidates = pool.map(([label, multiple]) => {
    if (inverse && (base === 'sin' && Math.abs(multiple) > .5 || base === 'cos' && (multiple < 0 || multiple > 1) || base === 'tan' && Math.abs(multiple) >= .5)) return null;
    const value = trigValue(base, multiple);
    if (value === null) return null;
    const displayedAngle = angleLabel(label, multiple, unit);
    const input = inverse ? valueLabel(value) : displayedAngle;
    if (!input) return null;
    const answer = inverse ? unit === 'degrees' ? Math.round(multiple * 180) : multiple * Math.PI : value;
    return { text: `${fn}(${input})`, math: { fn, angle: input }, answer, answerLabel: inverse ? displayedAngle : valueLabel(value), topic: 'trig' };
  }).filter(Boolean);
  const question = { ...candidates[randomInt(candidates.length)] };
  if (format === 'mcq') {
    const alternatives = inverse
      ? candidates.map(item => [item.answerLabel, item.answer])
      : trigValues.filter(([, value]) => base === 'sin' || base === 'cos' ? Math.abs(value) <= 1 : base === 'sec' || base === 'csc' ? Math.abs(value) >= 1 : true);
    const unique = alternatives.filter(([label, value]) => label !== question.answerLabel && !close(value, question.answer));
    const choices = shuffle([[question.answerLabel, question.answer], ...shuffle(unique).slice(0, 3)]);
    question.choices = choices.map(([label]) => label);
    question.choiceIndex = choices.findIndex(([, value]) => close(value, question.answer));
  }
  return question;
}

function angleConversionQuestion(type, difficulty, format) {
  const pool = difficulty === 'easy' ? angles.easy : difficulty === 'medium' ? angles.medium : [...angles.medium, ...angles.hard];
  const toRadians = type === 'degreesToRadians';
  const candidates = pool.map(([radians, multiple]) => {
    const degrees = `${Math.round(multiple * 180)}°`;
    return {
      text: `${toRadians ? degrees : radians} → ${toRadians ? 'radians' : 'degrees'}`,
      math: { kind: 'angleConversion', input: toRadians ? degrees : radians, outputUnit: toRadians ? 'rad' : 'deg' },
      answer: toRadians ? multiple * Math.PI : Math.round(multiple * 180),
      answerLabel: toRadians ? radians : degrees,
      topic: 'trig',
    };
  });
  const question = { ...candidates[randomInt(candidates.length)] };
  if (format === 'mcq') {
    question.choices = shuffle([question.answerLabel, ...shuffle(candidates.filter(item => item.answerLabel !== question.answerLabel)).slice(0, 3).map(item => item.answerLabel)]);
    question.choiceIndex = question.choices.indexOf(question.answerLabel);
  }
  return question;
}

const baseProfiles = {
  easy: { bases: [2, 8, 10], max: 31, factor: 7, modulus: 9, dividend: 60 },
  medium: { bases: [2, 8, 10, 16], max: 127, factor: 15, modulus: 16, dividend: 250 },
  hard: { bases: [2, 3, 5, 8, 10, 12, 16], max: 255, factor: 25, modulus: 31, dividend: 1000 },
};
const baseDigits = (value, base) => value.toString(base).toUpperCase();
function baseQuestion(type, difficulty) {
  const profile = baseProfiles[difficulty];
  if (type === 'modulo') {
    const modulus = randomInt(2, profile.modulus + 1);
    const dividend = randomInt(modulus, profile.dividend + 1);
    const answer = String(dividend % modulus);
    return { text: `${dividend} mod ${modulus}`, math: { kind: 'modulo', dividend, modulus }, answer, topic: 'bases' };
  }
  const pool = type === 'conversion' ? profile.bases : profile.bases.filter(base => base !== 10);
  const base = pool[randomInt(pool.length)];
  if (type === 'conversion') {
    const targets = pool.filter(value => value !== base);
    const targetBase = targets[randomInt(targets.length)];
    const value = randomInt(1, profile.max + 1);
    const source = baseDigits(value, base), answer = baseDigits(value, targetBase);
    return { text: `${source} (base ${base}) → base ${targetBase}`, math: { kind: 'conversion', source, base, targetBase }, answer, topic: 'bases' };
  }
  const limit = type === 'multiplication' || type === 'division' ? profile.factor : profile.max;
  const first = randomInt(1, limit + 1), second = randomInt(1, limit + 1);
  let left = first, right = second, result, symbol;
  if (type === 'addition') { result = first + second; symbol = '+'; }
  else if (type === 'subtraction') { left = Math.max(first, second); right = Math.min(first, second); result = left - right; symbol = '−'; }
  else if (type === 'multiplication') { result = first * second; symbol = '×'; }
  else { left = first * second; right = randomInt(2) ? first : second; result = left / right; symbol = '÷'; }
  const leftDigits = baseDigits(left, base), rightDigits = baseDigits(right, base), answer = baseDigits(result, base);
  return { text: `${leftDigits} ${symbol} ${rightDigits} (base ${base})`, math: { kind: 'operation', base, left: leftDigits, right: rightDigits, symbol }, answer, topic: 'bases' };
}

function integrationQuestion(type, difficulty) {
  if (!['constant', 'linear', 'quadratic'].includes(type)) return advancedIntegrationQuestion(type, difficulty);
  let question;
  do {
    const maxUpper = difficulty === 'easy' ? 3 : difficulty === 'medium' ? 4 : 5;
    const lower = difficulty === 'easy' ? 0 : randomInt(difficulty === 'medium' ? 2 : 4);
    const upper = randomInt(lower + 1, maxUpper + 1);
    const magnitude = difficulty === 'hard' ? 4 : 3;
    const coefficient = () => randomInt(1, magnitude + 1) * (difficulty === 'hard' && randomInt(4) === 0 ? -1 : 1);
    const c = coefficient();
    const b = type === 'constant' ? 0 : coefficient();
    const a = type === 'quadratic' ? coefficient() : 0;
    // The integrand is the derivative of ax³ + bx² + cx, so every answer is exact.
    const terms = [[3 * a, 'x²'], [2 * b, 'x'], [c, '']].filter(([value, variable]) => value && (type !== 'constant' || !variable));
    const integrand = terms.map(([value, variable], index) => `${index ? value < 0 ? ' − ' : ' + ' : value < 0 ? '−' : ''}${Math.abs(value) === 1 && variable ? '' : Math.abs(value)}${variable}`).join('');
    const antiderivative = x => a * x ** 3 + b * x ** 2 + c * x;
    question = { text: `∫_${lower}^${upper} ${integrand} dx`, math: { lower, upper, integrand }, answer: antiderivative(upper) - antiderivative(lower), topic: 'integration' };
  } while (question.answer < 0 || question.answer > 100);
  return question;
}

function trigPowerQuestion(difficulty, k) {
  const choose = items => items[randomInt(items.length)];
  const family = choose(difficulty === 'easy' ? [1, 3] : difficulty === 'medium' ? [1, 2, 3, 4] : [1, 2, 3, 4, 5, 6]);
  let lower = 0, upper = 'π/2', scale, overPi = false, terms, answer;
  if (family === 1) {
    const fn = choose(['sin', 'cos']), power = choose([3, 5]);
    scale = (power === 3 ? 3 : 15) * k;
    terms = [{ coefficient: 1, factors: [[fn, power]] }];
    answer = (power === 3 ? 2 : 8) * k;
  } else if (family === 2) {
    const fn = choose(['sin', 'cos']), power = choose([2, 4]);
    scale = (power === 2 ? 4 : 16) * k; overPi = true;
    terms = [{ coefficient: 1, factors: [[fn, power]] }];
    answer = (power === 2 ? 1 : 3) * k;
  } else if (family === 3) {
    const oddFn = choose(['sin', 'cos']);
    const oddPower = choose([1, 3]);
    scale = (oddPower === 1 ? 3 : 15) * k;
    terms = [{ coefficient: 1, factors: [[oddFn, oddPower], [oddFn === 'sin' ? 'cos' : 'sin', 2]] }];
    answer = (oddPower === 1 ? 1 : 2) * k;
  } else if (family === 4) {
    const secondPower = choose([2, 4]);
    scale = (secondPower === 2 ? 16 : 32) * k; overPi = true;
    terms = [{ coefficient: 1, factors: [['sin', 2], ['cos', secondPower]] }];
    answer = k;
  } else if (family === 5) {
    const fn = choose(['tan', 'cot']);
    const high = choose([3, 5]);
    if (randomInt(3) === 0) {
      if (fn === 'tan') { lower = '−π/4'; upper = 'π/4'; }
      else { lower = 'π/4'; upper = '3π/4'; }
      scale = k;
      terms = [{ coefficient: 1, factors: [[fn, high]] }];
      answer = 0;
    } else {
      if (fn === 'tan') upper = 'π/4';
      else { lower = 'π/4'; upper = 'π/2'; }
      scale = (high === 3 ? 2 : 4) * k;
      terms = high === 3
        ? [{ coefficient: 1, factors: [[fn, 3]] }, { coefficient: 1, factors: [[fn, 1]] }]
        : [{ coefficient: 1, factors: [[fn, 5]] }, { coefficient: 2, factors: [[fn, 3]] }, { coefficient: 1, factors: [[fn, 1]] }];
      answer = (high === 3 ? 1 : 3) * k;
    }
  } else {
    const fn = choose(['tan', 'cot']), companion = fn === 'tan' ? 'sec' : 'csc';
    if (fn === 'tan') upper = 'π/4';
    else { lower = 'π/4'; upper = 'π/2'; }
    const m = choose([1, 2]), n = choose([2, 4]);
    scale = (n === 2 ? m + 1 : m === 1 ? 4 : 15) * k;
    terms = [{ coefficient: 1, factors: [[fn, m], [companion, n]] }];
    answer = (n === 2 ? 1 : m === 1 ? 3 : 8) * k;
  }
  const powers = terms.map(term => `${term.coefficient === 1 ? '' : term.coefficient}${term.factors.map(([fn, power]) => `${fn}${power === 1 ? '' : `^${power}`}(x)`).join('')}`).join(' + ');
  const integrand = `${overPi ? `${scale}/π` : scale}${terms.length > 1 ? `(${powers})` : powers}`;
  return { text: `∫_${lower}^${upper} ${integrand} dx`, math: { kind: 'trig', family, lower, upper, scale, overPi, terms }, answer, topic: 'integration' };
}

function numericErrorQuestion(difficulty, k) {
  const cubic = difficulty === 'hard' && randomInt(3) === 0;
  const upper = cubic ? 2 : difficulty === 'easy' ? 2 : [1, 2, 3, 4][randomInt(difficulty === 'medium' ? 3 : 4)];
  const intervals = cubic ? 2 : upper;
  const a = cubic ? k : 12 * k / upper;
  const b = randomInt(0, 4), c = randomInt(0, 5);
  const K = cubic ? 12 * a : 2 * a;
  const rule = randomInt(2) ? 'trapezoid' : 'midpoint';
  const answer = rule === 'trapezoid' ? 2 * k : k;
  const functionText = `${a}x${cubic ? '³' : '²'}${b ? ` + ${b === 1 ? '' : b}x` : ''}${c ? ` + ${c}` : ''}`;
  return { text: `${rule} error bound for f(x)=${functionText} on [0,${upper}], n=${intervals}, K=${K}`, math: { kind: 'numeric', lower: 0, upper, intervals, rule, a, b, c, cubic, K }, answer, topic: 'integration' };
}

function substitutionQuestion(difficulty, k) {
  const pools = {
    easy: ['power', 'affine'],
    medium: ['power', 'affine', 'trigPower', 'trigComposite'],
    hard: ['power', 'affine', 'trigPower', 'trigComposite', 'trigShifted', 'exponential'],
  };
  const choose = values => values[randomInt(values.length)];
  const variant = choose(pools[difficulty]);
  let lower = 0, upper = 1, integrand, answer;
  const math = { kind: 'substitution', variant, k };
  if (variant === 'power') {
    const candidates = [];
    for (const power of [2, 3]) for (const offset of difficulty === 'easy' ? [1] : [1, 2]) {
      for (const outerPower of difficulty === 'easy' ? [2] : difficulty === 'hard' ? [3] : [2, 3]) for (const end of [1, 2]) {
        const value = k * ((end ** power + offset) ** outerPower - offset ** outerPower);
        if (value <= 100) candidates.push({ power, offset, outerPower, end, value });
      }
    }
    const selected = choose(candidates);
    ({ power: math.power, offset: math.offset, outerPower: math.outerPower, end: upper, value: answer } = selected);
    const inner = `x^${math.power} + ${math.offset}`;
    integrand = `${math.outerPower * math.power * k}x${math.power === 2 ? '' : '^2'}(${inner})${math.outerPower === 2 ? '' : '^2'}`;
  } else if (variant === 'affine') {
    const candidates = [];
    for (const slope of difficulty === 'easy' ? [1] : [2, 3]) for (const offset of difficulty === 'easy' ? [1] : [1, 2]) {
      for (const outerPower of difficulty === 'hard' ? [3] : [2, 3]) for (const end of difficulty === 'easy' ? [1] : [1, 2]) {
        const value = k * ((slope * end + offset) ** outerPower - offset ** outerPower);
        if (value <= 100) candidates.push({ slope, offset, outerPower, end, value });
      }
    }
    const selected = choose(candidates);
    ({ slope: math.slope, offset: math.offset, outerPower: math.outerPower, end: upper, value: answer } = selected);
    integrand = `${math.outerPower * math.slope * k}(${math.slope === 1 ? '' : math.slope}x + ${math.offset})${math.outerPower === 2 ? '' : '^2'}`;
  } else if (variant === 'trigPower') {
    const frequency = choose(difficulty === 'medium' ? [2, 3] : [2, 3, 4]);
    const power = choose(difficulty === 'medium' ? [2, 3] : [3, 4, 5]);
    const fn = choose(['sin', 'cos']);
    upper = `π/${2 * frequency}`;
    integrand = `${frequency * power * k}${fn === 'sin' ? 'cos' : 'sin'}(${frequency}x)${fn}${power === 2 ? '' : `^${power - 1}`}(${frequency}x)`;
    answer = k;
    Object.assign(math, { frequency, power, fn });
  } else if (variant === 'trigComposite') {
    const frequency = choose(difficulty === 'medium' ? [2, 3] : [2, 3, 4]);
    const power = difficulty === 'hard' ? 3 : choose([2, 3]);
    upper = `π/${2 * frequency}`;
    integrand = `${frequency * power * k}cos(${frequency}x)(1 + sin(${frequency}x))${power === 2 ? '' : '^2'}`;
    answer = k * (2 ** power - 1);
    Object.assign(math, { frequency, power });
  } else if (variant === 'trigShifted') {
    const frequency = choose([2, 3]);
    const power = 3;
    const factor = 2 ** power;
    upper = `π/${3 * frequency}`;
    integrand = `${frequency * power * factor * k}cos(${frequency}x + π/6)sin${power === 2 ? '' : `^${power - 1}`}(${frequency}x + π/6)`;
    answer = k * (factor - 1);
    Object.assign(math, { frequency, power });
  } else {
    const power = 3;
    upper = 'ln 2';
    integrand = `${power * k}e^x(e^x + 1)${power === 2 ? '' : '^2'}`;
    answer = k * (3 ** power - 2 ** power);
    math.power = power;
  }
  return { text: `∫_${lower}^${upper} ${integrand} dx`, math: { lower, upper, ...math }, answer, topic: 'integration' };
}

function advancedIntegrationQuestion(type, difficulty) {
  const k = type === 'substitution' && difficulty === 'hard' ? randomInt(1, 4) : randomInt(1, 5);
  const coefficient = value => value === 1 ? '' : value;
  let lower = 0, upper = 1, integrand, answer, math = { kind: type, k };
  if (type === 'substitution') {
    return substitutionQuestion(difficulty, k);
  } else if (type === 'parts') {
    const variant = randomInt(2) ? 'exponential' : 'logarithm';
    if (variant === 'logarithm') { lower = 1; upper = 'e'; }
    integrand = variant === 'exponential' ? `${coefficient(k)}xeˣ` : `${coefficient(k)}ln(x)`;
    answer = k;
    math.variant = variant;
  } else if (type === 'trig') {
    return trigPowerQuestion(difficulty, k);
  } else if (type === 'partialFractions') {
    const profile = difficulty === 'easy' ? 1 : randomInt(1, 3);
    upper = profile;
    integrand = profile === 1 ? `${k} + (3x − 1)/((x + 1)(3x + 1))` : `${k} + (4x − 2)/((x + 1)(4x + 1))`;
    answer = k * upper;
    math.profile = profile;
  } else if (type === 'numeric') {
    return numericErrorQuestion(difficulty, k);
  } else {
    integrand = `${4 * k}/(π(1 + x²))`;
    answer = k;
  }
  return { text: `∫_${lower}^${upper} ${integrand} dx`, math: { lower, upper, ...math }, answer, topic: 'integration' };
}

const regexFamilies = [
  { level: 'easy', pattern: String.raw`\b\w+ing\b`, explanation: 'Find whole words ending in “ing”. Word boundaries keep neighboring letters out.', hits: ['singing', 'running', 'hiking', 'drawing', 'reading', 'coding', 'walking', 'thinking'], misses: ['wind', 'safe', 'river', 'quiet', 'cloud', 'stone', 'paper', 'field'] },
  { level: 'easy', pattern: String.raw`\b\d{2}\b`, explanation: 'Find whole two-digit numbers. A single digit or part of a longer number does not count.', hits: ['12', '24', '37', '48', '63', '75', '86', '91'], misses: ['4', '7', '105', '204', '8', '300', '6', '101'] },
  { level: 'easy', pattern: String.raw`\b[A-Z][a-z]+\b`, explanation: 'Find words with one uppercase letter followed by lowercase letters. The first word of the sentence can count.', hits: ['Mira', 'Avery', 'Lena', 'Nora', 'Felix', 'Robin', 'Sofia', 'Lucas'], misses: ['river', 'garden', 'quiet', 'D7', 'wind', 'paper', 'NASA', 'cloud'] },
  { level: 'medium', pattern: String.raw`\b(?:cat|dog|fox)s?\b`, explanation: 'Match cat, dog, or fox, optionally followed by “s”. The whole word must fit.', hits: ['cat', 'dogs', 'fox', 'cats', 'dog'], misses: ['cattle', 'dogma', 'foxglove', 'bird', 'horse', 'dogged', 'catalog', 'mouse'] },
  { level: 'medium', pattern: String.raw`\b[a-z]{4}\b`, explanation: 'Match whole lowercase words of exactly four letters.', hits: ['wind', 'safe', 'moon', 'tree', 'lamp', 'rain', 'book', 'blue'], misses: ['river', 'a', 'garden', 'quiet', 'stone', 'cloud', 'field', 'sun'] },
  { level: 'medium', pattern: String.raw`\b(?:pre|post)[a-z]+\b`, explanation: 'Match whole lowercase words beginning with pre or post and followed by at least one letter.', hits: ['preview', 'preheat', 'prepare', 'postpone', 'postcard', 'postscript'], misses: ['station', 'moment', 'pencil', 'garden', 'river', 'paper', 'cloud', 'wind'] },
  { level: 'medium', pattern: String.raw`\b[A-Z]{2}\d{2}\b`, explanation: 'Match a whole code with two uppercase letters and exactly two digits.', hits: ['AB12', 'CS42', 'AI24', 'ZX90', 'LM38', 'UV57', 'QR16', 'NO64'], misses: ['A12', 'ABC12', 'AB123', 'cs42', 'book', 'wind', 'AI2', 'LM9'] },
  { level: 'hard', pattern: String.raw`\b(?:re|un)\w+\b`, explanation: 'Match whole words beginning with re or un, followed by one or more word characters.', hits: ['redo', 'unfold', 'rewrite', 'unlock', 'replay', 'unpack', 'recheck', 'untie'], misses: ['garden', 'river', 'quiet', 'stone', 'paper', 'cloud', 'field', 'wind'] },
  { level: 'hard', pattern: String.raw`\b\w+(?=,)`, explanation: 'The lookahead requires a comma immediately after the word, but the comma is outside the match.', hits: ['cloud,', 'river,', 'stone,', 'paper,', 'wind,', 'garden,', 'field,', 'moon,'], misses: ['garden', 'quiet', 'book', 'window', 'lamp', 'safe', 'tree', 'blue'] },
  { level: 'hard', weight: 4, pattern: String.raw`\b([a-z]+)\s+\1\b`, explanation: 'The capture group stores a lowercase word; the backreference matches that same word again after whitespace.', hits: ['echo echo', 'blue blue', 'wind wind', 'rain rain', 'tree tree', 'book book'], misses: ['echo blue', 'wind rain', 'blue tree', 'book wind', 'quiet', 'stone', 'paper', 'cloud'] },
  { level: 'hard', weight: 4, pattern: String.raw`(?<=#)[A-F0-9]{2}\b`, explanation: 'The lookbehind requires a # before two hexadecimal characters. The # itself is not part of the match.', hits: ['#A2', '#F9', '#0C', '#D4', '#3B', '#E7'], misses: ['#G2', 'A2', '#A22', '#5', 'river', 'paper', 'cloud', 'wind'] },
  { level: 'hard', weight: 3, pattern: String.raw`\b(?!un)[a-z]{4}\b`, explanation: 'The negative lookahead excludes four-letter lowercase words that begin with un.', hits: ['wind', 'rain', 'book', 'tree', 'lamp', 'safe'], misses: ['undo', 'unit', 'river', 'cloud', 'stone', 'paper', 'garden', 'quiet'] },
  { level: 'hard', weight: 3, pattern: String.raw`\b[^aeiou\W]{3,}\b`, explanation: 'The negated class excludes lowercase vowels and non-word characters. In these passages, vowel-free words can match.', hits: ['rhythm', 'crypt', 'glyph', 'sylph', 'myrrh', 'lynx'], misses: ['river', 'quiet', 'stone', 'paper', 'cloud', 'garden', 'field', 'wind'] },
];
const regexFrames = [
  words => `The note listed ${words.join(', ')}.`,
  words => `On the board: ${words.join(' / ')}.`,
  words => `The message read ${words.join(' ')}.`,
  words => `Inside the box were ${words.join(', ')}.`,
  words => `At noon, they found ${words.join(' / ')}.`,
];
function regexQuestion(difficulty) {
  const allowed = regexFamilies.filter(family => family.level === difficulty);
  const totalWeight = allowed.reduce((sum, family) => sum + (family.weight ?? 1), 0);
  for (let attempt = 0; attempt < 30; attempt++) {
    let roll = randomInt(totalWeight);
    const family = allowed.find(item => (roll -= (item.weight ?? 1)) < 0);
    const hits = shuffle([...family.hits]).slice(0, 2 + randomInt(2));
    const misses = shuffle([...family.misses]).slice(0, 3 + randomInt(2));
    const words = shuffle([...hits, ...misses]);
    const text = family.pattern.includes('(?=,)') ? `The message read ${words.join(' ')}.` : regexFrames[randomInt(regexFrames.length)](words);
    const answer = [...text.matchAll(new RegExp(family.pattern, 'g'))].map(match => [match.index, match.index + match[0].length]);
    if (answer.length >= 1 && answer.length <= 6 && answer.every(([start, end]) => end > start)) {
      return { topic: 'regex', text, pattern: family.pattern, explanation: family.explanation, answer };
    }
  }
  throw new Error('Could not generate a regex question.');
}

export function makeQuestion(settings = defaultSettings) {
  const choices = [
    ...settings.arithmetic.operations.map(operation => ['arithmetic', operation]),
    ...settings.trig.functions.map(fn => ['trig', fn]),
    ...(settings.bases?.types ?? []).map(type => ['bases', type]),
    ...(settings.integration?.types ?? []).map(type => ['integration', type]),
    ...(settings.fractions?.types ?? []).map(type => ['fractions', type]),
    ...(settings.decimals?.types ?? []).map(type => ['decimals', type]),
    ...(settings.differentiation?.types ?? []).map(type => ['differentiation', type]),
    ...(settings.regex?.enabled ? [['regex', 'matches']] : []),
  ];
  const [topic, type] = choices[randomInt(choices.length)];
  if (topic === 'regex') return regexQuestion(settings.regex.difficulty);
  if (topic === 'trig') return trigQuestion(type, settings.trig.difficulty, settings.trig.format, settings.trig.unit);
  if (topic === 'bases') return baseQuestion(type, settings.bases.difficulty);
  if (topic === 'integration') return integrationQuestion(type, settings.integration.difficulty);
  if (topic === 'fractions') return fractionQuestion(type, settings.fractions.difficulty);
  if (topic === 'decimals') return decimalQuestion(type, settings.decimals.difficulty);
  if (topic === 'differentiation') return differentiationQuestion(type, settings.differentiation.difficulty);
  return arithmeticQuestion(type, settings.arithmetic);
}

const questionKey = question => `${question.topic}\u0000${question.pattern ?? ''}\u0000${question.text}`;
export function makeFreshQuestion(settings, history = []) {
  const recent = history.slice(-12).map(questionKey);
  const recentKeys = new Set(recent);
  const lastKey = recent.at(-1);
  let alternate = null;
  let question;
  for (let attempt = 0; attempt < 96; attempt++) {
    question = makeQuestion(settings);
    const key = questionKey(question);
    if (!recentKeys.has(key)) return question;
    if (key !== lastKey && !alternate) alternate = question;
  }
  // A tightly constrained custom range can have fewer than 12 distinct questions.
  return alternate ?? question;
}

export function publicQuestion(question, index) {
  return { text: question.text, math: question.math, choices: question.choices, pattern: question.pattern, topic: question.topic, index };
}

// A deliberately small arithmetic expression parser. It never evaluates JavaScript.
export function parseAnswer(value) {
  if (typeof value !== 'string' || value.length > 64) return null;
  const source = value.trim().toLowerCase().replace(/°$/, '').replaceAll('−', '-').replaceAll('π', 'pi').replaceAll('√', 'sqrt').replace(/(\d)(pi|sqrt)/g, '$1*$2').replace(/sqrt(\d+)(?![\d(])/g, 'sqrt($1)');
  if (!source || /[^\d.a-z+*/()\s-]/.test(source)) return null;
  const tokens = source.match(/sqrt|pi|(?:\d+\.?\d*|\.\d+)|[()+*/-]/g);
  if (!tokens || tokens.length > 60 || tokens.join('') !== source.replace(/\s/g, '')) return null;
  let index = 0, depth = 0;
  function factor() {
    if (++depth > 12) throw new Error('Too deep');
    let result;
    const next = tokens[index++];
    if (next === '+' || next === '-') result = (next === '-' ? -1 : 1) * factor();
    else if (next === '(') { result = expression(); if (tokens[index++] !== ')') throw new Error('Missing )'); }
    else if (next === 'sqrt') {
      if (tokens[index++] !== '(') throw new Error('Missing (');
      const inside = expression();
      if (tokens[index++] !== ')' || inside < 0) throw new Error('Invalid square root');
      result = Math.sqrt(inside);
    } else if (next === 'pi') result = Math.PI;
    else if (next !== undefined && /^(?:\d+\.?\d*|\.\d+)$/.test(next)) result = Number(next);
    else throw new Error('Invalid answer');
    depth--;
    return result;
  }
  function term() {
    let result = factor();
    while (tokens[index] === '*' || tokens[index] === '/') {
      const op = tokens[index++], right = factor();
      result = op === '*' ? result * right : result / right;
    }
    return result;
  }
  function expression() {
    let result = term();
    while (tokens[index] === '+' || tokens[index] === '-') {
      const op = tokens[index++], right = term();
      result = op === '+' ? result + right : result - right;
    }
    return result;
  }
  try {
    const result = expression();
    return index === tokens.length && Number.isFinite(result) && Math.abs(result) < 1e9 ? result : null;
  } catch { return null; }
}

export function answerMatches(input, expected, topic = 'trig') {
  if (topic === 'bases') return typeof input === 'string' && /^[0-9a-f]+$/i.test(input.trim()) && input.trim().replace(/^0+(?=[0-9a-f])/i, '').toUpperCase() === expected;
  if (topic === 'fractions' || topic === 'decimals') {
    if (typeof input !== 'string' || input.length > 64) return false;
    const source = input.trim().replaceAll('−', '-');
    const valid = topic === 'fractions' ? /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:\/\d+)?$/ : /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;
    if (!valid.test(source)) return false;
    const [numerator, denominator = '1'] = source.split('/');
    if (Number(denominator) === 0) return false;
    return Math.abs(Number(numerator) / Number(denominator) - expected) <= 1e-5 * Math.max(1, Math.abs(expected));
  }
  const value = topic === 'arithmetic' || topic === 'integration' || topic === 'differentiation'
    ? typeof input === 'string' && /^-?\d{1,9}$/.test(input.trim()) ? Number(input.trim()) : null
    : parseAnswer(input);
  return value !== null && Math.abs(value - expected) <= 1e-5 * Math.max(1, Math.abs(expected));
}
