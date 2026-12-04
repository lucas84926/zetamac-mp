import { randomInt } from 'node:crypto';

export const arithmeticOperations = ['addition', 'subtraction', 'multiplication', 'division'];
export const trigFunctions = ['sin', 'cos', 'tan', 'sec', 'csc', 'cot'];
export const difficulties = ['easy', 'medium', 'hard'];
export const defaultSettings = {
  arithmetic: { operations: [...arithmeticOperations], difficulty: 'medium' },
  trig: { functions: [], difficulty: 'easy' },
};

export function normalizeSettings(value) {
  if (!value || typeof value !== 'object') return null;
  const arithmetic = value.arithmetic;
  const trig = value.trig;
  if (!arithmetic || !trig || !Array.isArray(arithmetic.operations) || !Array.isArray(trig.functions)) return null;
  if (!difficulties.includes(arithmetic.difficulty) || !difficulties.includes(trig.difficulty)) return null;
  const operations = [...new Set(arithmetic.operations)];
  const functions = [...new Set(trig.functions)];
  if (operations.some(item => !arithmeticOperations.includes(item)) || functions.some(item => !trigFunctions.includes(item))) return null;
  if (!operations.length && !functions.length) return null;
  return { arithmetic: { operations, difficulty: arithmetic.difficulty }, trig: { functions, difficulty: trig.difficulty } };
}

const ranges = {
  easy: { addSubtract: [2, 20], multiplyFirst: [2, 12], multiplySecond: [2, 12] },
  medium: { addSubtract: [2, 100], multiplyFirst: [2, 12], multiplySecond: [2, 100] },
  hard: { addSubtract: [2, 300], multiplyFirst: [2, 20], multiplySecond: [2, 200] },
};
const between = ([min, max]) => randomInt(min, max + 1);

function arithmeticQuestion(operation, difficulty) {
  const range = ranges[difficulty];
  let a, b, answer, symbol;
  if (operation === 'addition') {
    a = between(range.addSubtract); b = between(range.addSubtract); answer = a + b; symbol = '+';
  } else if (operation === 'subtraction') {
    const first = between(range.addSubtract), second = between(range.addSubtract);
    a = Math.max(first, second); b = Math.min(first, second); answer = a - b; symbol = '−';
  } else if (operation === 'multiplication') {
    a = between(range.multiplyFirst); b = between(range.multiplySecond); answer = a * b; symbol = '×';
  } else {
    const first = between(range.multiplyFirst), second = between(range.multiplySecond);
    a = first * second;
    if (randomInt(2) === 0) { b = first; answer = second; }
    else { b = second; answer = first; }
    symbol = '÷';
  }
  return { text: `${a} ${symbol} ${b}`, answer, topic: 'arithmetic' };
}

const angles = {
  easy: [['0', 0], ['π/6', 1 / 6], ['π/4', 1 / 4], ['π/3', 1 / 3], ['π/2', 1 / 2]],
  medium: [['0', 0], ['π/6', 1 / 6], ['π/4', 1 / 4], ['π/3', 1 / 3], ['π/2', 1 / 2], ['2π/3', 2 / 3], ['3π/4', 3 / 4], ['5π/6', 5 / 6], ['π', 1], ['7π/6', 7 / 6], ['5π/4', 5 / 4], ['4π/3', 4 / 3], ['3π/2', 3 / 2], ['5π/3', 5 / 3], ['7π/4', 7 / 4], ['11π/6', 11 / 6]],
  hard: [['−π/6', -1 / 6], ['−π/4', -1 / 4], ['−π/3', -1 / 3], ['−π/2', -1 / 2], ['−2π/3', -2 / 3], ['−3π/4', -3 / 4], ['−5π/6', -5 / 6], ['−π', -1], ['13π/6', 13 / 6], ['9π/4', 9 / 4], ['7π/3', 7 / 3], ['5π/2', 5 / 2], ['8π/3', 8 / 3], ['11π/4', 11 / 4], ['17π/6', 17 / 6]],
};

function trigQuestion(fn, difficulty) {
  const pool = difficulty === 'hard' ? [...angles.medium, ...angles.hard] : angles[difficulty];
  const candidates = pool.map(([label, multiple]) => {
    const radians = multiple * Math.PI;
    const sine = Math.sin(radians), cosine = Math.cos(radians);
    const denominator = fn === 'tan' || fn === 'sec' ? cosine : fn === 'cot' || fn === 'csc' ? sine : 1;
    if (Math.abs(denominator) < 1e-9) return null;
    const value = fn === 'sin' ? sine : fn === 'cos' ? cosine : fn === 'tan' ? sine / cosine : fn === 'sec' ? 1 / cosine : fn === 'csc' ? 1 / sine : cosine / sine;
    return { text: `${fn}(${label})`, answer: Math.abs(value) < 1e-9 ? 0 : value, topic: 'trig' };
  }).filter(Boolean);
  return candidates[randomInt(candidates.length)];
}

export function makeQuestion(settings = defaultSettings) {
  const choices = [
    ...settings.arithmetic.operations.map(operation => ['arithmetic', operation]),
    ...settings.trig.functions.map(fn => ['trig', fn]),
  ];
  const [topic, type] = choices[randomInt(choices.length)];
  return topic === 'trig' ? trigQuestion(type, settings.trig.difficulty) : arithmeticQuestion(type, settings.arithmetic.difficulty);
}

export function publicQuestion(question, index) {
  return { text: question.text, topic: question.topic, index };
}

// A deliberately small arithmetic expression parser. It never evaluates JavaScript.
export function parseAnswer(value) {
  if (typeof value !== 'string' || value.length > 64) return null;
  const source = value.trim().toLowerCase().replaceAll('π', 'pi').replaceAll('√', 'sqrt');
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
  const value = topic === 'arithmetic'
    ? typeof input === 'string' && /^-?\d{1,9}$/.test(input.trim()) ? Number(input.trim()) : null
    : parseAnswer(input);
  return value !== null && Math.abs(value - expected) <= 1e-5 * Math.max(1, Math.abs(expected));
}
