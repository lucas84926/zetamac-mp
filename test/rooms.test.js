import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
process.env.HOST_RECONNECT_GRACE_MS = '120';
const { route, sweepRooms } = await import('../server.js');

async function call(method, path, data) {
  const req = Readable.from(data === undefined ? [] : [JSON.stringify(data)]);
  req.method = method;
  req.url = path;
  const chunks = [];
  const res = {
    status: null,
    writeHead(status) { this.status = status; },
    write(chunk) { chunks.push(String(chunk)); },
    end(chunk = '') { chunks.push(String(chunk)); },
  };
  await route(req, res);
  return { status: res.status, value: JSON.parse(chunks.join('')) };
}
async function post(path, data, expected = 200) {
  const result = await call('POST', path, data);
  assert.equal(result.status, expected, JSON.stringify(result.value));
  return result.value;
}
async function get(path) {
  const result = await call('GET', path);
  assert.equal(result.status, 200);
  return result.value;
}
function solve(text) {
  const [left, sign, right] = text.split(' ');
  const a = Number(left), b = Number(right);
  return sign === '+' ? a + b : sign === '−' ? a - b : sign === '×' ? a * b : a / b;
}

test('analytics logs aggregate round events without player or room identifiers', async () => {
  const lines = [];
  const originalLog = console.log;
  console.log = line => { if (String(line).startsWith('ANALYTICS ')) lines.push(String(line)); else originalLog(line); };
  try {
    const solo = await post('/api/rooms', { name: 'AnalyticsPrivatePlayer', capacity: 1, duration: 30, practice: true, untimed: true }, 201);
    const soloPath = `/api/rooms/${solo.code}`;
    await post(`${soloPath}/start`, { token: solo.token });
    sweepRooms(Date.now() + 6_000);
    const live = await get(`${soloPath}?token=${solo.token}`);
    await post(`${soloPath}/answer`, { token: solo.token, roundId: live.roundId, index: live.question.index, answer: String(solve(live.question.text)) });
    await post(`${soloPath}/finish`, { token: solo.token });

    const group = await post('/api/rooms', { name: 'AnalyticsPrivateHost', capacity: 2, duration: 30 }, 201);
    const groupPath = `/api/rooms/${group.code}`;
    const guest = await post(`${groupPath}/join`, { name: 'AnalyticsPrivateGuest' }, 201);
    await post(`${groupPath}/start`, { token: group.token });
    sweepRooms(Date.now() + 6_000);
    const guestRound = await get(`${groupPath}?token=${guest.token}`);
    await post(`${groupPath}/answer`, { token: guest.token, roundId: guestRound.roundId, index: guestRound.question.index, answer: String(solve(guestRound.question.text)) });
    await post(`${groupPath}/leave`, { token: guest.token });
    await post(`${groupPath}/close`, { token: group.token });

    const events = lines.map(line => JSON.parse(line.slice('ANALYTICS '.length)));
    assert.deepEqual(events.map(item => item.event), ['round_started', 'round_completed', 'round_started', 'round_abandoned']);
    assert.deepEqual(events[0].topics, ['arithmetic']);
    assert.equal(events[1].questionsAnswered, 1);
    assert.equal(events[1].correct, 1);
    assert.deepEqual(events[1].answeredByTopic, { arithmetic: 1 });
    assert.equal(events[1].reason, 'manual');
    assert.equal(events[3].reason, 'host_ended');
    assert.equal(events[3].playersStarted, 2);
    assert.equal(events[3].playersRemaining, 1);
    assert.equal(events[3].questionsAnswered, 1);
    assert.deepEqual(events[3].answeredByTopic, { arithmetic: 1 });
    for (const secret of [solo.token, solo.code, group.token, group.code, guest.token, 'AnalyticsPrivatePlayer', 'AnalyticsPrivateHost', 'AnalyticsPrivateGuest']) assert.equal(lines.join('\n').includes(secret), false);
  } finally { console.log = originalLog; }
});

test('private solo practice supports untimed answers, question times, and manual results', async () => {
  const session = await post('/api/rooms', { name: 'Solo', capacity: 1, duration: 30, practice: true, untimed: true }, 201);
  const path = `/api/rooms/${session.code}`;
  assert.equal((await call('GET', path)).status, 403);
  await post(`${path}/join`, { name: 'Other' }, 403);
  const initial = await get(`${path}?token=${session.token}`);
  assert.equal(initial.room.practice, true);
  assert.equal(initial.room.untimed, true);
  assert.equal(initial.room.public, false);
  await post(`${path}/start`, { token: session.token });
  await post(`${path}/finish`, { token: session.token }, 409);
  await new Promise(resolve => setTimeout(resolve, 5100));
  const live = await get(`${path}?token=${session.token}`);
  assert.equal(live.room.status, 'playing');
  assert.equal(live.endsAt, null);
  await post(`${path}/answer`, { token: session.token, roundId: live.roundId, index: live.question.index, answer: String(solve(live.question.text)) });
  await post(`${path}/finish`, { token: session.token });
  const finished = await get(`${path}?token=${session.token}`);
  assert.equal(finished.room.status, 'results');
  assert.equal(finished.you.score, 1);
  assert.equal(finished.review[0].result, 'correct');
  assert.ok(finished.review[0].timeTakenSeconds >= 0);
  assert.ok(finished.endsAt >= finished.startsAt);
  await post(`${path}/finish`, { token: session.token }, 409);
});

test('timed solo practice can switch timer modes in settings', async () => {
  const session = await post('/api/rooms', { name: 'Solo', capacity: 1, duration: 60, practice: true, untimed: false }, 201);
  const path = `/api/rooms/${session.code}`;
  const original = await get(`${path}?token=${session.token}`);
  assert.equal(original.room.untimed, false);
  await post(`${path}/settings`, { token: session.token, name: 'Solo practice', capacity: 1, duration: 60, public: false, untimed: true, settings: original.settings });
  assert.equal((await get(`${path}?token=${session.token}`)).room.untimed, true);
  await post(`${path}/settings`, { token: session.token, name: 'Solo practice', capacity: 1, duration: 60, public: false, untimed: false, settings: original.settings });
  await post(`${path}/start`, { token: session.token });
  const ready = await get(`${path}?token=${session.token}`);
  assert.equal(ready.room.untimed, false);
  assert.equal(ready.endsAt - ready.startsAt, 60_000);
  assert.equal((await get('/api/rooms')).some(room => room.code === session.code), false);
});

async function events(path) {
  const req = Readable.from([]);
  req.method = 'GET';
  req.url = path;
  const res = new EventEmitter();
  res.messages = [];
  res.writeHead = status => { res.status = status; };
  res.write = value => { res.messages.push(String(value)); };
  await route(req, res);
  assert.equal(res.status, 200);
  return res;
}

test('two players share questions and advance independently', async () => {
  const host = await post('/api/rooms', { name: 'Alex', roomName: 'Practice', capacity: 10, duration: 30, public: true }, 201);
  const path = `/api/rooms/${host.code}`;
  const guest = await post(`${path}/join`, { name: 'Sam' }, 201);
  assert.equal((await get('/api/rooms')).some(r => r.code === host.code), true);
  await post(`${path}/start`, { token: guest.token }, 403);
  await post(`${path}/start`, { token: host.token });
  const ready = await get(`${path}?token=${host.token}`);
  assert.equal(ready.room.status, 'ready');
  assert.equal(ready.question, null);
  assert.equal(ready.review, null);
  assert.equal(ready.summary.questionStats, null);
  assert.equal(ready.endsAt - ready.startsAt, 30000);
  assert.deepEqual(ready.progress[0].points, [[0, 0]]);
  await post(`${path}/answer`, { token: host.token, roundId: ready.roundId, index: 0, answer: '1' }, 409);
  await post(`${path}/skip`, { token: host.token, roundId: ready.roundId, index: 0 }, 409);
  assert.equal((await get('/api/rooms')).find(r => r.code === host.code).status, 'ready');
  await new Promise(resolve => setTimeout(resolve, 5100));
  const a = await get(`${path}?token=${host.token}`);
  const b = await get(`${path}?token=${guest.token}`);
  assert.equal(a.question.text, b.question.text);
  assert.equal(a.review, null);
  assert.equal(a.room.status, 'playing');
  assert.equal((await get(path)).question, null);
  await post(`${path}/join`, { name: 'Late' }, 409);
  const wrong = String(solve(a.question.text) + 1);
  assert.deepEqual(await post(`${path}/answer`, { token: host.token, roundId: a.roundId, index: 0, answer: wrong }), { correct: false });
  assert.equal((await get(`${path}?token=${host.token}`)).question.index, 0);
  assert.deepEqual(await post(`${path}/answer`, { token: host.token, roundId: a.roundId, index: 0, answer: String(solve(a.question.text)) }), { correct: true });
  const advanced = await get(`${path}?token=${host.token}`);
  assert.equal(advanced.you.score, 1);
  assert.equal(advanced.you.streak, 1);
  assert.equal(advanced.question.index, 1);
  assert.notEqual(advanced.question.text, a.question.text);
  assert.equal((await get(`${path}?token=${guest.token}`)).question.index, 0);
  assert.equal(advanced.leaderboard[0].name, 'Alex');
  assert.equal(advanced.progress[0].points.length, 2);
  assert.equal(advanced.progress[0].points[1][1], 1);
  assert.ok(advanced.progress[0].points[1][0] >= 0 && advanced.progress[0].points[1][0] <= 30);
  assert.deepEqual(advanced.progress[1].points, [[0, 0]]);
  assert.equal((await get('/api/rooms')).find(r => r.code === host.code).status, 'playing');
  await post(`${path}/answer`, { token: host.token, roundId: a.roundId, index: 0, answer: String(solve(a.question.text)) }, 409);
  await post(`${path}/start`, { token: host.token }, 409);
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.deepEqual(await post(`${path}/answer`, { token: host.token, roundId: a.roundId, index: 1, answer: String(solve(advanced.question.text)) }), { correct: true });
  const afterSecond = await get(`${path}?token=${host.token}`);
  assert.notEqual(afterSecond.question.text, advanced.question.text);
  assert.equal(afterSecond.you.streak, 2);
  assert.equal(afterSecond.you.bestStreak, 2);
  assert.deepEqual(await post(`${path}/skip`, { token: guest.token, roundId: a.roundId, index: 0 }), { skipped: true, skipsRemaining: 1 });
  assert.equal((await get(`${path}?token=${guest.token}`)).question.index, 1);
  await post(`${path}/skip`, { token: guest.token, roundId: a.roundId, index: 0 }, 409);
  assert.deepEqual(await post(`${path}/skip`, { token: guest.token, roundId: a.roundId, index: 1 }), { skipped: true, skipsRemaining: 0 });
  await post(`${path}/skip`, { token: guest.token, roundId: a.roundId, index: 2 }, 409);
  assert.equal((await get(`${path}?token=${guest.token}`)).you.skipsRemaining, 0);
  assert.equal((await get(`${path}?token=${host.token}`)).you.skipsRemaining, 2);
  sweepRooms(Date.now() + 31_000);
  const finished = await get(`${path}?token=${host.token}`);
  assert.equal(finished.room.status, 'results');
  assert.equal(finished.question, null);
  assert.deepEqual(finished.summary.winners.map(player => player.name), ['Alex']);
  assert.equal(finished.summary.bestScore, 2);
  assert.equal(finished.summary.averageScore, 1);
  assert.equal(finished.summary.totalCorrect, 2);
  assert.equal(finished.review[0].result, 'correct');
  assert.equal(finished.review[0].correctAnswer, String(solve(a.question.text)));
  assert.equal(finished.review[0].selected, String(solve(a.question.text)));
  assert.equal(finished.review[1].result, 'correct');
  assert.equal(finished.review[2].result, 'unanswered');
  assert.equal(finished.review[0].timeTakenSeconds, afterSecond.progress[0].points[1][0]);
  assert.ok(Math.abs(finished.review[1].timeTakenSeconds - (afterSecond.progress[0].points[2][0] - afterSecond.progress[0].points[1][0])) < 1e-9);
  assert.ok(finished.review[2].timeTakenSeconds > 0);
  const guestFinished = await get(`${path}?token=${guest.token}`);
  assert.equal(guestFinished.review[0].result, 'skipped');
  assert.equal(guestFinished.review[0].selected, null);
  assert.equal(guestFinished.review[1].result, 'skipped');
  assert.equal(guestFinished.review[2].result, 'unanswered');
  assert.ok(guestFinished.review[2].timeTakenSeconds > 0);
  assert.equal(guestFinished.summary.yourBestStreak, 0);
  assert.equal(finished.summary.yourBestStreak, 2);
  assert.equal(finished.summary.roomBestStreak, 2);
  assert.ok([0, 1].includes(finished.summary.questionStats.slowest.index));
  assert.equal(finished.summary.questionStats.slowest.players, 2);
  assert.equal(finished.summary.questionStats.mostMissed, null);
  assert.equal((await get(path)).review, null);
  assert.ok(finished.summary.yourAverageSecondsPerCorrect >= 0);
  assert.equal((await get(path)).summary.yourAverageSecondsPerCorrect, null);
  assert.equal((await get(path)).summary.yourBestStreak, null);
});

test('host-only rooms keep the host in control without counting them as a player', async () => {
  const host = await post('/api/rooms', { name: 'Projector', roomName: 'Classroom', capacity: 2, duration: 30, public: true, hostOnly: true }, 201);
  const path = `/api/rooms/${host.code}`;
  let view = await get(`${path}?token=${host.token}`);
  assert.equal(view.room.players, 0);
  assert.equal(view.room.hostOnly, true);
  assert.equal(view.you.hostOnly, true);
  assert.equal(view.leaderboard.length, 0);
  assert.equal((await get('/api/rooms')).find(room => room.code === host.code).players, 0);
  await post(`${path}/start`, { token: host.token }, 409);
  await post(`${path}/join`, { name: 'Projector' }, 400);
  const guest = await post(`${path}/join`, { name: 'Student' }, 201);
  const hostStream = await events(`${path}/events?token=${host.token}`);
  assert.match(hostStream.messages.join(''), /"hostOnly":true/);
  await post(`${path}/start`, { token: host.token });
  assert.match(hostStream.messages.join(''), /"status":"ready"/);
  view = await get(`${path}?token=${host.token}`);
  assert.equal(view.room.players, 1);
  assert.equal(view.question, null);
  assert.equal(view.progress.length, 1);
  assert.deepEqual(view.leaderboard.map(player => player.name), ['Student']);
  const realNow = Date.now;
  try {
    Date.now = () => view.startsAt + 1;
    assert.equal((await get(`${path}?token=${host.token}`)).question, null);
    assert.ok((await get(`${path}?token=${guest.token}`)).question);
    await post(`${path}/answer`, { token: host.token, roundId: view.roundId, index: 0, answer: '1' }, 403);
  } finally { Date.now = realNow; }
  await post(`${path}/leave`, { token: guest.token });
  assert.equal((await get(`${path}?token=${host.token}`)).room.status, 'lobby');
  await post(`${path}/start`, { token: host.token }, 409);
  const replacement = await post(`${path}/join`, { name: 'Second student' }, 201);
  await post(`${path}/leave`, { token: host.token });
  hostStream.emit('close');
  const transferred = await get(`${path}?token=${replacement.token}`);
  assert.equal(transferred.hostId, transferred.you.id);
  assert.equal(transferred.room.players, 1);
  await post(`${path}/close`, { token: replacement.token });
});

test('a base-only room accepts a converted answer through the game API', async () => {
  const host = await post('/api/rooms', { name: 'Base host', capacity: 2, duration: 30 }, 201);
  const path = `/api/rooms/${host.code}`;
  await post(`${path}/settings`, { token: host.token, name: 'Base practice', capacity: 2, duration: 30, public: false, settings: {
    arithmetic: { operations: [], difficulty: 'easy' },
    trig: { functions: [], difficulty: 'easy' },
    bases: { types: ['conversion'], difficulty: 'medium' },
    integration: { types: [], difficulty: 'easy' },
  } });
  await post(`${path}/start`, { token: host.token });
  const ready = await get(`${path}?token=${host.token}`);
  const realNow = Date.now;
  let question;
  try {
    Date.now = () => ready.startsAt + 1000;
    question = (await get(`${path}?token=${host.token}`)).question;
    assert.equal(question.topic, 'bases');
    const expected = parseInt(question.math.source, question.math.base).toString(question.math.targetBase).toUpperCase();
    assert.deepEqual(await post(`${path}/answer`, { token: host.token, roundId: ready.roundId, index: 0, answer: expected.toLowerCase() }), { correct: true });
  } finally { Date.now = realNow; }
  assert.equal((await get(`${path}?token=${host.token}`)).you.score, 1);
  await post(`${path}/close`, { token: host.token });
});

test('regex-only rounds score selected spans once and reveal matches in review', async () => {
  const host = await post('/api/rooms', { name: 'Regex host', capacity: 2, duration: 30 }, 201);
  const path = `/api/rooms/${host.code}`;
  await post(`${path}/settings`, { token: host.token, name: 'Regex practice', capacity: 2, duration: 30, public: false, settings: {
    arithmetic: { operations: [], difficulty: 'easy' },
    trig: { functions: [], difficulty: 'easy' },
    regex: { enabled: true, difficulty: 'hard' },
  } });
  await post(`${path}/start`, { token: host.token });
  const ready = await get(`${path}?token=${host.token}`);
  const realNow = Date.now;
  try {
    Date.now = () => ready.startsAt + 1000;
    const first = (await get(`${path}?token=${host.token}`)).question;
    assert.equal(first.topic, 'regex');
    assert.equal(first.answer, undefined);
    assert.equal(first.explanation, undefined);
    assert.equal((await get(path)).question, null);
    await post(`${path}/answer`, { token: host.token, roundId: ready.roundId, index: 0, spans: [[-1, 3]] }, 400);
    await post(`${path}/answer`, { token: host.token, roundId: ready.roundId, index: 0, spans: [[0, 3], [2, 5]] }, 400);
    const correct = [...first.text.matchAll(new RegExp(first.pattern, 'g'))].map(match => [match.index, match.index + match[0].length]);
    assert.deepEqual(await post(`${path}/answer`, { token: host.token, roundId: ready.roundId, index: 0, spans: correct }), { correct: true });
    assert.equal((await get(`${path}?token=${host.token}`)).you.score, 1);
    await post(`${path}/answer`, { token: host.token, roundId: ready.roundId, index: 0, spans: correct }, 409);
    assert.deepEqual(await post(`${path}/answer`, { token: host.token, roundId: ready.roundId, index: 1, spans: [] }), { correct: false });
    assert.equal((await get(`${path}?token=${host.token}`)).question.index, 2);
    Date.now = () => ready.endsAt + 1;
    const finished = await get(`${path}?token=${host.token}`);
    assert.equal(finished.review[0].result, 'correct');
    assert.deepEqual(finished.review[0].selected, correct);
    assert.deepEqual(finished.review[0].correctAnswer, correct);
    assert.ok(finished.review[0].explanation.length > 20);
    assert.equal(finished.review[1].result, 'incorrect');
    assert.deepEqual(finished.review[1].selected, []);
    assert.equal((await get(path)).review, null);
  } finally { Date.now = realNow; }
  await post(`${path}/close`, { token: host.token });
});

test('trig MCQ choices are shared and one wrong choice skips without scoring', async () => {
  const host = await post('/api/rooms', { name: 'MCQ host', capacity: 2, duration: 30 }, 201);
  const path = `/api/rooms/${host.code}`;
  const guest = await post(`${path}/join`, { name: 'MCQ guest' }, 201);
  await post(`${path}/settings`, { token: host.token, name: 'Trig choices', capacity: 2, duration: 30, public: false, settings: {
    arithmetic: { operations: [], difficulty: 'easy' },
    trig: { functions: ['asin'], difficulty: 'easy', format: 'mcq', unit: 'degrees' },
    integration: { types: [], difficulty: 'easy' },
  } });
  await post(`${path}/start`, { token: host.token });
  await new Promise(resolve => setTimeout(resolve, 5100));
  const a = await get(`${path}?token=${host.token}`);
  const b = await get(`${path}?token=${guest.token}`);
  assert.equal(a.question.topic, 'trig');
  assert.equal(a.question.choices.length, 4);
  assert.deepEqual(a.question.choices, b.question.choices);
  assert.equal(a.question.answer, undefined);
  assert.equal(a.question.choiceIndex, undefined);
  const input = /^asin\((.+)\)$/.exec(a.question.text)[1];
  const correct = { '0': '0°', '1/2': '30°', '√2/2': '45°', '√3/2': '60°', '1': '90°' }[input];
  const correctIndex = a.question.choices.indexOf(correct);
  assert.ok(correctIndex >= 0);
  const wrongIndex = a.question.choices.findIndex((_, index) => index !== correctIndex);
  await post(`${path}/answer`, { token: host.token, roundId: a.roundId, index: 0, choice: 8 }, 400);
  assert.deepEqual(await post(`${path}/answer`, { token: host.token, roundId: a.roundId, index: 0, choice: wrongIndex }), { correct: false, skipped: true });
  const skipped = await get(`${path}?token=${host.token}`);
  assert.equal(skipped.you.score, 0);
  assert.equal(skipped.you.streak, 0);
  assert.equal(skipped.you.skipsRemaining, 2);
  assert.equal(skipped.question.index, 1);
  await post(`${path}/answer`, { token: host.token, roundId: a.roundId, index: 0, choice: correctIndex }, 409);
  assert.deepEqual(await post(`${path}/answer`, { token: guest.token, roundId: b.roundId, index: 0, choice: correctIndex }), { correct: true, skipped: false });
  assert.equal((await get(`${path}?token=${guest.token}`)).you.score, 1);
  assert.equal((await get(`${path}?token=${guest.token}`)).you.streak, 1);
  assert.deepEqual(await post(`${path}/skip`, { token: guest.token, roundId: b.roundId, index: 1 }), { skipped: true, skipsRemaining: 1 });
  assert.equal((await get(`${path}?token=${guest.token}`)).question.index, 2);
  assert.equal((await get(`${path}?token=${guest.token}`)).you.streak, 0);
  sweepRooms(Date.now() + 31_000);
  const hostReview = (await get(`${path}?token=${host.token}`)).review;
  const guestReview = (await get(`${path}?token=${guest.token}`)).review;
  assert.equal(hostReview[0].result, 'incorrect');
  assert.equal(hostReview[0].selected, a.question.choices[wrongIndex]);
  assert.equal(hostReview[0].correctAnswer, correct);
  assert.deepEqual(hostReview[0].choices, a.question.choices);
  assert.equal(guestReview[0].result, 'correct');
  assert.equal(guestReview[0].selected, correct);
  assert.equal(guestReview[1].result, 'skipped');
  assert.equal(guestReview[1].selected, null);
  const questionStats = (await get(`${path}?token=${host.token}`)).summary.questionStats;
  assert.equal(questionStats.mostMissed.index, 0);
  assert.equal(questionStats.mostMissed.missed, 1);
  assert.equal(questionStats.mostMissed.attempts, 2);
  assert.equal(questionStats.slowest.players, 2);
  assert.equal((await get(`${path}?token=${guest.token}`)).summary.yourBestStreak, 1);
  assert.equal((await get(path)).review, null);
  await post(`${path}/start`, { token: host.token });
  assert.equal((await get(`${path}?token=${host.token}`)).review, null);
  const nextRound = await get(`${path}?token=${host.token}`);
  const realNow = Date.now;
  try {
    Date.now = () => nextRound.startsAt + 1;
    assert.notEqual((await get(`${path}?token=${host.token}`)).question.text, a.question.text);
  } finally { Date.now = realNow; }
  assert.equal((await get(`${path}?token=${guest.token}`)).you.skipsRemaining, 2);
  assert.equal((await get(`${path}?token=${guest.token}`)).summary.questionStats, null);
  await post(`${path}/close`, { token: host.token });
});

test('a reconnecting room read settles an overdue round before returning a question', async () => {
  const player = await post('/api/rooms', { name: 'Morgan', capacity: 2, duration: 30 }, 201);
  const path = `/api/rooms/${player.code}`;
  await post(`${path}/start`, { token: player.token });
  const realNow = Date.now;
  let result;
  try {
    const afterDeadline = realNow() + 36_000;
    Date.now = () => afterDeadline;
    result = await get(`${path}?token=${player.token}`);
  } finally { Date.now = realNow; }
  assert.equal(result.room.status, 'results');
  assert.equal(result.question, null);
  assert.equal(result.summary.averageScore, 0);
  assert.deepEqual(result.summary.winners, []);
});

test('host keeps control through a reload, then transfers after the grace period', async () => {
  const host = await post('/api/rooms', { name: 'Mia', capacity: 2, duration: 30 }, 201);
  const path = `/api/rooms/${host.code}`;
  const guest = await post(`${path}/join`, { name: 'Noah' }, 201);
  const hostStream = await events(`${path}/events?token=${host.token}`);
  const guestStream = await events(`${path}/events?token=${guest.token}`);
  const spectatorStream = await events(`${path}/events`);
  let reconnectedHost = null;
  try {
    await post(`${path}/start`, { token: host.token });
    assert.match(hostStream.messages.join(''), /"status":"ready"/);
    assert.match(guestStream.messages.join(''), /"startsAt":\d+/);
    assert.match(spectatorStream.messages.join(''), /"question":null/);
    hostStream.emit('close');
    const duringGrace = await get(`${path}?token=${host.token}`);
    assert.equal(duringGrace.hostId, duringGrace.you.id);
    reconnectedHost = await events(`${path}/events?token=${host.token}`);
    await new Promise(resolve => setTimeout(resolve, 150));
    const afterReconnect = await get(`${path}?token=${host.token}`);
    assert.equal(afterReconnect.hostId, afterReconnect.you.id);
    reconnectedHost.emit('close');
    await new Promise(resolve => setTimeout(resolve, 150));
    const room = await get(`${path}?token=${guest.token}`);
    assert.equal(room.hostId, room.you.id);
  } finally {
    hostStream.emit('close'); reconnectedHost?.emit('close'); guestStream.emit('close'); spectatorStream.emit('close');
  }
});

test('host can configure topics and end a room', async () => {
  const host = await post('/api/rooms', { name: 'Taylor', capacity: 5, duration: 30, public: true }, 201);
  const path = `/api/rooms/${host.code}`;
  const guest = await post(`${path}/join`, { name: 'Jordan' }, 201);
  const payload = {
    token: host.token, name: 'Trig practice', capacity: 5, duration: 60, public: true,
    settings: { arithmetic: { operations: [], difficulty: 'medium' }, trig: { functions: ['sin', 'cos'], difficulty: 'easy' } },
  };
  await post(`${path}/settings`, { ...payload, token: guest.token }, 403);
  await post(`${path}/settings`, { ...payload, settings: { arithmetic: { operations: [], difficulty: 'easy' }, trig: { functions: [], difficulty: 'easy' } } }, 400);
  await post(`${path}/settings`, payload);
  const configured = await get(`${path}?token=${host.token}`);
  assert.equal(configured.room.name, 'Trig practice');
  assert.equal(configured.room.duration, 60);
  assert.deepEqual(configured.settings.trig.functions, ['sin', 'cos']);
  assert.equal(configured.settings.skipLimit, 2);
  await post(`${path}/settings`, { ...payload, settings: { ...payload.settings, skipLimit: -1 } }, 400);
  await post(`${path}/settings`, { ...payload, settings: { ...payload.settings, skipLimit: 11 } }, 400);
  await post(`${path}/settings`, { ...payload, settings: { ...payload.settings, skipLimit: 0 } });
  assert.equal((await get(`${path}?token=${host.token}`)).settings.skipLimit, 0);
  await post(`${path}/settings`, { ...payload, settings: {
    arithmetic: { operations: [], difficulty: 'medium' },
    trig: { functions: [], difficulty: 'easy' },
    integration: { types: ['constant', 'linear', 'quadratic'], difficulty: 'hard' },
  } });
  assert.deepEqual((await get(`${path}?token=${host.token}`)).settings.integration, { types: ['constant', 'linear', 'quadratic'], difficulty: 'hard' });
  await post(`${path}/settings`, { ...payload, settings: {
    arithmetic: { operations: [], difficulty: 'easy' },
    trig: { functions: [], difficulty: 'easy' },
    fractions: { types: ['addition'], difficulty: 'medium' },
    decimals: { types: ['division'], difficulty: 'hard' },
    differentiation: { types: ['chain', 'trig'], difficulty: 'hard' },
  } });
  const newTopics = (await get(`${path}?token=${host.token}`)).settings;
  assert.deepEqual(newTopics.fractions, { types: ['addition'], difficulty: 'medium' });
  assert.deepEqual(newTopics.decimals, { types: ['division'], difficulty: 'hard' });
  assert.deepEqual(newTopics.differentiation, { types: ['chain', 'trig'], difficulty: 'hard' });
  for (const duration of [180, 300, 600]) {
    await post(`${path}/settings`, { ...payload, duration });
    assert.equal((await get(`${path}?token=${host.token}`)).room.duration, duration);
  }
  await post(`${path}/settings`, { ...payload, duration: 0 }, 400);
  await post(`${path}/start`, { token: host.token });
  await post(`${path}/settings`, payload, 409);
  await post(`${path}/close`, { token: guest.token }, 403);
  await post(`${path}/close`, { token: host.token });
  assert.equal((await get(path)).room.status, 'closed');
  assert.equal((await get('/api/rooms')).some(room => room.code === host.code), false);

  const second = await post('/api/rooms', { name: 'Lee', capacity: 2, duration: 30, public: true }, 201);
  const secondPath = `/api/rooms/${second.code}`;
  const secondGuest = await post(`${secondPath}/join`, { name: 'Pat' }, 201);
  const leavingStream = await events(`${secondPath}/events?token=${second.token}`);
  await post(`${secondPath}/leave`, { token: second.token });
  assert.match(leavingStream.messages.join(''), /"type":"removed"/);
  leavingStream.emit('close');
  const afterHostLeaves = await get(`${secondPath}?token=${secondGuest.token}`);
  assert.equal(afterHostLeaves.hostId, afterHostLeaves.you.id);
  await post(`${secondPath}/leave`, { token: secondGuest.token });
  assert.equal((await get(`/api/rooms/${second.code}`)).room.status, 'closed');
  assert.equal((await get('/api/rooms')).some(room => room.code === second.code), false);
});

test('idle and empty rooms expire even with spectator or player connections', async () => {
  const idle = await post('/api/rooms', { name: 'Idle host', capacity: 2, duration: 30, public: true }, 201);
  const idlePath = `/api/rooms/${idle.code}`;
  const playerStream = await events(`${idlePath}/events?token=${idle.token}`);
  try {
    sweepRooms(Date.now() + 15 * 60_000 + 1);
    assert.equal((await get(idlePath)).room.status, 'closed');
  } finally { playerStream.emit('close'); }

  const empty = await post('/api/rooms', { name: 'Gone host', capacity: 2, duration: 30 }, 201);
  const emptyPath = `/api/rooms/${empty.code}`;
  const spectatorStream = await events(`${emptyPath}/events`);
  try {
    sweepRooms(Date.now() + 2 * 60_000 + 1);
    assert.equal((await get(emptyPath)).room.status, 'closed');
  } finally { spectatorStream.emit('close'); }
});
