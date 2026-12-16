const app = document.querySelector('#app');
let stream = null;
let state = null;
let roomCode = null;
let spectator = false;
let offset = 0;
let notice = '';
let settingsOpen = false;
let lastAttemptedKey = '';
let choicePending = false;
let skipPending = false;
let celebratedRoundId = null;
let regexDraft = null;
let regexPointer = null;
let regexPending = false;
let choiceFeedback = null;
let rejoinDismissed = false;
let phaseRefreshInFlight = false;
let lastPhaseRefreshAt = 0;
let navigationId = 0;
let heroTypeTimer = null;
let focusMode = localStorage.getItem('zetamac-mp-focus') === '1';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const durations = [30, 60, 90, 120, 180, 300, 600];
const readyDuration = 5;
const durationLabel = seconds => seconds % 60 === 0 ? `${seconds / 60} ${seconds === 60 ? 'minute' : 'minutes'}` : `${seconds} seconds`;
const formatClock = seconds => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
const sessionKey = code => `zetamac-mp:${code}`;
const token = () => spectator ? null : localStorage.getItem(sessionKey(roomCode));
const link = code => `${location.origin}${location.pathname}#room/${code}`;
const request = async (path, data) => {
  const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Something went wrong.');
  return result;
};
function flash(message) { notice = message; render(); }
const themeColors = { light: '#f4f7f2', dark: '#0f1b22', midnight: '#0b1425', violet: '#181323', ocean: '#eef5fb', sunset: '#fff6f0' };
const theme = () => Object.hasOwn(themeColors, document.documentElement.dataset.theme) ? document.documentElement.dataset.theme : 'light';
function setTheme(next) {
  if (!Object.hasOwn(themeColors, next)) return;
  document.documentElement.dataset.theme = next;
  localStorage.setItem('zetamac-mp-theme', next);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColors[next]);
  const graph = document.querySelector('[data-graph-svg]');
  if (graph && state) graph.innerHTML = graphSvg(Boolean(graph.closest('.spectator-graph')));
  document.querySelectorAll('.graph-legend i').forEach((icon, index) => { icon.style.background = graphColor(index); });
}
function header() {
  return `<header class="topbar"><a class="brand" href="#"><span class="brand-mark">∑</span> Zetamac MP</a><div class="topbar-actions"><label class="theme-picker"><span>Theme</span><select aria-label="Theme" data-theme-select>${Object.entries({ light: 'Forest', ocean: 'Ocean', sunset: 'Sunset', dark: 'Emerald', midnight: 'Midnight blue', violet: 'Violet' }).map(([value, label]) => `<option value="${value}" ${theme() === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label></div></header>`;
}
function homeHero() {
  return `<section class="hero"><div class="eyebrow">ZETAMAC, MULTIPLAYER</div><h1 aria-label="Practice math and computer science.">Practice <span class="hero-type-line" aria-hidden="true"><span class="hero-type-content"><span data-hero-typewriter>Arithmetic</span><span class="hero-type-cursor">|</span></span></span></h1><p>Quick rounds with friends. Race through math and experimental CS at your own pace.</p></section>`;
}
function practicePanel() {
  return `<section class="practice-panel panel"><div><div class="panel-label">PRACTICE ON YOUR OWN</div><h2>Solo practice</h2><p>Choose your topics, work at your own pace, and review each question afterward.</p></div><form id="practice-form"><label>Your name<input name="name" maxlength="24" minlength="2" required autocomplete="nickname" placeholder="e.g. Alex"></label><label>Session<select name="mode"><option value="timed">Timed</option><option value="untimed">Untimed</option></select></label><label data-practice-duration>Round length <span class="field-note">timed only</span><select name="duration">${[60, 90, 120, 180, 300, 600, 30].map(value => `<option value="${value}">${durationLabel(value)}</option>`).join('')}</select></label><button class="button primary" type="submit">Set up practice →</button></form></section>`;
}
function stopHeroTypewriter() {
  clearTimeout(heroTypeTimer);
  heroTypeTimer = null;
}
function startHeroTypewriter() {
  stopHeroTypewriter();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const features = ['Arithmetic', 'Fractions and Decimals', 'Trigonometry', 'Differentiation', 'Integration', 'Number Systems', 'Regex'];
  let featureIndex = 0;
  let charIndex = features[0].length;
  let deleting = true;
  const tick = () => {
    const text = document.querySelector('[data-hero-typewriter]');
    if (!text) { stopHeroTypewriter(); return; }
    charIndex += deleting ? -1 : 1;
    text.textContent = features[featureIndex].slice(0, charIndex);
    let delay = deleting ? 30 : 60;
    if (deleting && charIndex === 0) {
      deleting = false;
      featureIndex = (featureIndex + 1) % features.length;
      delay = 350;
    } else if (!deleting && charIndex === features[featureIndex].length) {
      deleting = true;
      delay = 1000;
    }
    heroTypeTimer = setTimeout(tick, delay);
  };
  heroTypeTimer = setTimeout(tick, 1200);
}
function homeDetails() {
  return `<section class="topics-panel" aria-labelledby="topics-title"><div class="eyebrow">CHOOSE YOUR PRACTICE</div><h2 id="topics-title">Topics for every round</h2><div class="topics-grid"><div class="topic-card"><span>01 / ORIGINAL ZETAMAC</span><h3>Arithmetic</h3><p>Classic whole-number rounds, plus fraction and decimal arithmetic.</p></div><div class="topic-card"><span>02 / AP PRECALCULUS</span><h3>Trigonometry</h3><p>Unit-circle, inverse trig, and degree/radian conversions. Choose MCQ or typed answers.</p></div><div class="topic-card"><span>03 / AP CALCULUS</span><h3>Calculus</h3><p>Differentiate at a point or solve definite integrals using substitution, parts, trig, and more.</p></div><div class="topic-card"><span>04 / NUMBER SYSTEMS</span><h3>Bases & modulo</h3><p>Convert between bases, calculate with base 2–16 digits, and practice quick remainders.</p></div><div class="topic-card cs-card"><span>05 / EXPERIMENTAL CS</span><h3>Regex matching</h3><p>Read a Python-style pattern and select every match in a short passage.</p></div></div></section><section class="about-panel" aria-labelledby="about-title"><div class="about-heading"><div class="eyebrow">ABOUT THE PROJECT</div><h2 id="about-title">Practice together</h2></div><p>Inspired by <a href="https://arithmetic.zetamac.com/"><u>Zetamac</u></a> and <a href="https://github.com/kevinqsu/ranked-zetamac"><u>Ranked Zetamac</u></a>, this project puts fast practice in a shared room, with math and experimental CS topics. The host picks topics and a timer; players follow live scores and review their answers afterward. Rooms are temporary and need no account.</p></section><section class="feedback-panel" aria-labelledby="feedback-title"><div><div class="eyebrow">HELP SHAPE THE GAME</div><h2 id="feedback-title">Ideas or bugs?</h2><p>Suggest a feature, report a problem, or tell us which questions need work.</p></div><a class="button secondary" href="https://docs.google.com/forms/d/e/1FAIpQLSe0Oh3o0cniLVN_28wEhq749ogHHlKnhXB6aex-Qp_I2hm2Cg/viewform" target="_blank" rel="noopener noreferrer">Provide feedback ↗</a></section>`;
}
function home() {
  roomCode = null; state = null; spectator = false;
  if (stream) { stream.close(); stream = null; }
  app.innerHTML = `${header()}<main class="home-wrap">${homeHero()}<div class="home-grid"><section class="panel"><div class="panel-label">01 / START A GAME</div><h2>Create a room</h2><form id="create-form"><label>Your name<input name="name" maxlength="24" minlength="2" required autocomplete="nickname" placeholder="e.g. Alex"></label><label>Room name<input name="roomName" maxlength="40" placeholder="Friday math club"></label><div class="form-row"><label>Round length<select name="duration">${[60, 90, 120, 180, 300, 600, 30].map(value => `<option value="${value}">${durationLabel(value)}</option>`).join('')}</select></label><label>Player limit<select name="capacity"><option value="10">10 players</option><option value="5">5 players</option><option value="20">20 players</option><option value="30">30 players</option></select></label></div><label class="checkline"><input type="checkbox" name="public"> Show in public rooms</label><label class="checkline"><input type="checkbox" name="hostOnly"> Host only — manage and project the game without playing</label><button class="button primary" type="submit">Create room <span>→</span></button></form></section><section class="panel"><div class="panel-label">02 / JOIN THE FUN</div><h2>Join a room</h2><form id="join-form"><label>Room code<input name="code" maxlength="6" required placeholder="ABC123" autocapitalize="characters" class="code-input"></label><label>Your name<input name="name" maxlength="24" minlength="2" required autocomplete="nickname" placeholder="e.g. Sam"></label><button class="button secondary" type="submit">Join room <span>→</span></button></form><div class="public-rooms"><div class="section-title">Open to join</div><div id="public-list" class="muted">Loading rooms…</div><div class="section-title watch-title" id="watch-title" hidden>Watch public rooms</div><div id="watch-list" class="muted" hidden></div></div></section></div><section id="rejoin-inline" class="rejoin-inline panel" aria-label="Saved rooms" hidden></section>${practicePanel()}${homeDetails()}</main>${toast()}`;
  app.insertAdjacentHTML('beforeend', '<div id="rejoin-root"></div>');
  startHeroTypewriter();
  loadPublicRooms();
  loadRejoin();
}
async function loadRejoin() {
  const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)).filter(key => key?.startsWith('zetamac-mp:'));
  const saved = await Promise.all(keys.map(async key => {
    const code = key.slice('zetamac-mp:'.length);
    if (!/^[A-Z2-9]{6}$/.test(code)) return null;
    try {
      const response = await fetch(`/api/rooms/${code}?token=${encodeURIComponent(localStorage.getItem(key))}`);
      const data = await response.json();
      if (response.ok && data.you && data.room.status !== 'closed') return { code, name: data.room.name, status: data.room.status };
      localStorage.removeItem(key);
    } catch { /* Keep the session for a later retry. */ }
    return null;
  }));
  const rooms = saved.filter(Boolean);
  const inline = document.querySelector('#rejoin-inline');
  if (inline && !roomCode) {
    inline.hidden = !rooms.length;
    inline.innerHTML = rooms.length ? `<div><div class="panel-label">YOUR SAVED PLACE</div><h2>Rejoin a room</h2></div><div class="rejoin-inline-list">${rooms.map(room => `<a class="button secondary" href="#room/${room.code}"><span>${escape(room.name)} <small>· ${room.code}</small></span><span>Rejoin →</span></a>`).join('')}</div>` : '';
  }
  const root = document.querySelector('#rejoin-root');
  if (!root || roomCode || rejoinDismissed || !rooms.length) return;
  root.innerHTML = `<div class="modal-backdrop"><div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="rejoin-title"><div class="eyebrow">WELCOME BACK</div><h2 id="rejoin-title">Rejoin a room?</h2><p>Your place is still saved in this browser.</p><div class="rejoin-list">${rooms.map(room => `<div class="rejoin-row"><span><strong>${escape(room.name)}</strong><small>${room.code} · ${room.status}</small></span><a class="button primary" href="#room/${room.code}">Rejoin →</a></div>`).join('')}</div><button class="button secondary modal-dismiss" data-action="dismiss-rejoin">Not now</button></div></div>`;
}
async function loadPublicRooms() {
  try {
    const rooms = await (await fetch('/api/rooms')).json();
    const open = document.querySelector('#public-list');
    const watch = document.querySelector('#watch-list');
    if (!open || !watch) return;
    const roomLink = (room, watching) => `<a class="public-room" href="#${watching ? 'spectate' : 'room'}/${room.code}"><span><strong>${escape(room.name)}</strong><small>${room.code} · ${room.players}/${room.capacity} players</small></span><span>${watching ? room.status === 'results' ? 'Results ↗' : 'Spectate ↗' : 'Join →'}</span></a>`;
    const joinable = rooms.filter(room => room.status === 'lobby' && room.players < room.capacity);
    const watching = rooms.filter(room => room.status !== 'lobby' || room.players >= room.capacity);
    open.innerHTML = joinable.length ? joinable.map(room => roomLink(room, false)).join('') : '<span class="muted">No rooms open right now.</span>';
    watch.hidden = !watching.length;
    const watchTitle = document.querySelector('#watch-title');
    if (watchTitle) watchTitle.hidden = !watching.length;
    watch.innerHTML = watching.map(room => roomLink(room, true)).join('');
  } catch { const node = document.querySelector('#public-list'); if (node) node.textContent = 'Could not load rooms.'; }
}
function toast() { return notice ? `<div class="toast" role="status">${escape(notice)} <button type="button" data-action="dismiss" aria-label="Dismiss">×</button></div>` : ''; }
function leaderboard() {
  return `<div class="leaderboard">${state.leaderboard.map(p => `<div class="leader-row ${state.you?.id === p.id ? 'self' : ''} ${['playing', 'results'].includes(state.room.status) && p.rank <= 3 ? `podium podium-${p.rank}` : ''}"><span class="rank">${String(p.rank).padStart(2, '0')}</span><span class="person"><span class="dot ${p.connected ? 'online' : ''}"></span>${escape(p.name)}${state.hostId === p.id ? '<small>HOST</small>' : ''}</span>${['playing', 'results'].includes(state.room.status) && p.streak >= 2 ? `<span class="streak-badge" title="${p.streak} correct in a row">🔥 ${p.streak}</span>` : ''}<strong>${p.score}</strong></div>`).join('')}</div>`;
}
function selectedTopics() {
  const settings = state.settings;
  const groups = [
    ['Arithmetic', settings.arithmetic.operations, settings.arithmetic.difficulty, { addition: 'Addition', subtraction: 'Subtraction', multiplication: 'Multiplication', division: 'Division' }],
    ['Fractions', settings.fractions.types, settings.fractions.difficulty, {}],
    ['Decimals', settings.decimals.types, settings.decimals.difficulty, {}],
    ['Trigonometry', settings.trig.functions, `${settings.trig.difficulty} · ${settings.trig.format?.toUpperCase() ?? 'FRQ'} · ${settings.trig.unit}`, { asin: 'Inverse sin', acos: 'Inverse cos', atan: 'Inverse tan', degreesToRadians: 'Degrees → radians', radiansToDegrees: 'Radians → degrees' }],
    ['Number systems', settings.bases.types, settings.bases.difficulty, { conversion: 'Base conversion', modulo: 'Modulo' }],
    ['Integrals', settings.integration.types, settings.integration.difficulty, { substitution: 'u-substitution', parts: 'By parts', trig: 'Trig powers', partialFractions: 'Partial fractions', numeric: 'Error estimates', inverseTrig: 'Inverse trig' }],
    ['Differentiation', settings.differentiation.types, settings.differentiation.difficulty, { polynomial: 'Polynomials', product: 'Product rule', quotient: 'Quotient rule', chain: 'Chain rule', trig: 'Trig derivatives', exponential: 'Exponential', logarithm: 'Logarithm' }],
    ['Regex', settings.regex.enabled ? ['Match selection'] : [], settings.regex.difficulty, {}],
  ].filter(([, topics]) => topics.length);
  return `<details class="room-topics"><summary><span class="topics-title">ROUND TOPICS</span><span class="topic-chips">${groups.map(([name, topics]) => `<span class="topic-chip ${name === 'Regex' ? 'cs-topic-chip' : ''}">${escape(name)}${topics.length > 1 ? ` · ${topics.length}` : ''}</span>`).join('')}</span><span class="topic-details-prompt">Details ↓</span></summary><div class="room-topic-details">${groups.map(([name, topics, detail, labels]) => `<div><strong>${escape(name)} <small>· ${escape(detail)}</small></strong><span>${escape(topics.map(topic => labels[topic] ?? topic[0].toUpperCase() + topic.slice(1)).join(' · '))}</span></div>`).join('')}</div></details>`;
}
function timeProgress() {
  if (!['ready', 'playing'].includes(state?.room.status)) return '';
  if (state.room.untimed && state.room.status === 'playing') return '';
  const { duration, remaining, ready } = progressTiming();
  return `<div class="time-progress" role="progressbar" aria-label="${ready ? 'Round starts in' : 'Round time remaining'}" aria-valuemin="0" aria-valuemax="${duration}" aria-valuenow="${Math.ceil(remaining)}" aria-valuetext="${Math.ceil(remaining)} seconds ${ready ? 'until start' : 'remaining'}"><span style="width:${remaining / duration * 100}%"></span></div>`;
}
function progressTiming() {
  const ready = state.room.status === 'ready';
  const duration = ready ? readyDuration : state.room.duration;
  const target = ready ? state.startsAt : state.endsAt;
  const remaining = Math.max(0, Math.min(duration, (target - (Date.now() - offset)) / 1000));
  return { duration, remaining, ready };
}
function clock() {
  if (state?.room.untimed && state.room.status === 'playing') return formatClock(Math.max(0, Math.floor((Date.now() - offset - state.startsAt) / 1000)));
  const target = state?.room.status === 'ready' ? state.startsAt : state?.endsAt;
  if (!target) return '00:00';
  const seconds = Math.max(0, Math.ceil((target - (Date.now() - offset)) / 1000));
  return formatClock(seconds);
}
function graphSvg(projected = false) {
  const expanded = state.room.status === 'results';
  const width = 720, height = projected ? 380 : expanded ? 330 : 220;
  const left = 65, right = 18, top = 20, bottom = 49;
  const plotWidth = width - left - right, plotHeight = height - top - bottom;
  const duration = state.room.duration;
  const now = state.room.status === 'results' ? duration : state.room.status === 'ready' ? 0 : Math.max(0, Math.min(duration, (Date.now() - offset - state.startsAt) / 1000));
  const maxScore = Math.max(4, ...state.progress.map(player => player.points.at(-1)?.[1] ?? 0));
  const ceiling = Math.max(4, Math.ceil(maxScore / 4) * 4);
  const x = time => left + time / duration * plotWidth;
  const y = score => top + (1 - score / ceiling) * plotHeight;
  const grid = Array.from({ length: 5 }, (_, i) => {
    const score = ceiling * i / 4;
    const yy = y(score);
    return `<line x1="${left}" y1="${yy}" x2="${width - right}" y2="${yy}" class="graph-grid"/><text x="${left - 8}" y="${yy + 4}" text-anchor="end" class="graph-label">${score}</text>`;
  }).join('');
  const ticks = [0, .25, .5, .75, 1].map(fraction => `<text x="${x(duration * fraction)}" y="${height - 27}" text-anchor="middle" class="graph-label">${formatClock(Math.round(duration * fraction))}</text>`).join('');
  const lines = state.progress.map((player, index) => {
    const color = graphColor(index);
    const points = player.points || [[0, 0]];
    let path = `M ${x(0)} ${y(0)}`;
    for (const [time, score] of points.slice(1)) path += ` H ${x(time)} V ${y(score)}`;
    path += ` H ${x(Math.max(now, points.at(-1)?.[0] ?? 0))}`;
    const dots = points.slice(1).map(([time, score]) => `<circle cx="${x(time)}" cy="${y(score)}" r="${expanded ? 4 : 3}" fill="${color}"><title>${escape(player.name)}: ${score} correct at ${time.toFixed(1)}s</title></circle>`).join('');
    return `<path d="${path}" fill="none" stroke="${color}" stroke-width="${expanded ? 3 : 2.5}" stroke-linejoin="round"/>${dots}`;
  }).join('');
  const midY = top + plotHeight / 2;
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Progress over time: seconds on the horizontal axis and problems solved on the vertical axis"><text x="15" y="${midY}" transform="rotate(-90 15 ${midY})" text-anchor="middle" class="graph-axis-title">PROBLEMS SOLVED</text><text x="${left + plotWidth / 2}" y="${height - 5}" text-anchor="middle" class="graph-axis-title">TIME</text>${grid}${ticks}${lines}</svg>`;
}
function graphColor(index) {
  const hue = { light: 84, dark: 153, midnight: 210, violet: 275, ocean: 205, sunset: 24 }[theme()];
  return `hsl(${Math.round((index * 137.5 + hue) % 360)} ${['dark', 'midnight', 'violet'].includes(theme()) ? '82% 67%' : '68% 35%'})`;
}
function graphCard(projected = false) {
  const expanded = state.room.status === 'results';
  return `<section class="graph-card ${expanded ? 'expanded' : ''} ${projected ? 'spectator-graph' : ''}"><div class="graph-heading"><div><span class="eyebrow">${expanded ? 'ROUND RECAP' : state.room.status === 'ready' ? 'STARTING SOON' : 'LIVE PROGRESS'}</span><h3>Problems solved over time</h3></div></div><div class="graph-scroll"><div data-graph-svg>${graphSvg(projected)}</div></div><div class="graph-legend">${state.progress.map((player, index) => `<span><i style="background:${graphColor(index)}"></i>${escape(player.name)}</span>`).join('')}</div></section>`;
}
function resultSummary() {
  const summary = state.summary;
  if (state.room.practice) {
    const answered = (state.review ?? []).filter(item => item.result !== 'unanswered');
    const average = answered.length ? answered.reduce((sum, item) => sum + (item.timeTakenSeconds ?? 0), 0) / answered.length : null;
    const elapsed = state.endsAt && state.startsAt ? formatClock(Math.max(0, Math.floor((state.endsAt - state.startsAt) / 1000))) : '00:00';
    const stats = [['Correct', summary?.totalCorrect ?? 0], ['Questions completed', answered.length], ['Time practiced', elapsed], ['Average question time', average === null ? '—' : `${average.toFixed(1)}s`], ['Best streak', summary?.yourBestStreak ?? 0]];
    const reviewNudge = state.review?.length ? '<button class="review-nudge" type="button" data-action="review">Review your questions <span aria-hidden="true">↓</span></button>' : '';
    return `<div class="result-heading"><div class="eyebrow">PRACTICE COMPLETE</div><h2 class="winner-title">Your session recap</h2></div><div class="result-stats">${stats.map(([label, value]) => `<div><span>${label}</span><strong>${value}</strong></div>`).join('')}</div><div class="result-footer">${reviewNudge}</div>`;
  }
  const participant = state.you && !state.you.hostOnly;
  const winners = summary?.winners ?? [];
  const score = summary?.bestScore ?? 0;
  const title = !winners.length ? 'No winner this round' : winners.length === 1
    ? `${escape(winners[0].name)} wins · ${score} ${score === 1 ? 'point' : 'points'}`
    : `${winners.length > 2 ? `${winners.length}-way` : escape(winners.map(item => item.name).join(' & '))} tie · ${score} points each`;
  const pace = value => value === null || value === undefined ? '—' : `${value.toFixed(1)}s`;
  const stats = [
    ['Average score', (summary?.averageScore ?? 0).toFixed(1)],
    ['Total correct', summary?.totalCorrect ?? 0],
    ['Round average pace', pace(summary?.averageSecondsPerCorrect)],
    ['Top streak', summary?.roomBestStreak ?? 0],
  ];
  if (participant) stats.push(['Your average pace', pace(summary?.yourAverageSecondsPerCorrect)], ['Your best streak', summary?.yourBestStreak ?? 0]);
  const slowest = summary?.questionStats?.slowest;
  const mostMissed = summary?.questionStats?.mostMissed;
  const accuracyTopicSelected = state.settings.regex.enabled || state.settings.trig.format === 'mcq' && state.settings.trig.functions.length > 0;
  const questionLabel = item => `Question ${item.index + 1} · ${escape({ bases: 'Number systems', regex: 'Regex', integration: 'Integrals', differentiation: 'Differentiation', fractions: 'Fractions', decimals: 'Decimals', trig: 'Trigonometry', arithmetic: 'Arithmetic' }[item.topic] ?? 'Arithmetic')}`;
  const insights = `<div class="question-insights"><div><span>Slowest on average</span><strong>${slowest ? pace(slowest.averageSeconds) : '—'}</strong><small>${slowest ? `${questionLabel(slowest)} · ${slowest.players} players` : 'Needs at least 2 completed attempts'}</small></div>${accuracyTopicSelected ? `<div><span>Most missed</span><strong>${mostMissed ? `${Math.round(mostMissed.missed / mostMissed.attempts * 100)}%` : '—'}</strong><small>${mostMissed ? `${questionLabel(mostMissed)} · ${mostMissed.missed} of ${mostMissed.attempts} submitted answers` : 'Needs at least 2 submissions and a miss'}</small></div>` : ''}</div>`;
  const tiedNames = winners.length > 2 ? `<p class="result-tie">${escape(winners.map(item => item.name).join(', '))}</p>` : '';
  const reviewNudge = participant && state.review?.length ? '<button class="review-nudge" type="button" data-action="review">Review your questions <span aria-hidden="true">↓</span></button>' : '';
  return `<div class="result-heading"><div class="eyebrow">${spectator ? 'ROUND RESULTS' : 'TIME’S UP'}</div><h2 class="winner-title">${title}</h2>${tiedNames}</div><div class="result-stats">${stats.map(([label, value]) => `<div><span>${label}</span><strong>${value}</strong></div>`).join('')}</div><div class="result-time-section"><h3>Question insights</h3>${insights}</div><div class="result-footer">${reviewNudge}<details class="result-method"><summary>How are these stats calculated?</summary><p>Pace = time through the last correct answer ÷ correct answers. Question averages use completed attempts; miss rates use submitted answers, excluding skips.</p></details></div>`;
}
function reviewCard() {
  const entries = state.review ?? [];
  if (!entries.length) return '';
  const toRevisit = entries.filter(item => item.result !== 'correct').length;
  const times = entries.map(item => item.timeTakenSeconds).filter(Number.isFinite).sort((a, b) => a - b);
  const median = times.length ? (times[Math.floor((times.length - 1) / 2)] + times[Math.floor(times.length / 2)]) / 2 : 0;
  const slowThreshold = Math.max(5, median * 1.5);
  const slowIndexes = new Set(entries.filter(item => item.timeTakenSeconds >= slowThreshold).map(item => item.index));
  if (!slowIndexes.size && times.at(-1) >= 5) slowIndexes.add(entries.find(item => item.timeTakenSeconds === times.at(-1)).index);
  const mathAnswer = value => `<math>${valueMath(value)}</math>`;
  return `<section class="review-card" id="question-review"><div class="review-heading"><div><span class="eyebrow">YOUR ROUND</span><h2>Question review</h2></div><span>${entries.length - toRevisit} correct · ${toRevisit} to revisit</span></div><p class="review-intro">Open a question to see your answer and the correct answer. Long time highlights your slower questions.</p><div class="review-list">${entries.map(item => {
    const label = item.result === 'correct' ? 'Correct' : item.result === 'incorrect' ? 'Missed' : item.result === 'skipped' ? 'Skipped' : 'Unanswered';
    const slow = slowIndexes.has(item.index);
    if (item.topic === 'regex') return `<details class="review-entry ${item.result} ${slow ? 'slow' : ''}" ${item.result === 'correct' && !slow ? '' : 'open'}><summary><span class="review-number">${String(item.index + 1).padStart(2, '0')}</span><span class="review-summary-question">/${escape(item.pattern)}/</span><span class="review-status">${label}</span>${slow ? '<span class="review-long">Long time</span>' : ''}</summary><div class="review-detail regex-review"><code class="regex-pattern">/${escape(item.pattern)}/</code><div><small>Your matches</small>${regexText(item.text, item.selected ?? [])}</div><div><small>Correct matches</small>${regexText(item.text, item.correctAnswer)}</div>${item.explanation ? `<p class="regex-explanation">${escape(item.explanation)}</p>` : ''}${item.timeTakenSeconds === null ? '' : `<small>Time taken: ${item.timeTakenSeconds.toFixed(1)}s</small>`}</div></details>`;
    const selected = item.selected === null ? 'No answer' : item.choices ? mathAnswer(item.selected) : escape(item.selected);
    const correct = item.topic === 'trig' ? mathAnswer(item.correctAnswer) : escape(item.correctAnswer);
    const choices = item.choices ? `<div class="review-choices">${item.choices.map((choice, index) => `<div class="review-choice ${choice === item.selected ? 'chosen' : ''} ${choice === item.correctAnswer ? 'right' : ''}"><span>${index + 1}</span>${mathAnswer(choice)}<small>${choice === item.correctAnswer ? 'Correct' : choice === item.selected ? 'Your choice' : ''}</small></div>`).join('')}</div>` : '';
    return `<details class="review-entry ${item.result} ${slow ? 'slow' : ''}" ${item.result === 'correct' && !slow ? '' : 'open'}><summary><span class="review-number">${String(item.index + 1).padStart(2, '0')}</span><span class="review-summary-question">${escape(item.text)}</span><span class="review-status">${label}</span>${slow ? '<span class="review-long">Long time</span>' : ''}</summary><div class="review-detail"><div class="review-question ${item.topic === 'integration' ? `review-integral ${item.math?.kind === 'partialFractions' ? 'review-pfd' : ''}` : item.topic === 'bases' ? 'review-bases' : ''}">${formatQuestion(item)}</div>${choices}<div class="review-answers"><div><small>Your answer</small><strong>${selected}</strong></div><div><small>Correct answer</small><strong>${correct}</strong></div>${item.timeTakenSeconds === null ? '' : `<div><small>Time taken</small><strong>${item.timeTakenSeconds.toFixed(1)}s</strong></div>`}</div></div></details>`;
  }).join('')}</div></section>`;
}
const arithmeticOptions = ['addition', 'subtraction', 'multiplication', 'division'];
const trigOptions = ['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'asin', 'acos', 'atan', 'degreesToRadians', 'radiansToDegrees'];
const baseOptions = ['conversion', 'addition', 'subtraction', 'multiplication', 'division', 'modulo'];
const integrationOptions = ['constant', 'linear', 'quadratic', 'substitution', 'parts', 'trig', 'partialFractions', 'numeric', 'inverseTrig'];
const fractionOptions = ['addition', 'subtraction', 'multiplication', 'division'];
const decimalOptions = ['addition', 'subtraction', 'multiplication', 'division'];
const differentiationOptions = ['polynomial', 'product', 'quotient', 'chain', 'trig', 'exponential', 'logarithm'];
const mathNumber = value => `<mn>${escape(value)}</mn>`;
const mathOperator = value => `<mo>${escape(value)}</mo>`;
const answerPrompt = '<mstyle class="answer-prompt"><mo>=</mo><mo>?</mo></mstyle>';
function polynomialMath(integrand) {
  return integrand.replaceAll(' − ', '-').replaceAll(' + ', '+').replaceAll('−', '-').split(/(?=[+-])/).map((term, index) => {
    const [, sign, digits, variable] = /^([+-]?)(\d*)(x²|x)?$/.exec(term);
    const coefficient = variable && (digits === '' || digits === '1') ? '' : mathNumber(digits);
    const symbol = variable === 'x²' ? `<msup><mi>x</mi>${mathNumber(2)}</msup>` : variable === 'x' ? '<mi>x</mi>' : '';
    return `${sign === '-' ? mathOperator('−') : index ? mathOperator('+') : ''}${coefficient}${symbol}`;
  }).join('');
}
function valueMath(label) {
  const value = String(label).replaceAll('-', '−');
  if (value === 'e') return '<mi>e</mi>';
  if (value === 'ln 2') return `<mrow><mi mathvariant="normal">ln</mi>${mathNumber(2)}</mrow>`;
  const degrees = /^(−?\d+)°$/.exec(value);
  if (degrees) return `${mathNumber(degrees[1])}${mathOperator('°')}`;
  const pi = /^(−?)(\d*)π(?:\/(\d+))?$/.exec(value);
  if (pi) {
    const numerator = `<mrow>${pi[1] ? mathOperator('−') : ''}${pi[2] && pi[2] !== '1' ? mathNumber(pi[2]) : ''}<mi>π</mi></mrow>`;
    return pi[3] ? `<mfrac>${numerator}${mathNumber(pi[3])}</mfrac>` : numerator;
  }
  const radical = /^(−?)(\d*)√(\d+)(?:\/(\d+))?$/.exec(value);
  if (radical) {
    const numerator = `<mrow>${radical[1] ? mathOperator('−') : ''}${radical[2] && radical[2] !== '1' ? mathNumber(radical[2]) : ''}<msqrt>${mathNumber(radical[3])}</msqrt></mrow>`;
    return radical[4] ? `<mfrac>${numerator}${mathNumber(radical[4])}</mfrac>` : numerator;
  }
  const fraction = /^(−?)(\d+)\/(\d+)$/.exec(value);
  if (fraction) return `${fraction[1] ? mathOperator('−') : ''}<mfrac>${mathNumber(fraction[2])}${mathNumber(fraction[3])}</mfrac>`;
  return mathNumber(value);
}
const squaredX = `<msup><mi>x</mi>${mathNumber(2)}</msup>`;
function advancedIntegrandMath(math) {
  const { kind, k } = math;
  if (kind === 'substitution') {
    const raised = (body, exponent) => exponent === 1 ? body : `<msup>${body}${mathNumber(exponent)}</msup>`;
    const grouped = body => `<mrow>${mathOperator('(')}${body}${mathOperator(')')}</mrow>`;
    const angle = shifted => `${mathNumber(math.frequency)}<mi>x</mi>${shifted ? `${mathOperator('+')}${valueMath('π/6')}` : ''}`;
    const trig = (fn, exponent = 1, shifted = false) => `${raised(`<mi mathvariant="normal">${fn}</mi>`, exponent)}${grouped(angle(shifted))}`;
    if (math.variant === 'power') {
      const inner = grouped(`${raised('<mi>x</mi>', math.power)}${mathOperator('+')}${mathNumber(math.offset)}`);
      return `${mathNumber(math.outerPower * math.power * k)}${raised('<mi>x</mi>', math.power - 1)}${raised(inner, math.outerPower - 1)}`;
    }
    if (math.variant === 'affine') {
      const inner = grouped(`${math.slope === 1 ? '' : mathNumber(math.slope)}<mi>x</mi>${mathOperator('+')}${mathNumber(math.offset)}`);
      return `${mathNumber(math.outerPower * math.slope * k)}${raised(inner, math.outerPower - 1)}`;
    }
    if (math.variant === 'trigPower') return `${mathNumber(math.frequency * math.power * k)}${trig(math.fn === 'sin' ? 'cos' : 'sin')}${trig(math.fn, math.power - 1)}`;
    if (math.variant === 'trigComposite') {
      const inner = grouped(`${mathNumber(1)}${mathOperator('+')}${trig('sin')}`);
      return `${mathNumber(math.frequency * math.power * k)}${trig('cos')}${raised(inner, math.power - 1)}`;
    }
    if (math.variant === 'trigShifted') return `${mathNumber(math.frequency * math.power * 2 ** math.power * k)}${trig('cos', 1, true)}${trig('sin', math.power - 1, true)}`;
    const exponential = `<msup><mi>e</mi><mi>x</mi></msup>`;
    const inner = grouped(`${exponential}${mathOperator('+')}${mathNumber(1)}`);
    return `${mathNumber(math.power * k)}${exponential}${raised(inner, math.power - 1)}`;
  }
  if (kind === 'parts') return math.variant === 'logarithm' ? `${k === 1 ? '' : mathNumber(k)}<mi mathvariant="normal">ln</mi>${mathOperator('(')}<mi>x</mi>${mathOperator(')')}` : `${k === 1 ? '' : mathNumber(k)}<mi>x</mi><msup><mi>e</mi><mi>x</mi></msup>`;
  if (kind === 'trig') {
    const terms = math.terms.map((term, index) => `${index ? mathOperator('+') : ''}${term.coefficient === 1 ? '' : mathNumber(term.coefficient)}${term.factors.map(([fn, power]) => `${power === 1 ? `<mi mathvariant="normal">${fn}</mi>` : `<msup><mi mathvariant="normal">${fn}</mi>${mathNumber(power)}</msup>`}<mi>x</mi>`).join('')}`).join('');
    const scale = math.overPi ? `<mfrac>${mathNumber(math.scale)}<mi>π</mi></mfrac>` : mathNumber(math.scale);
    return `${scale}${math.terms.length > 1 ? `${mathOperator('(')}${terms}${mathOperator(')')}` : terms}`;
  }
  if (kind === 'partialFractions') return `${mathNumber(k)}${mathOperator('+')}<mfrac><mrow>${mathNumber(math.profile === 1 ? 3 : 4)}<mi>x</mi>${mathOperator('−')}${mathNumber(math.profile === 1 ? 1 : 2)}</mrow><mrow>${mathOperator('(')}<mi>x</mi>${mathOperator('+')}${mathNumber(1)}${mathOperator(')')}${mathOperator('(')}${mathNumber(math.profile === 1 ? 3 : 4)}<mi>x</mi>${mathOperator('+')}${mathNumber(1)}${mathOperator(')')}</mrow></mfrac>`;
  return `<mfrac>${mathNumber(4 * k)}<mrow><mi>π</mi>${mathOperator('(')}${mathNumber(1)}${mathOperator('+')}${squaredX}${mathOperator(')')}</mrow></mfrac>`;
}
function derivativeExpressionMath(math) {
  const x = '<mi>x</mi>';
  const scaledX = coefficient => `${coefficient === 1 ? '' : mathNumber(coefficient)}${x}`;
  const linear = (slope, intercept) => `${scaledX(slope)}${intercept < 0 ? mathOperator('−') : mathOperator('+')}${mathNumber(Math.abs(intercept))}`;
  const grouped = body => `${mathOperator('(')}${body}${mathOperator(')')}`;
  if (math.type === 'polynomial') return `${math.a === 1 ? '' : mathNumber(math.a)}<msup>${x}${mathNumber(math.n)}</msup>${mathOperator('+')}${scaledX(math.b)}${mathOperator('+')}${mathNumber(math.c)}`;
  if (math.type === 'product') return `${grouped(linear(math.a, math.b))}${grouped(linear(math.c, math.d))}`;
  if (math.type === 'quotient') return `<mfrac><mrow>${linear(math.a, math.b)}</mrow><mrow>${linear(math.c, math.d)}</mrow></mfrac>`;
  if (math.type === 'chain') return `<msup><mrow>${grouped(linear(math.a, math.b))}</mrow>${mathNumber(math.n)}</msup>`;
  if (math.type === 'trig') return `${math.amplitude === 1 ? '' : mathNumber(math.amplitude)}<mi mathvariant="normal">${math.fn}</mi>${grouped(`${scaledX(math.frequency)}`)}`;
  if (math.type === 'exponential') return `${math.a === 1 ? '' : mathNumber(math.a)}<msup><mi>e</mi><mrow>${scaledX(math.b)}</mrow></msup>${mathOperator('+')}${scaledX(math.c)}`;
  return `${math.a === 1 ? '' : mathNumber(math.a)}<mi mathvariant="normal">ln</mi>${grouped(linear(math.b, math.c))}`;
}
function formatQuestion(question) {
  let expression;
  if (question.topic === 'fractions' || question.topic === 'decimals') {
    const { left, right, symbol } = question.math;
    const number = value => valueMath(Array.isArray(value) ? value[1] === 1 ? String(value[0]) : value.join('/') : value);
    return `<math class="${question.topic}-math" display="block" aria-label="${escape(question.text)} equals question mark"><mrow>${number(left)}${mathOperator(symbol)}${number(right)}${answerPrompt}</mrow></math>`;
  }
  if (question.topic === 'differentiation') {
    const { math } = question;
    return `<div class="derivative-math"><math display="block" aria-label="${escape(question.text)}"><mrow><mi>f</mi>${mathOperator('(')}<mi>x</mi>${mathOperator(')')}${mathOperator('=')}${derivativeExpressionMath(math)}</mrow></math><math display="block" aria-hidden="true"><mrow><msup><mi>f</mi>${mathOperator('′')}</msup>${mathOperator('(')}${valueMath(String(math.point))}${mathOperator(')')}${answerPrompt}</mrow></math></div>`;
  }
  if (question.topic === 'bases' && question.math) {
    const { kind } = question.math;
    const numeral = (digits, base) => `<msub><mtext>${escape(digits)}</mtext>${mathNumber(base)}</msub>`;
    if (kind === 'conversion') {
      const { source, base, targetBase } = question.math;
      expression = `${numeral(source, base)}${mathOperator('→')}<mstyle class="answer-prompt">${numeral('?', targetBase)}</mstyle>`;
    } else if (kind === 'operation') {
      const { left, right, base, symbol } = question.math;
      expression = `${numeral(left, base)}${mathOperator(symbol)}${numeral(right, base)}${mathOperator('=')}<mstyle class="answer-prompt">${numeral('?', base)}</mstyle>`;
    } else {
      expression = `${mathNumber(question.math.dividend)}<mspace width=".38em"/><mtext>mod</mtext><mspace width=".38em"/>${mathNumber(question.math.modulus)}${answerPrompt}`;
    }
    return `<math display="block" aria-label="${escape(question.text)} equals question mark"><mrow>${expression}</mrow></math>`;
  }
  if (question.topic === 'trig' && question.math?.kind === 'angleConversion') {
    const { input, outputUnit } = question.math;
    return `<math display="block" aria-label="${escape(question.text)}"><mrow>${valueMath(input)}${mathOperator('→')}<mstyle class="answer-prompt">${mathOperator('?')}</mstyle><mtext>${outputUnit === 'rad' ? ' radians' : ' degrees'}</mtext></mrow></math>`;
  }
  if (question.math?.kind === 'numeric') {
    const { rule, lower, upper, intervals, K, a, b, c, cubic } = question.math;
    const fn = `${a}x${cubic ? '³' : '²'}${b ? ` + ${b === 1 ? '' : b}x` : ''}${c ? ` + ${c}` : ''}`;
    const instruction = `${rule === 'trapezoid' ? 'Trapezoid' : 'Midpoint'} error bound · f(x) = ${fn} · [${lower}, ${upper}] · n = ${intervals} · |f″(x)| ≤ ${K}`;
    return `<div class="math-instruction">${instruction}</div><math display="block" aria-label="${escape(question.text)}"><mrow>${mathOperator('|')}<msub><mi>E</mi><mi>${rule === 'trapezoid' ? 'T' : 'M'}</mi></msub>${mathOperator('|')}${mathOperator('≤')}${mathOperator('?')}</mrow></math>`;
  }
  if (question.topic === 'integration' && question.math) {
    const { lower, upper, integrand, kind } = question.math;
    expression = `<msubsup><mo largeop="true">∫</mo>${valueMath(lower)}${valueMath(upper)}</msubsup><mspace width=".12em"/>${kind ? advancedIntegrandMath(question.math) : polynomialMath(integrand)}<mspace width=".18em"/><mi mathvariant="normal">d</mi><mi>x</mi>`;
  } else if (question.topic === 'trig' && question.math) {
    const { fn, angle } = question.math;
    const functionMath = fn.startsWith('a') ? `<msup><mi mathvariant="normal">${escape(fn.slice(1))}</mi>${mathNumber('−1')}</msup>` : `<mi mathvariant="normal">${escape(fn)}</mi>`;
    expression = `${functionMath}${mathOperator('(')}${valueMath(angle)}${mathOperator(')')}`;
  } else {
    const arithmetic = /^(\d+) ([+−×÷]) (\d+)$/.exec(question.text);
    if (!arithmetic) return escape(question.text);
    expression = `${mathNumber(arithmetic[1])}${mathOperator(arithmetic[2])}${mathNumber(arithmetic[3])}`;
  }
  const mathClass = question.topic === 'integration' && question.math?.variant ? ` class="math-${escape(question.math.variant)}"` : '';
  return `<math${mathClass} display="block" aria-label="${escape(question.text)} equals question mark"><mrow>${expression}${answerPrompt}</mrow></math>`;
}
function readyQuestion() {
  return `<math display="block" aria-label="Question starts soon: unknown plus unknown equals unknown"><mrow>${mathOperator('?')}${mathOperator('+')}${mathOperator('?')}${answerPrompt}</mrow></math>`;
}
function topicList(group, options, selected) {
  const labels = { asin: 'sin⁻¹', acos: 'cos⁻¹', atan: 'tan⁻¹', degreesToRadians: 'Degrees → radians', radiansToDegrees: 'Radians → degrees', conversion: 'Base conversion', modulo: 'Modulo', substitution: 'u-substitution', parts: 'By parts', trig: 'Trig powers I–VI', partialFractions: 'Partial fractions', numeric: 'Error estimates', inverseTrig: 'Inverse trig', polynomial: 'Polynomials', product: 'Product rule', quotient: 'Quotient rule', chain: 'Chain rule', exponential: 'Exponential', logarithm: 'Logarithm' };
  const familyGuide = group === 'integration' ? `<details class="topic-explainer"><summary>What are trig families I–VI?</summary><div><span><b>I</b> Odd sin or cos powers</span><span><b>II</b> Even sin or cos powers</span><span><b>III</b> Mixed sin/cos, one odd</span><span><b>IV</b> Mixed sin/cos, both even</span><span><b>V</b> Tan or cot powers</span><span><b>VI</b> Tan·sec or cot·csc, even sec/csc power</span></div></details>` : '';
  return `<label class="select-all"><input type="checkbox" data-select-all="${group}" ${selected.length === options.length ? 'checked' : ''}> Select all ${group}</label><div class="topic-list">${options.map(value => `<label class="topic-option"><input type="checkbox" name="${group}" value="${value}" ${selected.includes(value) ? 'checked' : ''}><span>${group === 'differentiation' && value === 'trig' ? 'Trig derivatives' : labels[value] ?? value[0].toUpperCase() + value.slice(1)}</span></label>`).join('')}</div>${familyGuide}`;
}
function syncSelectAll(form) {
  for (const toggle of form.querySelectorAll('[data-select-all]')) {
    const options = [...form.querySelectorAll(`input[name="${toggle.dataset.selectAll}"]`)];
    const checked = options.filter(option => option.checked).length;
    toggle.checked = checked === options.length;
    toggle.indeterminate = checked > 0 && checked < options.length;
  }
}
function answerControls(question, isReady) {
  if (!isReady && question.choices) return `<div class="choice-grid">${question.choices.map((choice, index) => `<button class="choice-button" type="button" data-choice="${index}" aria-label="Choice ${index + 1}: ${escape(choice)}"><span>${index + 1}</span><math>${valueMath(choice)}</math></button>`).join('')}</div>`;
  return `<form id="answer-form"><input id="answer" data-index="${isReady ? 'ready' : question.index}" name="answer" type="text" inputmode="text" autocomplete="off" spellcheck="false" aria-label="Answer" placeholder="${isReady ? 'Get ready…' : 'Type your answer'}" ${isReady ? 'disabled' : 'autofocus'}><button class="button primary" type="submit" ${isReady ? 'disabled' : ''}>Enter ↵</button></form>`;
}
function currentRegexDraft() {
  const key = `${roomCode}:${state.roundId}:${state.question.index}`;
  if (regexDraft?.key !== key) regexDraft = { key, spans: [], anchor: null };
  return regexDraft;
}
function regexText(text, spans, interactive = false) {
  const owner = index => spans.findIndex(([start, end]) => start <= index && index < end);
  const characters = Array.from(text, (char, index) => {
    const match = owner(index);
    const start = match >= 0 && spans[match][0] === index;
    const end = match >= 0 && spans[match][1] === index + 1;
    const open = start ? `<span class="regex-match" data-regex-match="${match}">` : '';
    const close = end ? '</span>' : '';
    return `${open}<span class="regex-char ${match >= 0 ? 'selected' : ''}" ${interactive ? `data-regex-char="${index}" title="Character ${index + 1}"` : ''}>${escape(char)}${interactive && start ? `<span class="regex-grip start" data-regex-grip="start" data-range="${match}" aria-label="Drag match start"></span>` : ''}${interactive && end ? `<span class="regex-grip end" data-regex-grip="end" data-range="${match}" aria-label="Drag match end"></span>` : ''}</span>${close}`;
  }).join('');
  return `<div class="regex-text ${interactive ? 'interactive' : 'readonly'}" ${interactive ? 'data-regex-text' : ''} aria-label="${escape(text)}">${characters}</div>`;
}
function regexControls(question) {
  const draft = currentRegexDraft();
  const chips = draft.spans.length ? draft.spans.map(([start, end], index) => `<button class="regex-chip" type="button" data-action="regex-remove" data-index="${index}" aria-label="Remove match ${index + 1}: ${escape(question.text.slice(start, end))}">${escape(question.text.slice(start, end))}<span aria-hidden="true">×</span></button>`).join('') : '<span class="regex-empty">No matches selected</span>';
  return `<div class="regex-puzzle"><div class="regex-pattern-label">PYTHON REGEX · SELECT ALL WHOLE MATCHES</div><code class="regex-pattern">/${escape(question.pattern)}/</code>${regexText(question.text, draft.spans, true)}<p class="regex-instruction">Drag across a match, or tap its first and last characters. Drag the blue end bars to adjust.</p><div class="regex-selected"><span>YOUR MATCHES</span><div>${chips}</div></div><div class="regex-submit-row"><button type="button" class="button primary" data-action="regex-submit">Submit matches →</button><span>One submission per question</span></div><details class="regex-manual"><summary>Keyboard selection</summary><form id="regex-manual-form"><label>First character<input type="number" name="start" min="1" max="${question.text.length}" required></label><label>Last character<input type="number" name="end" min="1" max="${question.text.length}" required></label><button class="button secondary">Add match</button></form><small>Character positions begin at 1. Selected spans appear above.</small></details></div>`;
}
function regexSpansWith(next, replaceIndex = -1) {
  const spans = currentRegexDraft().spans.map(span => [...span]);
  if (replaceIndex >= 0) spans.splice(replaceIndex, 1);
  spans.push(next);
  spans.sort((a, b) => a[0] - b[0]);
  return spans.every(([start, end], index) => start < end && (!index || start >= spans[index - 1][1])) ? spans : null;
}
function addRegexSpan(start, end, replaceIndex = -1) {
  const spans = regexSpansWith([start, end], replaceIndex);
  if (!spans) { flash('Matches cannot overlap. Adjust or remove an existing match.'); return; }
  if (spans.length > 12) { flash('Too many selected matches. Remove one before adding another.'); return; }
  currentRegexDraft().spans = spans;
  currentRegexDraft().anchor = null;
  render();
}
function paintRegexPreview(start, end, excludeRange = -1) {
  const text = document.querySelector('[data-regex-text]');
  if (!text) return;
  for (const match of text.querySelectorAll('[data-regex-match]')) match.classList.toggle('editing', Number(match.dataset.regexMatch) === excludeRange);
  for (const char of text.querySelectorAll('[data-regex-char]')) {
    const index = Number(char.dataset.regexChar);
    char.classList.toggle('selected', currentRegexDraft().spans.some(([left, right], owner) => owner !== excludeRange && left <= index && index < right));
    char.classList.toggle('preview', start <= index && index < end);
  }
}
function choiceFeedbackMarkup() {
  if (!choiceFeedback || choiceFeedback.until <= Date.now() || state?.room.status !== 'playing') return '';
  return `<div class="choice-feedback ${choiceFeedback.correct ? 'correct' : 'incorrect'}" role="status">${choiceFeedback.correct ? '✓ Correct +1' : '× Incorrect'}</div>`;
}
function showChoiceFeedback(correct) {
  const feedback = { correct, until: Date.now() + 900 };
  choiceFeedback = feedback;
  document.querySelector('.play-card .choice-feedback')?.remove();
  document.querySelector('.play-card')?.insertAdjacentHTML('beforeend', choiceFeedbackMarkup());
  setTimeout(() => {
    if (choiceFeedback !== feedback) return;
    choiceFeedback = null;
    document.querySelector('.play-card .choice-feedback')?.remove();
  }, 900);
}
function celebrateResults() {
  if (state?.room.status !== 'results' || state.roundId === celebratedRoundId) return;
  celebratedRoundId = state.roundId;
  const winners = state.summary?.winners ?? [];
  if (!winners.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (state.you && !state.you.hostOnly && !winners.some(winner => winner.id === state.you.id)) return;
  document.querySelector('.confetti')?.remove();
  const burst = document.createElement('div');
  burst.className = 'confetti';
  burst.setAttribute('aria-hidden', 'true');
  burst.innerHTML = Array.from({ length: 28 }, (_, i) => `<i style="--x:${Math.round((i * 37 % 29 - 14) * 2.6)}vw;--delay:${(i % 7) * 40}ms;--turn:${(i % 2 ? 1 : -1) * (180 + i * 17)}deg;--hue:${[43, 154, 205, 272][i % 4]}"></i>`).join('');
  document.body.append(burst);
  setTimeout(() => burst.remove(), 2400);
}
function difficultyControl(subject, selected) {
  const levels = subject === 'arithmetic' ? ['easy', 'medium', 'hard', 'custom'] : ['easy', 'medium', 'hard'];
  return `<div class="difficulty-setting"><div class="difficulty-control" role="group" aria-label="${subject} difficulty">${levels.map(level => `<label title="${escape(difficultyDescriptions[subject][level])}"><input type="radio" name="${subject}-difficulty" value="${level}" ${selected === level ? 'checked' : ''}><span>${level}</span></label>`).join('')}</div><p class="difficulty-summary" data-difficulty-summary="${subject}">${difficultyDescriptions[subject][selected]}</p></div>`;
}
const difficultyDescriptions = {
  arithmetic: { easy: '2–20 for +/−; factors 2–12.', medium: '2–100 for +/−; factors up to 12 × 100.', hard: '2–300 for +/−; factors up to 20 × 200.', custom: 'Choose your own operand and factor ranges below.' },
  trig: { easy: 'First-quadrant unit-circle angles.', medium: 'Standard angles around the full circle.', hard: 'Full circle, negative angles, and angles beyond 2π.' },
  bases: { easy: 'Bases 2, 8, 10; values to 31 and small remainders.', medium: 'Adds base 16; values to 127 and larger remainders.', hard: 'Adds bases 3, 5, and 12; values to 255 and tougher modulo.' },
  regex: { easy: 'Word endings, two-digit numbers, and capitalized words.', medium: 'Exact word lengths, alternation, prefixes, and code formats.', hard: 'Favors lookbehind, backreferences, negative lookahead, and negated classes.' },
  integration: { easy: 'Polynomial bounds to 3; basic u-sub; odd trig families I and III; quadratic error bounds.', medium: 'Bounds to 4; scaled trig u-sub (including sin(3x)); trig families I–IV.', hard: 'Bounds to 5; phase-shifted trig and deeper polynomial/exp u-sub; all six trig families.' },
  fractions: { easy: 'Proper positive fractions with denominators up to 6.', medium: 'Adds improper fractions; denominators up to 9.', hard: 'Includes negative fractions; denominators up to 12.' },
  decimals: { easy: 'Tenths and short exact products or quotients.', medium: 'Hundredths and larger values.', hard: 'Thousandths for +/−; longer exact products and quotients.' },
  differentiation: { easy: 'Small coefficients and points; numeric derivative answers.', medium: 'Larger coefficients and negative evaluation points.', hard: 'Higher polynomial powers and more demanding coefficients.' },
};
function updateDifficultySummaries(form) {
  for (const node of form.querySelectorAll('[data-difficulty-summary]')) {
    const subject = node.dataset.difficultySummary;
    const level = form.querySelector(`input[name="${subject}-difficulty"]:checked`)?.value;
    if (level) node.textContent = difficultyDescriptions[subject][level];
  }
  const custom = form.querySelector('[data-custom-ranges]');
  if (custom) {
    custom.hidden = form.querySelector('input[name="arithmetic-difficulty"]:checked')?.value !== 'custom';
    for (const input of custom.querySelectorAll('input')) input.disabled = custom.hidden;
  }
}
function customRangeControls(ranges) {
  const groups = [
    ['addition', 'Addition operands', 0],
    ['subtraction', 'Subtraction operands', 0],
    ['multiplicationFirst', 'Multiplication · first factor', 1],
    ['multiplicationSecond', 'Multiplication · second factor', 1],
    ['divisionFirst', 'Division · first factor', 1],
    ['divisionSecond', 'Division · second factor', 1],
  ];
  return `<div class="custom-ranges" data-custom-ranges ${state.settings.arithmetic.difficulty === 'custom' ? '' : 'hidden'}><p class="settings-note">Set each operation independently, up to 10,000. Division uses two factors to make an exact whole-number quotient; subtraction stays nonnegative.</p><div class="custom-range-grid">${groups.map(([key, label, min]) => `<div class="custom-range-group"><strong>${label}</strong><label>Min<input type="number" name="range-${key}-min" min="${min}" max="10000" step="1" value="${escape(ranges[key]?.[0] ?? min)}" required></label><label>Max<input type="number" name="range-${key}-max" min="${min}" max="10000" step="1" value="${escape(ranges[key]?.[1] ?? 100)}" required></label></div>`).join('')}</div></div>`;
}
function fractionDecimalSettings(settings) {
  return `<div class="subject-box" id="settings-fractions" tabindex="-1"><div class="subject-heading"><div><span class="panel-label">NUMBER SENSE</span><h3>Fraction arithmetic</h3></div>${difficultyControl('fractions', settings.fractions.difficulty)}</div>${topicList('fractions', fractionOptions, settings.fractions.types)}<p class="settings-note">Add, subtract, multiply, or divide fractions. Type a reduced fraction, integer, or equivalent decimal.</p></div><div class="subject-box" id="settings-decimals" tabindex="-1"><div class="subject-heading"><div><span class="panel-label">NUMBER SENSE</span><h3>Decimal arithmetic</h3></div>${difficultyControl('decimals', settings.decimals.difficulty)}</div>${topicList('decimals', decimalOptions, settings.decimals.types)}<p class="settings-note">Exact decimal calculations with short typed answers. Division always has a terminating decimal answer.</p></div>`;
}
function differentiationSettings(settings) {
  return `<div class="subject-box" id="settings-differentiation" tabindex="-1"><div class="subject-heading"><div><span class="panel-label">AP CALCULUS · DERIVATIVES</span><h3>Differentiation</h3></div>${difficultyControl('differentiation', settings.differentiation.difficulty)}</div>${topicList('differentiation', differentiationOptions, settings.differentiation.types)}<p class="settings-note">Find the derivative at the shown point. Answers are short integers; topics cover polynomial, product, quotient, chain, trig, exponential, and logarithmic rules.</p></div>`;
}
function roomSettingsControls(room) {
  const duration = `<label ${room.practice ? 'data-practice-duration' : ''}>Round length<select name="duration">${durations.map(value => `<option value="${value}" ${room.duration === value ? 'selected' : ''}>${durationLabel(value)}</option>`).join('')}</select></label>`;
  if (room.practice) return `<div class="settings-row practice-settings-row"><label>Practice timer<select name="untimed"><option value="false" ${room.untimed ? '' : 'selected'}>Timed</option><option value="true" ${room.untimed ? 'selected' : ''}>Untimed</option></select></label>${duration}<p class="settings-note">Untimed practice has no round countdown. Finish whenever you like; question times are still recorded. Sessions end after 500 questions.</p></div>`;
  return `<div class="settings-row"><label>Room name<input name="roomName" maxlength="40" value="${escape(room.name)}" required></label>${duration}<label>Player limit<select name="capacity">${[2, 5, 10, 20, 30].filter(value => value >= room.players).map(value => `<option value="${value}" ${room.capacity === value ? 'selected' : ''}>${value} players</option>`).join('')}</select></label></div>`;
}
function updatePracticeTimer(form) {
  const duration = form.querySelector('[data-practice-duration]');
  if (duration) duration.hidden = (form.elements.namedItem('untimed')?.value ?? form.elements.namedItem('mode')?.value) === 'true' || form.elements.namedItem('mode')?.value === 'untimed';
}
function settingsNavigation() {
  const groups = [
    ['Arithmetic', 'arithmetic'], ['Fractions', 'fractions'], ['Decimals', 'decimals'],
    ['Trigonometry', 'trig'], ['Number systems', 'bases'], ['Differentiation', 'differentiation'],
    ['Integrals', 'integration'], ['Regex', 'regex'],
  ];
  return `<nav class="settings-nav side-card" aria-label="Jump to topic settings"><span class="side-heading">TOPIC INDEX</span><div>${groups.map(([label, id]) => `<button type="button" data-settings-jump="settings-${id}">${label}<span aria-hidden="true">↓</span></button>`).join('')}</div><div class="settings-nav-actions"><button type="button" data-settings-jump="settings-save">Go to save ↓</button><button type="submit" form="settings-form">Save settings →</button><button type="button" data-settings-jump="settings-top">Back to top ↑</button></div></nav>`;
}
function settingsPanel(room) {
  const settings = state.settings;
  const skipSetting = `<label>Personal skips per round<select name="skipLimit">${Array.from({ length: 11 }, (_, value) => `<option value="${value}" ${settings.skipLimit === value ? 'selected' : ''}>${value === 0 ? 'Off' : value}</option>`).join('')}</select></label>`;
  return `<section class="settings-card" id="settings-top" tabindex="-1"><div class="eyebrow">HOST CONTROLS</div><h2>${room.practice ? 'Practice settings' : 'Room settings'}</h2><p class="settings-intro">${room.practice ? 'Choose your topics and timer for this session.' : 'Choose math and experimental CS questions for the next round.'}</p><form id="settings-form">${roomSettingsControls(room)}<div class="round-options">${skipSetting}<p class="settings-note">Each player gets this many skips at the start of a round. Skipping gives no point and has no penalty other than losing the streak.</p></div>${room.practice ? '' : `<label class="checkline"><input type="checkbox" name="public" ${state.room.public ? 'checked' : ''}> Show in public rooms</label><p class="settings-note settings-save-note">Room visibility and question choices take effect when you save. Then you can start the round from the lobby.</p>`}<div class="subject-divider">MATH TOPICS</div><div class="subject-box" id="settings-arithmetic" tabindex="-1"><div class="subject-heading"><div><span class="panel-label">ORIGINAL ZETAMAC</span><h3>Arithmetic</h3></div>${difficultyControl('arithmetic', settings.arithmetic.difficulty)}</div>${topicList('arithmetic', arithmeticOptions, settings.arithmetic.operations)}${customRangeControls(settings.arithmetic.customRanges ?? { addition: [2, 100], subtraction: [2, 100], multiplicationFirst: [2, 12], multiplicationSecond: [2, 100], divisionFirst: [2, 12], divisionSecond: [2, 100] })}</div>${fractionDecimalSettings(settings)}<div class="subject-box" id="settings-trig" tabindex="-1"><div class="subject-heading"><div><span class="panel-label">AP PRECALCULUS</span><h3>Trigonometry</h3></div>${difficultyControl('trig', settings.trig.difficulty)}</div>${topicList('trig', trigOptions, settings.trig.functions)}<div class="trig-controls"><label>Answer format<select name="trig-format"><option value="frq" ${(settings.trig.format ?? 'frq') === 'frq' ? 'selected' : ''}>Type answer (FRQ)</option><option value="mcq" ${settings.trig.format === 'mcq' ? 'selected' : ''}>Four choices (MCQ)</option></select></label><label>Angle unit<select name="trig-unit"><option value="radians" ${(settings.trig.unit ?? 'radians') === 'radians' ? 'selected' : ''}>Radians</option><option value="degrees" ${settings.trig.unit === 'degrees' ? 'selected' : ''}>Degrees</option></select></label></div><p class="settings-note">Common unit-circle angles; asin, acos, and atan use principal values. In MCQ, a wrong choice skips the question.</p></div><div class="subject-box" id="settings-bases" tabindex="-1"><div class="subject-heading"><div><span class="panel-label">NUMBER SYSTEMS</span><h3>Different bases & modulo</h3></div>${difficultyControl('bases', settings.bases?.difficulty ?? 'easy')}</div>${topicList('bases', baseOptions, settings.bases?.types ?? [])}<p class="settings-note">Convert between bases, calculate in the shown base, or find a decimal remainder. Type only the answer digits; A–F work for hexadecimal.</p></div>${differentiationSettings(settings)}<div class="subject-box" id="settings-integration" tabindex="-1"><div class="subject-heading"><div><span class="panel-label">AP CALCULUS</span><h3>Definite integrals</h3></div>${difficultyControl('integration', settings.integration?.difficulty ?? 'easy')}</div>${topicList('integration', integrationOptions, settings.integration?.types ?? [])}<p class="settings-note">Definite integrals with short integer answers. Trig covers six power families by difficulty; numerical asks for trapezoid or midpoint error bounds. Parts, partial fractions, and inverse trig use compact fixed families.</p></div><div class="subject-divider cs-divider">COMPUTER SCIENCE <span>EXPERIMENTAL</span></div><div class="subject-box cs-subject" id="settings-regex" tabindex="-1"><div class="subject-heading"><div><span class="panel-label">PYTHON REGULAR EXPRESSIONS</span><h3>Regex match selection</h3></div>${difficultyControl('regex', settings.regex?.difficulty ?? 'easy')}</div><label class="topic-option cs-option"><input type="checkbox" name="regex-enabled" ${settings.regex?.enabled ? 'checked' : ''}><span>Include regex questions</span></label><p class="settings-note">Select every non-overlapping whole match in a short passage. Patterns use an ASCII-only Python-compatible subset. Submit once per question.</p></div><div class="settings-actions" id="settings-save" tabindex="-1"><button class="button primary" type="submit">Save settings →</button></div></form></section>`;
}
function render() {
  if (!roomCode || !state) return home();
  const previousSettings = document.querySelector('#settings-form');
  const draftSettings = previousSettings ? new FormData(previousSettings) : null;
  if (previousSettings) for (const input of previousSettings.querySelectorAll('[data-custom-ranges] input')) draftSettings.set(input.name, input.value);
  const familyGuideOpen = document.querySelector('.topic-explainer')?.open ?? false;
  const topicsOpen = document.querySelector('.room-topics')?.open ?? false;
  const oldInput = document.querySelector('#answer');
  const oldValue = oldInput?.value ?? '';
  const oldIndex = oldInput?.dataset.index;
  const focused = document.activeElement === oldInput;
  const room = state.room;
  const isHost = state.you?.id === state.hostId;
  const isReady = room.status === 'ready';
  const isPlaying = room.status === 'playing';
  const isResults = room.status === 'results';
  const isParticipant = Boolean(state.you && !state.you.hostOnly);
  const showingSettings = isHost && settingsOpen && (room.status === 'lobby' || isResults);
  const focusActive = focusMode && (isReady || isPlaying) && isParticipant;
  const skipControl = isPlaying && isParticipant && state.settings.skipLimit > 0 ? `<div class="skip-control"><button type="button" class="skip-button" data-action="skip" ${state.you.skipsRemaining > 0 ? '' : 'disabled'}>Skip question →</button><span>${state.you.skipsRemaining} of ${state.settings.skipLimit} skips left</span></div>` : '';
  const watchingRound = (isReady || isPlaying) && !isParticipant;
  const awaitingResults = isPlaying && state.endsAt !== null && Date.now() - offset >= state.endsAt;
  const showJoin = !room.practice && !state.you && !spectator && room.status === 'lobby' && room.players < room.capacity;
  const banner = `<div class="room-kicker"><span class="live-dot"></span> ${room.practice ? 'SOLO PRACTICE' : room.status === 'closed' ? 'ROOM ENDED' : isReady ? 'ROUND STARTING' : isPlaying ? 'ROUND IN PROGRESS' : isResults ? 'ROUND COMPLETE' : 'WAITING ROOM'} ${room.practice ? '' : `<span class="divider">/</span> ${escape(room.code)}`}</div>`;
  const hostLobbyActions = isHost ? `<button class="button secondary" data-action="settings">Edit settings</button><button class="button primary" data-action="start" ${room.players ? '' : 'disabled title="Waiting for a player"'}>${room.practice ? 'Start practice' : 'Start round'} →</button>` : '';
  if (room.status === 'closed') {
    app.innerHTML = `${header()}<main class="room-wrap ended-wrap"><section class="play-card ended-card"><div class="eyebrow">ROOM ENDED</div><h1>${escape(room.name)}</h1><p>${escape(state.closeReason || 'This room has ended.')}</p><a class="button primary" href="#">Back to home →</a></section></main>${toast()}`;
    return;
  }
  let main;
  if (showingSettings) {
    main = settingsPanel(room);
  } else if (showJoin) {
    main = `<section class="panel join-card"><div class="panel-label">JOIN THIS ROOM</div><h2>${escape(room.name)}</h2><p>${room.players} of ${room.capacity} players are here.</p><form id="join-form"><input type="hidden" name="code" value="${room.code}"><label>Your name<input name="name" maxlength="24" minlength="2" required autocomplete="nickname" autofocus placeholder="Your name"></label><button class="button primary">Join room →</button></form></section>`;
  } else if (!state.you && !spectator) {
    main = `<section class="panel join-card"><h2>Room is underway</h2><p>Players can join before the round begins. You can watch this one live.</p><a class="button primary" href="#spectate/${room.code}">Watch round →</a></section>`;
  } else if (awaitingResults) {
    main = `<section class="play-card results-card sync-card"><div class="eyebrow">TIME’S UP</div><h2>Finalizing results…</h2><p>Scores are syncing with the server.</p></section>`;
  } else if ((isReady || isPlaying) && isParticipant) {
    if (!isReady && state.question.topic === 'regex') {
      main = `<section class="play-card regex-play-card"><div class="play-top"><span>YOUR QUESTION <b>${String(state.question.index + 1).padStart(2, '0')}</b></span><span>YOUR SCORE <b>${state.you.score}</b></span><span class="play-streak ${state.you.streak >= 2 ? 'hot' : ''}">STREAK <b>${state.you.streak}</b></span></div>${regexControls(state.question)}${skipControl}</section>`;
    } else main = `<section class="play-card"><div class="play-top"><span>YOUR QUESTION <b>${isReady ? '01' : String(state.question.index + 1).padStart(2, '0')}</b></span><span>YOUR SCORE <b>${state.you.score}</b></span><span class="play-streak ${state.you.streak >= 2 ? 'hot' : ''}">STREAK <b>${state.you.streak}</b></span></div><div class="question ${!isReady && state.question.topic === 'integration' ? `question-integral question-${state.question.math?.kind ?? 'polynomial'}` : !isReady && state.question.topic === 'bases' ? 'question-bases' : ''}">${isReady ? readyQuestion() : formatQuestion(state.question)}</div>${answerControls(state.question, isReady)}${skipControl}<p class="hint">${isReady ? `Round begins in <strong data-clock>${clock()}</strong>. The first question appears at the start.` : state.question.choices ? 'Press 1–4 or click an answer. One choice per question.' : state.question.topic === 'trig' ? 'Auto-checks as you type. Use 1/2, sqrt(2)/2, pi/6, or degrees as a number.' : state.question.topic === 'bases' ? state.question.math?.kind === 'modulo' ? 'Find the decimal remainder.' : 'Type answer digits only (A–F for hex). The base is shown under the question mark.' : 'Auto-checks as you type. Enter also works.'}</p>${choiceFeedbackMarkup()}</section>`;
  } else if (isReady || isPlaying) {
    main = graphCard(true);
  } else if (isResults) {
    main = `<section class="play-card results-card">${resultSummary()}${isHost ? `<div class="results-actions"><button class="button primary" data-action="start">${room.practice ? 'Practice again' : 'Play another round'} →</button><button class="button secondary" data-action="settings">Edit settings</button></div>` : state.you ? '<p class="hint">Waiting for the host to start another round.</p>' : ''}</section>`;
  } else if (room.practice) {
    main = `<section class="play-card lobby-card"><div class="eyebrow">SOLO PRACTICE</div><h2>Ready when you are.</h2><p>${room.untimed ? 'No round countdown. Finish when you want and review your question times.' : `${durationLabel(room.duration)} of practice, with a review when time is up.`}</p><div class="lobby-actions">${hostLobbyActions}</div></section>`;
  } else {
    main = `<section class="play-card lobby-card"><div class="eyebrow">GET READY</div><h2>${spectator ? 'Watching the room.' : state.you?.hostOnly ? 'Ready to host.' : 'Your room is ready.'}</h2><p>${spectator ? 'The leaderboard and live progress will appear when the round starts.' : state.you?.hostOnly ? 'Share the code and project this screen. You will manage the round without answering questions.' : 'Share the code with friends. Everyone starts together.'}</p><div class="share-code">${escape(room.code)}</div><div class="lobby-actions"><button class="button secondary" data-action="copy">Copy invite link</button>${hostLobbyActions}</div>${isHost && !room.players ? '<p class="hint">At least one player must join before you can start.</p>' : !isHost && !spectator ? '<p class="hint">Waiting for the host to start the round.</p>' : ''}</section>`;
  }
  const roomActions = spectator || !state.you ? '<button class="room-action" data-action="leave-view">← Leave view</button>' : room.practice ? `<div class="room-actions"><button class="room-action" data-action="leave">← Exit practice</button>${isPlaying ? '<button class="room-action danger-text" data-action="finish">Finish practice</button>' : ''}</div>` : `<div class="room-actions"><button class="room-action" data-action="leave">← Leave room</button>${isHost ? '<button class="room-action danger-text" data-action="close">End room</button>' : ''}</div>`;
  const focusControl = (isReady || isPlaying) && isParticipant ? `<button class="focus-toggle" type="button" data-action="focus" aria-pressed="${focusActive}">${focusActive ? 'Exit focus' : 'Focus mode'}</button>` : '';
  const leaderboardPanel = `<section class="side-card"><div class="side-heading"><span>${isResults ? 'FINAL STANDINGS' : 'LIVE LEADERBOARD'}</span><b>${room.players} PLAYERS</b></div>${leaderboard()}${spectator || state.you?.hostOnly ? '' : `<a class="spectator-link" href="#spectate/${room.code}">Open spectator view ↗</a>`}</section>`;
  const sidebar = showingSettings ? `<aside class="settings-sidebar">${room.practice ? '' : leaderboardPanel}${settingsNavigation()}</aside>` : room.practice ? '' : leaderboardPanel;
  const roomTime = room.practice ? `${room.untimed ? 'Untimed' : durationLabel(room.duration)} · Individual practice` : `${room.players} / ${room.capacity} players · ${durationLabel(room.duration)} rounds · ${room.public ? 'Public room' : 'Private room'}`;
  const timerLabel = isReady ? 'STARTING IN' : isPlaying ? room.untimed ? 'ELAPSED' : 'TIME LEFT' : isResults ? 'ROUND OVER' : 'READY WHEN YOU ARE';
  const timerValue = isReady || isPlaying ? clock() : isResults ? room.practice ? formatClock(Math.max(0, Math.floor(((state.endsAt ?? state.startsAt) - state.startsAt) / 1000))) : '00:00' : room.untimed ? '00:00' : formatClock(room.duration);
  app.innerHTML = `${header()}<main class="room-wrap ${focusActive ? 'focus-mode' : ''}"><div class="room-heading"><div>${banner}<h1>${escape(room.name)}</h1><p>${roomTime}</p></div><div class="timer-box"><small>${timerLabel}</small><strong data-clock>${timerValue}</strong></div></div>${timeProgress()}${selectedTopics()}<div class="room-toolbar">${focusControl}${focusActive && room.practice && isPlaying ? '<button class="focus-toggle" type="button" data-action="finish">Finish practice</button>' : ''}${roomActions}</div><div class="game-grid ${watchingRound ? 'spectator-layout' : ''} ${showingSettings ? 'settings-layout' : ''} ${room.practice ? 'practice-layout' : ''} ${focusActive ? 'focus-layout' : ''}">${main}${sidebar}</div>${(isReady || isPlaying || isResults) && !watchingRound && !room.untimed && !focusActive ? graphCard() : ''}${isResults && isParticipant ? reviewCard() : ''}${room.practice ? '' : `<div class="room-bottom"><span>Room code ${room.code}</span></div>`}</main>${toast()}`;
  if (draftSettings) {
    const form = document.querySelector('#settings-form');
    if (form) for (const control of form.elements) {
      if (!control.name) continue;
      if (control.type === 'checkbox' || control.type === 'radio') control.checked = draftSettings.getAll(control.name).includes(control.value);
      else if ([...control.options ?? []].length && ![...control.options].some(option => option.value === draftSettings.get(control.name))) continue;
      else if (draftSettings.has(control.name)) control.value = draftSettings.get(control.name);
    }
  }
  const settingsForm = document.querySelector('#settings-form');
  if (settingsForm) { syncSelectAll(settingsForm); updateDifficultySummaries(settingsForm); updatePracticeTimer(settingsForm); const guide = settingsForm.querySelector('.topic-explainer'); if (guide) guide.open = familyGuideOpen; }
  const topicDetails = document.querySelector('.room-topics');
  if (topicDetails) topicDetails.open = topicsOpen;
  const input = document.querySelector('#answer');
  if (input) {
    if (oldIndex === input.dataset.index) input.value = oldValue;
    if (!input.disabled && (focused || !oldInput || oldInput.disabled || oldIndex !== input.dataset.index)) input.focus();
  }
  if (state.question?.topic === 'regex' && regexDraft?.key === `${roomCode}:${state.roundId}:${state.question.index}` && regexDraft.anchor !== null) paintRegexPreview(regexDraft.anchor, regexDraft.anchor + 1);
}
function connect() {
  if (stream) stream.close();
  const query = token() ? `?token=${encodeURIComponent(token())}` : '';
  const connection = new EventSource(`/api/rooms/${roomCode}/events${query}`);
  stream = connection;
  connection.onmessage = event => {
    if (stream !== connection) return;
    const incoming = JSON.parse(event.data);
    if (incoming.type === 'removed') {
      connection.close();
      localStorage.removeItem(sessionKey(roomCode));
      location.hash = '';
      return;
    }
    const keepRegexDrag = regexPointer && incoming.room.status === 'playing' && incoming.question?.topic === 'regex' && regexPointer.key === `${roomCode}:${incoming.roundId}:${incoming.question.index}`;
    if (state?.room.status !== incoming.room.status && ['ready', 'playing'].includes(incoming.room.status)) notice = '';
    state = incoming;
    offset = Date.now() - state.serverTime;
    if (state.room.status === 'closed') { connection.close(); localStorage.removeItem(sessionKey(roomCode)); }
    if (!keepRegexDrag) render();
    celebrateResults();
  };
  connection.onerror = () => { if (stream === connection && state) flash('Connection interrupted. Reconnecting…'); };
}
async function refreshPhase() {
  if (phaseRefreshInFlight || Date.now() - lastPhaseRefreshAt < 500 || !roomCode) return;
  phaseRefreshInFlight = true;
  lastPhaseRefreshAt = Date.now();
  const code = roomCode;
  const roundId = state.roundId;
  const savedToken = token();
  try {
    const query = savedToken ? `?token=${encodeURIComponent(savedToken)}` : '';
    const response = await fetch(`/api/rooms/${code}${query}`);
    if (!response.ok) return;
    const fresh = await response.json();
    if (roomCode !== code || state?.roundId !== roundId || state?.room.status === 'closed') return;
    state = fresh;
    offset = Date.now() - state.serverTime;
    render();
    celebrateResults();
  } catch { /* The live connection or a later refresh can deliver the result. */ }
  finally { phaseRefreshInFlight = false; }
}
async function navigate() {
  const navigation = ++navigationId;
  stopHeroTypewriter();
  if (stream) { stream.close(); stream = null; }
  state = null; notice = '';
  const match = location.hash.match(/^#(room|spectate)\/([A-Za-z2-9]{6})$/);
  if (!match) return home();
  roomCode = match[2].toUpperCase(); spectator = match[1] === 'spectate';
  app.innerHTML = `${header()}<main class="loading">Opening room…</main>`;
  try {
    const response = await fetch(`/api/rooms/${roomCode}${token() ? `?token=${encodeURIComponent(token())}` : ''}`);
    const data = await response.json();
    if (navigation !== navigationId) return;
    if (!response.ok) throw new Error(data.error);
    state = data; offset = Date.now() - state.serverTime; if (state.room.status === 'closed') localStorage.removeItem(sessionKey(roomCode)); settingsOpen = Boolean(state.you?.id === state.hostId && state.room.status === 'lobby'); render(); celebrateResults(); if (state.room.status !== 'closed') connect();
  } catch (error) { if (navigation === navigationId) app.innerHTML = `${header()}<main class="loading"><h2>${escape(error.message)}</h2><a href="#">← Back to home</a></main>`; }
}
document.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  try {
    if (form.id === 'create-form') {
      const fields = new FormData(form);
      const data = await request('/api/rooms', { name: fields.get('name'), roomName: fields.get('roomName'), duration: Number(fields.get('duration')), capacity: Number(fields.get('capacity')), public: fields.has('public'), hostOnly: fields.has('hostOnly') });
      localStorage.setItem(sessionKey(data.code), data.token); location.hash = `room/${data.code}`;
    } else if (form.id === 'practice-form') {
      const fields = new FormData(form);
      const data = await request('/api/rooms', { name: fields.get('name'), roomName: 'Solo practice', duration: Number(fields.get('duration')), capacity: 1, public: false, practice: true, untimed: fields.get('mode') === 'untimed' });
      localStorage.setItem(sessionKey(data.code), data.token); location.hash = `room/${data.code}`;
    } else if (form.id === 'join-form') {
      const fields = new FormData(form);
      const code = String(fields.get('code')).trim().toUpperCase();
      if (!/^[A-Z2-9]{6}$/.test(code)) throw new Error('Enter a valid six-character room code.');
      const data = await request(`/api/rooms/${code}/join`, { name: fields.get('name') });
      localStorage.setItem(sessionKey(code), data.token);
      if (location.hash === `#room/${code}`) navigate(); else location.hash = `room/${code}`;
    } else if (form.id === 'settings-form') {
      const fields = new FormData(form);
      const settings = {
        skipLimit: Number(fields.get('skipLimit')),
        arithmetic: { operations: fields.getAll('arithmetic'), difficulty: fields.get('arithmetic-difficulty'), customRanges: fields.get('arithmetic-difficulty') === 'custom' ? Object.fromEntries(['addition', 'subtraction', 'multiplicationFirst', 'multiplicationSecond', 'divisionFirst', 'divisionSecond'].map(key => [key, [Number(fields.get(`range-${key}-min`)), Number(fields.get(`range-${key}-max`))]])) : state.settings.arithmetic.customRanges },
        trig: { functions: fields.getAll('trig'), difficulty: fields.get('trig-difficulty'), format: fields.get('trig-format'), unit: fields.get('trig-unit') },
        bases: { types: fields.getAll('bases'), difficulty: fields.get('bases-difficulty') },
        integration: { types: fields.getAll('integration'), difficulty: fields.get('integration-difficulty') },
        fractions: { types: fields.getAll('fractions'), difficulty: fields.get('fractions-difficulty') },
        decimals: { types: fields.getAll('decimals'), difficulty: fields.get('decimals-difficulty') },
        differentiation: { types: fields.getAll('differentiation'), difficulty: fields.get('differentiation-difficulty') },
        regex: { enabled: fields.has('regex-enabled'), difficulty: fields.get('regex-difficulty') },
      };
      if (settings.arithmetic.difficulty === 'custom' && Object.values(settings.arithmetic.customRanges).some(([min, max]) => min > max)) throw new Error('Each custom minimum must be at or below its maximum.');
      await request(`/api/rooms/${roomCode}/settings`, { token: token(), name: state.room.practice ? state.room.name : fields.get('roomName'), duration: Number(fields.get('duration')), capacity: state.room.practice ? 1 : Number(fields.get('capacity')), public: state.room.practice ? false : fields.has('public'), untimed: state.room.practice && fields.get('untimed') === 'true', settings });
      settingsOpen = false;
      flash(state.room.practice ? 'Settings saved. Start practice when ready.' : 'Settings saved. Start the round when everyone is ready.');
    } else if (form.id === 'answer-form') {
      await checkAnswer();
    } else if (form.id === 'regex-manual-form') {
      const fields = new FormData(form);
      const start = Number(fields.get('start')), end = Number(fields.get('end'));
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end > state.question.text.length || start > end) throw new Error('Enter a valid first and last character.');
      addRegexSpan(start - 1, end);
    }
  } catch (error) { flash(error.message); }
});
async function checkAnswer() {
  const input = document.querySelector('#answer');
  if (!input || state?.room.status !== 'playing' || !state.question) return;
  const answer = input.value.trim();
  if (!answer) return;
  const index = state.question.index, roundId = state.roundId;
  const key = `${roundId}:${index}:${answer}`;
  if (key === lastAttemptedKey) return;
  lastAttemptedKey = key;
  try {
    const result = await request(`/api/rooms/${roomCode}/answer`, { token: token(), answer, index, roundId });
    if (result.correct) {
      const current = document.querySelector('#answer');
      if (current?.dataset.index === String(index)) current.value = '';
    }
  } catch (error) {
    if (lastAttemptedKey === key) lastAttemptedKey = '';
    if (error.message !== 'Question changed.' && error.message !== 'This round is over.') flash(error.message);
  }
}
async function chooseAnswer(choice) {
  if (choicePending || state?.room.status !== 'playing' || !state.question?.choices) return;
  const index = state.question.index, roundId = state.roundId;
  choicePending = true;
  try {
    const result = await request(`/api/rooms/${roomCode}/answer`, { token: token(), choice, index, roundId });
    if (state?.roundId === roundId && state.room.status === 'playing') showChoiceFeedback(result.correct);
  } catch (error) {
    if (error.message !== 'Question changed.' && error.message !== 'This round is over.') flash(error.message);
  } finally { choicePending = false; }
}
async function skipQuestion() {
  if (skipPending || state?.room.status !== 'playing' || !state.question || !state.you?.skipsRemaining) return;
  const index = state.question.index, roundId = state.roundId;
  skipPending = true;
  const button = document.querySelector('[data-action="skip"]');
  if (button) button.disabled = true;
  try {
    await request(`/api/rooms/${roomCode}/skip`, { token: token(), index, roundId });
  } catch (error) {
    if (error.message !== 'Question changed.' && error.message !== 'This round is over.') flash(error.message);
  } finally {
    skipPending = false;
    const current = document.querySelector('[data-action="skip"]');
    if (current && state?.question?.index === index && state.you?.skipsRemaining) current.disabled = false;
  }
}
async function submitRegex() {
  if (regexPending || state?.room.status !== 'playing' || state.question?.topic !== 'regex') return;
  if (currentRegexDraft().anchor !== null) { flash('Tap the last character to finish that match.'); return; }
  const index = state.question.index, roundId = state.roundId;
  regexPending = true;
  const button = document.querySelector('[data-action="regex-submit"]');
  if (button) button.disabled = true;
  try {
    const result = await request(`/api/rooms/${roomCode}/answer`, { token: token(), index, roundId, spans: currentRegexDraft().spans });
    if (state?.roundId === roundId && state.room.status === 'playing') showChoiceFeedback(result.correct);
  } catch (error) {
    if (error.message !== 'Question changed.' && error.message !== 'This round is over.') flash(error.message);
  } finally { regexPending = false; }
}
function regexPointerIndex(event) {
  return Number(document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-regex-char]')?.dataset.regexChar);
}
document.addEventListener('pointerdown', event => {
  const char = event.target.closest('[data-regex-char]');
  if (!char || state?.room.status !== 'playing' || state.question?.topic !== 'regex') return;
  const grip = event.target.closest('[data-regex-grip]');
  if (char.closest('[data-regex-match]') && !grip) {
    currentRegexDraft().anchor = null;
    paintRegexPreview(-1, -1);
    event.preventDefault();
    return;
  }
  regexPointer = { id: event.pointerId, key: currentRegexDraft().key, start: Number(char.dataset.regexChar), index: Number(char.dataset.regexChar), mode: grip?.dataset.regexGrip ?? 'new', range: grip ? Number(grip.dataset.range) : -1, moved: false };
  char.closest('[data-regex-text]')?.setPointerCapture(event.pointerId);
  event.preventDefault();
});
document.addEventListener('pointermove', event => {
  if (!regexPointer || regexPointer.id !== event.pointerId) return;
  if (state?.question?.topic !== 'regex' || currentRegexDraft().key !== regexPointer.key) { regexPointer = null; return; }
  const index = regexPointerIndex(event);
  if (!Number.isInteger(index) || index < 0 || index >= state.question.text.length) return;
  regexPointer.moved ||= index !== regexPointer.start;
  regexPointer.index = index;
  const original = currentRegexDraft().spans[regexPointer.range];
  if (regexPointer.mode === 'start' && original) paintRegexPreview(Math.min(index, original[1] - 1), original[1], regexPointer.range);
  else if (regexPointer.mode === 'end' && original) paintRegexPreview(original[0], Math.max(index + 1, original[0] + 1), regexPointer.range);
  else {
    const anchor = currentRegexDraft().anchor ?? regexPointer.start;
    paintRegexPreview(Math.min(anchor, index), Math.max(anchor, index) + 1);
  }
});
document.addEventListener('pointerup', event => {
  if (!regexPointer || regexPointer.id !== event.pointerId) return;
  if (state?.question?.topic !== 'regex' || currentRegexDraft().key !== regexPointer.key) { regexPointer = null; return; }
  const drag = regexPointer;
  regexPointer = null;
  const index = regexPointerIndex(event);
  const endIndex = Number.isInteger(index) && index >= 0 && index < state.question.text.length ? index : drag.index;
  const draft = currentRegexDraft();
  const original = draft.spans[drag.range];
  if (drag.mode === 'start' && original) addRegexSpan(Math.min(endIndex, original[1] - 1), original[1], drag.range);
  else if (drag.mode === 'end' && original) addRegexSpan(original[0], Math.max(endIndex + 1, original[0] + 1), drag.range);
  else if (!drag.moved && draft.anchor === null) { draft.anchor = drag.start; render(); paintRegexPreview(drag.start, drag.start + 1); }
  else {
    const anchor = draft.anchor ?? drag.start;
    addRegexSpan(Math.min(anchor, endIndex), Math.max(anchor, endIndex) + 1);
  }
});
document.addEventListener('pointercancel', event => { if (regexPointer?.id === event.pointerId) { regexPointer = null; render(); } });
document.addEventListener('input', event => { if (event.target.id === 'answer') checkAnswer(); });
document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || !/^[1-4]$/.test(event.key) || event.target.closest('input, select, textarea')) return;
  if (state?.room.status === 'playing' && state.question?.choices) { event.preventDefault(); chooseAnswer(Number(event.key) - 1); }
});
document.addEventListener('change', event => {
  if (event.target.matches('[data-theme-select]')) { setTheme(event.target.value); return; }
  if (event.target.matches('#practice-form [name="mode"]')) { updatePracticeTimer(event.target.form); return; }
  const form = event.target.closest('#settings-form');
  if (!form) return;
  if (event.target.matches('[name="untimed"]')) updatePracticeTimer(form);
  if (event.target.matches('input[type="radio"][name$="-difficulty"]')) updateDifficultySummaries(form);
  if (event.target.matches('[data-select-all]')) {
    for (const option of form.querySelectorAll(`input[name="${event.target.dataset.selectAll}"]`)) option.checked = event.target.checked;
  }
  if (event.target.matches('[data-select-all], .topic-list input')) syncSelectAll(form);
});
document.addEventListener('click', async event => {
  const jump = event.target.closest('[data-settings-jump]');
  if (jump) {
    const target = document.getElementById(jump.dataset.settingsJump);
    target?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    target?.focus({ preventScroll: true });
    return;
  }
  const choiceButton = event.target.closest('[data-choice]');
  if (choiceButton) { chooseAnswer(Number(choiceButton.dataset.choice)); return; }
  const button = event.target.closest('[data-action]'); if (!button) return;
  const action = button.dataset.action;
  if (action === 'dismiss') { notice = ''; render(); }
  if (action === 'review') document.querySelector('#question-review')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  if (action === 'regex-submit') { submitRegex(); return; }
  if (action === 'regex-remove') { currentRegexDraft().spans.splice(Number(button.dataset.index), 1); currentRegexDraft().anchor = null; render(); return; }
  if (action === 'skip') { skipQuestion(); return; }
  if (action === 'dismiss-rejoin') { rejoinDismissed = true; document.querySelector('#rejoin-root')?.replaceChildren(); }
  if (action === 'copy') { try { await navigator.clipboard.writeText(link(roomCode)); flash('Invite link copied.'); } catch { flash(link(roomCode)); } }
  if (action === 'settings') { settingsOpen = true; render(); }
  if (action === 'focus') { focusMode = !focusMode; localStorage.setItem('zetamac-mp-focus', focusMode ? '1' : '0'); render(); return; }
  if (action === 'start') { try { await request(`/api/rooms/${roomCode}/start`, { token: token() }); } catch (error) { flash(error.message); } }
  if (action === 'finish' && window.confirm('Finish practice and review your answers?')) {
    try { await request(`/api/rooms/${roomCode}/finish`, { token: token() }); } catch (error) { flash(error.message); }
  }
  if (action === 'leave-view') { if (window.confirm('Leave the spectator view?')) location.hash = ''; }
  if (action === 'leave' && window.confirm(state?.room.practice ? 'Exit practice? This session and its review will be removed.' : 'Leave this room? Your place and score will be removed.')) {
    const leavingCode = roomCode;
    try { await request(`/api/rooms/${leavingCode}/leave`, { token: token() }); localStorage.removeItem(sessionKey(leavingCode)); location.hash = ''; }
    catch (error) { flash(error.message); }
  }
  if (action === 'close' && window.confirm('End this room for everyone, including the current round?')) {
    try { await request(`/api/rooms/${roomCode}/close`, { token: token() }); }
    catch (error) { flash(error.message); }
  }
});
let lastGraphSecond = -1;
setInterval(() => {
  if (state?.room.status !== 'playing' && state?.room.status !== 'ready') return;
  document.querySelectorAll('[data-clock]').forEach(node => { node.textContent = clock(); });
  const progress = document.querySelector('.time-progress');
  if (progress) {
    const { duration, remaining, ready } = progressTiming();
    progress.setAttribute('aria-valuenow', String(Math.ceil(remaining)));
    progress.setAttribute('aria-valuetext', `${Math.ceil(remaining)} seconds ${ready ? 'until start' : 'remaining'}`);
    const fill = progress.firstElementChild;
    if (fill) fill.style.width = `${remaining / duration * 100}%`;
  }
  const phaseEnd = state.room.status === 'ready' ? state.startsAt : state.endsAt;
  if (phaseEnd !== null && Date.now() - offset >= phaseEnd) {
    if (state.room.status === 'playing' && !document.querySelector('.sync-card')) render();
    refreshPhase();
  }
  const second = Math.floor((Date.now() - offset - state.startsAt) / 1000);
  if (second !== lastGraphSecond) {
    lastGraphSecond = second;
    const graph = document.querySelector('[data-graph-svg]');
    if (graph) graph.innerHTML = graphSvg(Boolean(graph.closest('.spectator-graph')));
  }
}, 250);
setInterval(() => { if (!roomCode) loadPublicRooms(); }, 5000);
window.addEventListener('hashchange', navigate);
navigate();
