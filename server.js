import http from 'node:http';
import { randomBytes, randomInt } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { makeQuestion, answerMatches, defaultSettings, normalizeSettings, publicQuestion } from './game.js';

const root = dirname(fileURLToPath(import.meta.url));
const packageVersion = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).version;
const rooms = new Map();
const MAX_ROOMS = 200;
const MAX_PLAYERS = 30;
const READY_MS = 5000;
const HOST_RECONNECT_GRACE_MS = Math.max(0, Number(process.env.HOST_RECONNECT_GRACE_MS ?? 20_000));
const EMPTY_ROOM_GRACE_MS = 2 * 60_000;
const ROOM_IDLE_MS = 15 * 60_000;
const durations = new Set([30, 60, 90, 120, 180, 300, 600]);
const assets = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/favicon.svg': ['favicon.svg', 'image/svg+xml'],
  '/fonts/STIXTwoMath-Regular.woff2': ['fonts/STIXTwoMath-Regular.woff2', 'font/woff2'],
};
const siteFiles = ['server.js', 'game.js', 'package.json', 'public/index.html', 'public/app.js', 'public/styles.css', 'public/favicon.svg', 'public/fonts/STIXTwoMath-Regular.woff2'];

async function siteModified() {
  const times = await Promise.all(siteFiles.map(async file => (await stat(join(root, file))).mtimeMs));
  const date = new Date(Math.max(...times));
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', year: 'numeric', month: 'long', day: 'numeric',
  }).formatToParts(date);
  const numericParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const part = type => parts.find(item => item.type === type).value;
  const numericPart = type => numericParts.find(item => item.type === type).value;
  return {
    date: `${numericPart('year')}-${numericPart('month')}-${numericPart('day')}`,
    label: `${part('month')} ${part('day')}, ${part('year')}`,
    http: date.toUTCString(),
  };
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
function fail(res, status, message) { json(res, status, { error: message }); }
function code() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let value;
  do { value = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join(''); }
  while (rooms.has(value));
  return value;
}
function token() { return randomBytes(24).toString('base64url'); }
function cleanName(value) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').slice(0, 24);
}
function roomInfo(room) {
  return { code: room.code, name: room.name, status: room.status, players: room.players.size, capacity: room.capacity, duration: room.duration, public: room.public, hostOnly: room.hostOnly?.id === room.hostId };
}
function findPlayer(room, value) {
  return (room.hostOnly?.token === value ? room.hostOnly : null) ?? [...room.players.values()].find(player => player.token === value);
}
function hostMember(room) { return room.players.get(room.hostId) ?? (room.hostOnly?.id === room.hostId ? room.hostOnly : null); }
function ranking(room) {
  return [...room.players.values()].sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt)
    .map((p, i) => ({ id: p.id, name: p.name, score: p.score, rank: i + 1, connected: p.streams.size > 0 }));
}
function reviewRecords(room, player) {
  if (!player || !room.game) return [];
  const records = player.review ?? [];
  if (room.status !== 'results' || !room.game.questions[player.index]) return records;
  const timeTakenSeconds = Math.max(0, (room.game.endsAt - player.questionStartedAt) / 1000);
  return [...records, { index: player.index, result: 'unanswered', timeTakenSeconds }];
}
function longestQuestion(records) {
  const longest = records.reduce((best, record) => record.timeTakenSeconds > (best?.timeTakenSeconds ?? -1) ? record : best, null);
  return longest ? { index: longest.index, timeTakenSeconds: longest.timeTakenSeconds } : null;
}
function roundSummary(room, player) {
  if (!room.game) return null;
  const participants = [...room.players.values()];
  const totalCorrect = participants.reduce((sum, item) => sum + item.score, 0);
  const bestScore = Math.max(0, ...participants.map(item => item.score));
  const lastCorrectTime = item => item.progress?.at(-1)?.[0] ?? 0;
  const longestByPlayer = room.status === 'results' ? participants.map(item => ({ id: item.id, name: item.name, ...longestQuestion(reviewRecords(room, item)) })) : null;
  const roomLongestQuestion = longestByPlayer?.reduce((best, item) => item.timeTakenSeconds > (best?.timeTakenSeconds ?? -1) ? item : best, null) ?? null;
  return {
    winners: bestScore > 0 ? participants.filter(item => item.score === bestScore).map(item => ({ id: item.id, name: item.name, score: item.score })) : [],
    bestScore,
    playerCount: participants.length,
    totalCorrect,
    averageScore: participants.length ? totalCorrect / participants.length : 0,
    averageSecondsPerCorrect: totalCorrect ? participants.reduce((sum, item) => sum + lastCorrectTime(item), 0) / totalCorrect : null,
    yourAverageSecondsPerCorrect: player?.score ? lastCorrectTime(player) / player.score : null,
    yourLongestQuestion: player && room.status === 'results' ? longestQuestion(reviewRecords(room, player)) : null,
    roomLongestQuestion,
    longestByPlayer,
  };
}
function roundReview(room, player) {
  if (room.status !== 'results' || !player || !room.game) return null;
  const entry = record => {
    const question = room.game.questions[record.index];
    return {
      ...publicQuestion(question, record.index),
      result: record.result,
      selected: record.result === 'unanswered' ? null : question.choices ? question.choices[record.choice] : record.answer,
      correctAnswer: question.answerLabel ?? String(question.answer),
      timeTakenSeconds: record.timeTakenSeconds ?? null,
    };
  };
  return reviewRecords(room, player).map(entry);
}
function snapshot(room, player) {
  const game = room.game;
  const active = room.status === 'playing';
  const participant = player?.hostOnly ? null : player;
  if (active && participant && !game.questions[participant.index]) game.questions[participant.index] = makeQuestion(room.settings);
  return {
    room: roomInfo(room), closeReason: room.closeReason ?? null, settings: room.settings, hostId: room.hostId, leaderboard: ranking(room),
    roundId: game?.id ?? null, startsAt: game?.startsAt ?? null, endsAt: game?.endsAt ?? null, serverTime: Date.now(),
    you: player ? { id: player.id, name: player.name, score: player.score, hostOnly: player.hostOnly === true } : null,
    question: active && participant ? publicQuestion(game.questions[participant.index], participant.index) : null,
    progress: game ? [...room.players.values()].map(p => ({ id: p.id, name: p.name, points: p.progress })) : [],
    summary: roundSummary(room, participant),
    review: roundReview(room, participant),
  };
}
function send(res, data) {
  try { res.write(`data: ${JSON.stringify(data)}\n\n`); } catch { /* close handler removes stream */ }
}
function broadcast(room) {
  for (const player of room.players.values()) for (const stream of player.streams) send(stream, snapshot(room, player));
  if (room.hostOnly) for (const stream of room.hostOnly.streams) send(stream, snapshot(room, room.hostOnly));
  for (const stream of room.spectators) send(stream, snapshot(room, null));
}
function hasConnectedPlayer(room) {
  return room.hostOnly?.streams.size > 0 || [...room.players.values()].some(player => player.streams.size > 0);
}
function updatePresence(room) {
  room.emptySince = hasConnectedPlayer(room) ? null : room.emptySince ?? Date.now();
}
function closeRoom(room, reason) {
  if (room.status === 'closed') return;
  room.status = 'closed';
  room.closeReason = reason;
  clearTimeout(room.timer);
  clearTimeout(room.hostTransferTimer);
  broadcast(room);
  setTimeout(() => { if (rooms.get(room.code) === room) rooms.delete(room.code); }, 60_000).unref();
}
function finish(room) {
  if (room.status !== 'playing') return;
  room.status = 'results';
  room.lastActivity = Date.now();
  clearTimeout(room.timer);
  broadcast(room);
}
function beginRound(room) {
  if (room.status !== 'ready') return;
  room.status = 'playing';
  room.lastActivity = Date.now();
  room.timer = setTimeout(() => finish(room), Math.max(0, room.game.endsAt - Date.now()));
  room.timer.unref();
  broadcast(room);
}
function settleRound(room, now = Date.now()) {
  if (room.status === 'ready' && now >= room.game.endsAt) {
    room.status = 'playing';
    finish(room);
    return;
  }
  if (room.status === 'ready' && now >= room.game.startsAt) beginRound(room);
  if (room.status === 'playing' && now >= room.game.endsAt) finish(room);
}
function transferHost(room) {
  room.hostTransferTimer = null;
  if (room.status === 'closed') return;
  const host = hostMember(room);
  if (host?.streams.size) { room.hostDisconnectedAt = null; return; }
  const next = [...room.players.values(), room.hostOnly].filter(Boolean).find(p => p.id !== room.hostId && p.streams.size);
  if (next) {
    room.hostId = next.id;
    room.hostDisconnectedAt = null;
    broadcast(room);
  }
}
function updateHost(room) {
  const host = hostMember(room);
  if (host?.streams.size || room.status === 'closed') {
    clearTimeout(room.hostTransferTimer);
    room.hostTransferTimer = null;
    room.hostDisconnectedAt = null;
    return;
  }
  room.hostDisconnectedAt ??= Date.now();
  if (room.hostTransferTimer) return;
  const remaining = Math.max(0, HOST_RECONNECT_GRACE_MS - (Date.now() - room.hostDisconnectedAt));
  if (remaining === 0) return transferHost(room);
  room.hostTransferTimer = setTimeout(() => transferHost(room), remaining);
  room.hostTransferTimer.unref();
}
async function body(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 4096) throw new Error('Request too large.');
  }
  try { return JSON.parse(raw || '{}'); } catch { throw new Error('Invalid request.'); }
}
function newPlayer(name) {
  return { id: token().slice(0, 12), token: token(), name, score: 0, index: 0, joinedAt: Date.now(), streams: new Set() };
}
function addPlayer(room, name) {
  const player = newPlayer(name);
  room.players.set(player.id, player);
  room.lastActivity = Date.now();
  return player;
}
function validateName(room, name) {
  if (name.length < 2) return 'Enter a name with at least 2 characters.';
  if (room && (room.hostOnly?.name.toLowerCase() === name.toLowerCase() || [...room.players.values()].some(p => p.name.toLowerCase() === name.toLowerCase()))) return 'That name is already taken in this room.';
  return null;
}
function startRound(room) {
  const startsAt = Date.now() + READY_MS;
  for (const p of room.players.values()) { p.score = 0; p.index = 0; p.progress = [[0, 0]]; p.review = []; p.questionStartedAt = startsAt; }
  room.game = { id: token().slice(0, 12), questions: [makeQuestion(room.settings)], startsAt, endsAt: startsAt + room.duration * 1000 };
  room.status = 'ready';
  room.lastActivity = Date.now();
  room.timer = setTimeout(() => beginRound(room), READY_MS);
  room.timer.unref();
  broadcast(room);
}

export async function route(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;
  if (req.method === 'GET' && assets[path]) {
    const [file, type] = assets[path];
    let content = await readFile(join(root, 'public', file));
    const headers = { 'Content-Type': type, 'Cache-Control': 'no-store' };
    if (path === '/') {
      const modified = await siteModified();
      content = content.toString().replace('__LAST_MODIFIED_DATE__', modified.date).replace('__LAST_MODIFIED_LABEL__', modified.label).replace('__VERSION__', packageVersion);
      headers['Last-Modified'] = modified.http;
    }
    res.writeHead(200, headers);
    res.end(content);
    return;
  }
  if (req.method === 'GET' && path === '/api/rooms') {
    for (const room of rooms.values()) settleRound(room);
    return json(res, 200, [...rooms.values()].filter(r => r.public && r.status !== 'closed').map(roomInfo));
  }
  if (req.method === 'POST' && path === '/api/rooms') {
    if (rooms.size >= MAX_ROOMS) return fail(res, 503, 'Too many rooms right now.');
    const data = await body(req);
    const name = cleanName(data.name);
    const error = validateName(null, name);
    if (error) return fail(res, 400, error);
    const capacity = Number(data.capacity);
    const duration = Number(data.duration);
    if (!Number.isInteger(capacity) || capacity < 2 || capacity > MAX_PLAYERS || !durations.has(duration)) return fail(res, 400, 'Invalid room settings.');
    const room = { code: code(), name: typeof data.roomName === 'string' ? data.roomName.trim().slice(0, 40) || 'Math room' : 'Math room', public: data.public === true, capacity, duration, settings: structuredClone(defaultSettings), status: 'lobby', players: new Map(), hostOnly: null, spectators: new Set(), hostId: null, hostDisconnectedAt: Date.now(), hostTransferTimer: null, game: null, timer: null, lastActivity: Date.now(), emptySince: Date.now(), closeReason: null };
    const player = data.hostOnly === true ? Object.assign(newPlayer(name), { hostOnly: true }) : addPlayer(room, name);
    if (data.hostOnly === true) room.hostOnly = player;
    room.hostId = player.id;
    rooms.set(room.code, room);
    return json(res, 201, { code: room.code, token: player.token });
  }
  const match = path.match(/^\/api\/rooms\/([A-Z2-9]{6})(?:\/(join|events|start|answer|settings|close|leave))?$/);
  if (!match) return fail(res, 404, 'Not found.');
  const room = rooms.get(match[1]);
  if (!room) return fail(res, 404, 'Room not found or expired.');
  settleRound(room);
  const action = match[2] ?? '';
  if (room.status === 'closed' && action) return fail(res, 410, 'This room has ended.');
  if (req.method === 'GET' && !action) return json(res, 200, snapshot(room, findPlayer(room, url.searchParams.get('token'))));
  if (req.method === 'POST' && action === 'join') {
    if (room.status !== 'lobby') return fail(res, 409, 'This round has started. Watch as a spectator.');
    if (room.players.size >= room.capacity) return fail(res, 409, 'This room is full.');
    const data = await body(req);
    const name = cleanName(data.name);
    const error = validateName(room, name);
    if (error) return fail(res, 400, error);
    const player = addPlayer(room, name);
    broadcast(room);
    return json(res, 201, { code: room.code, token: player.token });
  }
  if (req.method === 'GET' && action === 'events') {
    const player = findPlayer(room, url.searchParams.get('token'));
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write(': connected\n\n');
    if (player) player.streams.add(res); else room.spectators.add(res);
    updateHost(room);
    updatePresence(room);
    broadcast(room);
    const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch {} }, 20000);
    res.once('close', () => {
      clearInterval(ping);
      if (player) player.streams.delete(res); else room.spectators.delete(res);
      updateHost(room);
      updatePresence(room);
      broadcast(room);
    });
    return;
  }
  if (req.method === 'POST' && ['start', 'answer', 'settings', 'close', 'leave'].includes(action)) {
    const data = await body(req);
    const player = findPlayer(room, data.token);
    if (!player) return fail(res, 403, 'Join this room first.');
    if (action === 'leave') {
      const wasHost = player.id === room.hostId;
      for (const stream of player.streams) {
        send(stream, { type: 'removed' });
        stream.end?.();
      }
      if (player.hostOnly) room.hostOnly = null;
      else room.players.delete(player.id);
      room.lastActivity = Date.now();
      if (wasHost) {
        clearTimeout(room.hostTransferTimer);
        room.hostTransferTimer = null;
        const candidates = [...room.players.values(), room.hostOnly].filter(Boolean);
        const next = candidates.find(p => p.streams.size) ?? candidates[0];
        room.hostId = next?.id ?? null;
        room.hostDisconnectedAt = next?.streams.size ? null : Date.now();
      }
      updatePresence(room);
      if (!room.players.size && room.hostOnly && room.status !== 'lobby') {
        clearTimeout(room.timer);
        room.timer = null;
        room.game = null;
        room.status = 'lobby';
      }
      if (!room.players.size && !room.hostOnly) closeRoom(room, 'Everyone left the room.');
      else { updateHost(room); broadcast(room); }
      return json(res, 200, { ok: true });
    }
    if (action === 'settings' || action === 'close') {
      if (player.id !== room.hostId) return fail(res, 403, 'Only the host can change the room.');
      if (action === 'close') {
        closeRoom(room, 'The host ended the room.');
        return json(res, 200, { ok: true });
      }
      if (room.status !== 'lobby' && room.status !== 'results') return fail(res, 409, 'Wait until the round ends.');
      const settings = normalizeSettings(data.settings);
      const capacity = Number(data.capacity), duration = Number(data.duration);
      if (!settings || !Number.isInteger(capacity) || capacity < 2 || capacity < room.players.size || capacity > MAX_PLAYERS || !durations.has(duration) || typeof data.name !== 'string' || !data.name.trim() || typeof data.public !== 'boolean') return fail(res, 400, 'Check the settings and select at least one question type.');
      room.settings = settings;
      room.capacity = capacity;
      room.duration = duration;
      room.name = data.name.trim().slice(0, 40);
      room.public = data.public;
      room.lastActivity = Date.now();
      broadcast(room);
      return json(res, 200, { ok: true });
    }
    if (action === 'start') {
      if (player.id !== room.hostId) return fail(res, 403, 'Only the host can start a round.');
      if (room.status === 'playing' || room.status === 'ready') return fail(res, 409, 'A round is already running.');
      if (!room.players.size) return fail(res, 409, 'At least one player must join before starting.');
      startRound(room);
      return json(res, 200, { ok: true });
    }
    if (room.status !== 'playing') return fail(res, 409, room.status === 'ready' ? 'Wait for the countdown.' : 'This round is over.');
    if (player.hostOnly) return fail(res, 403, 'This host is watching the round, not playing.');
    if (Date.now() >= room.game.endsAt) { finish(room); return fail(res, 409, 'Time is up.'); }
    if (data.roundId !== room.game.id || data.index !== player.index) return fail(res, 409, 'Question changed.');
    const question = room.game.questions[player.index];
    const multipleChoice = question.topic === 'trig' && Array.isArray(question.choices);
    if (multipleChoice && (!Number.isInteger(data.choice) || data.choice < 0 || data.choice >= question.choices.length)) return fail(res, 400, 'Choose one of the answers.');
    const correct = multipleChoice
      ? data.choice === question.choiceIndex
      : answerMatches(data.answer, question.answer, question.topic);
    const answeredAt = Date.now();
    const seconds = Math.max(0, Math.min(room.duration, (answeredAt - room.game.startsAt) / 1000));
    const timeTakenSeconds = Math.max(0, (answeredAt - player.questionStartedAt) / 1000);
    if (correct) {
      player.score++;
      player.progress.push([seconds, player.score]);
    }
    if (correct || multipleChoice) {
      player.review.push({ index: player.index, result: correct ? 'correct' : 'incorrect', choice: multipleChoice ? data.choice : undefined, answer: multipleChoice ? undefined : data.answer.trim(), timeTakenSeconds });
      player.index++;
      player.questionStartedAt = answeredAt;
      if (!room.game.questions[player.index]) room.game.questions[player.index] = makeQuestion(room.settings);
    }
    room.lastActivity = answeredAt;
    if (correct || multipleChoice) broadcast(room);
    return json(res, 200, { correct, ...(multipleChoice ? { skipped: !correct } : {}) });
  }
  return fail(res, 404, 'Not found.');
}

const server = http.createServer((req, res) => {
  route(req, res).catch(error => fail(res, error.message === 'Request too large.' ? 413 : 400, error.message));
});
export function sweepRooms(now = Date.now()) {
  for (const room of rooms.values()) {
    if (room.status === 'closed') continue;
    settleRound(room, now);
    if (room.status === 'ready' || room.status === 'playing') continue;
    if (room.emptySince !== null && now - room.emptySince >= EMPTY_ROOM_GRACE_MS) closeRoom(room, 'The room expired while everyone was away.');
    else if (now - room.lastActivity >= ROOM_IDLE_MS) closeRoom(room, 'The room expired after 15 minutes of inactivity.');
  }
}
setInterval(() => sweepRooms(), 30_000).unref();

const port = process.env.PORT === undefined ? 3000 : Number(process.env.PORT);
const host = process.env.HOST || '0.0.0.0';
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  server.listen(port, host, () => console.log(`Zetamac MP listening on http://${host}:${port}`));
}
export { server };
