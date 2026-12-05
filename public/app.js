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
let choiceFeedback = null;
let rejoinDismissed = false;
let phaseRefreshInFlight = false;
let lastPhaseRefreshAt = 0;
let navigationId = 0;

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const durations = [30, 60, 90, 120, 180, 300, 600];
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
const theme = () => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
function setTheme(next) {
  document.documentElement.dataset.theme = next;
  localStorage.setItem('zetamac-mp-theme', next);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'light' ? '#f4f7f2' : '#101827');
  const button = document.querySelector('[data-action="theme"]');
  if (button) {
    button.textContent = next === 'light' ? '☾ Dark' : '☀ Light';
    button.setAttribute('aria-label', `Switch to ${next === 'light' ? 'dark' : 'light'} theme`);
  }
  const graph = document.querySelector('[data-graph-svg]');
  if (graph && state) graph.innerHTML = graphSvg();
  document.querySelectorAll('.graph-legend i').forEach((icon, index) => { icon.style.background = graphColor(index); });
}
function header() {
  return `<header class="topbar"><a class="brand" href="#"><span class="brand-mark">∑</span> Zetamac MP</a><div class="topbar-actions"><button class="theme-toggle" type="button" data-action="theme" aria-label="Switch to ${theme() === 'light' ? 'dark' : 'light'} theme">${theme() === 'light' ? '☾ Dark' : '☀ Light'}</button></div></header>`;
}
function homeHero() {
  return `<section class="hero"><div class="eyebrow">ZETAMAC, MULTIPLAYER</div><h1>Math rounds with friends.</h1><p>Pick arithmetic, trig, or integrals. Race through the same questions at your own pace.</p></section>`;
}
function homeDetails() {
  return `<section class="topics-panel" aria-labelledby="topics-title"><div class="eyebrow">CHOOSE YOUR PRACTICE</div><h2 id="topics-title">Topics for every round</h2><div class="topics-grid"><div class="topic-card"><span>01 / ORIGINAL ZETAMAC</span><h3>Arithmetic</h3><p>Addition, subtraction, multiplication, and division with whole-number answers.</p></div><div class="topic-card"><span>02 / AP PRECALCULUS</span><h3>Trigonometry</h3><p>Unit-circle and inverse trig in degrees or radians. Choose quick MCQ or typed answers.</p></div><div class="topic-card"><span>03 / AP CALCULUS</span><h3>Definite integrals</h3><p>Polynomials, substitution, parts, six trig power families, partial fractions, and error estimates.</p></div></div></section><section class="about-panel" aria-labelledby="about-title"><div class="about-heading"><div class="eyebrow">ABOUT THE PROJECT</div><h2 id="about-title">Practice math together</h2></div><p>Inspired by <a href="https://arithmetic.zetamac.com/"><u>Zetamac</u></a> and <a href="https://github.com/kevinqsu/ranked-zetamac"><u>Ranked Zetamac</u></a>, this project puts fast math practice in a shared room. The host picks topics and a timer; players follow live scores and review their answers afterward. Rooms are temporary and need no account.</p></section>`;
}
function home() {
  roomCode = null; state = null; spectator = false;
  if (stream) { stream.close(); stream = null; }
  app.innerHTML = `${header()}<main class="home-wrap">${homeHero()}<div class="home-grid"><section class="panel"><div class="panel-label">01 / START A GAME</div><h2>Create a room</h2><form id="create-form"><label>Your name<input name="name" maxlength="24" minlength="2" required autocomplete="nickname" placeholder="e.g. Alex"></label><label>Room name<input name="roomName" maxlength="40" placeholder="Friday math club"></label><div class="form-row"><label>Round length<select name="duration">${[60, 90, 120, 180, 300, 600, 30].map(value => `<option value="${value}">${durationLabel(value)}</option>`).join('')}</select></label><label>Player limit<select name="capacity"><option value="10">10 players</option><option value="5">5 players</option><option value="20">20 players</option><option value="30">30 players</option></select></label></div><label class="checkline"><input type="checkbox" name="public"> Show in public rooms</label><button class="button primary" type="submit">Create room <span>→</span></button></form></section><section class="panel"><div class="panel-label">02 / JOIN THE FUN</div><h2>Join a room</h2><form id="join-form"><label>Room code<input name="code" maxlength="6" required placeholder="ABC123" autocapitalize="characters" class="code-input"></label><label>Your name<input name="name" maxlength="24" minlength="2" required autocomplete="nickname" placeholder="e.g. Sam"></label><button class="button secondary" type="submit">Join room <span>→</span></button></form><div class="public-rooms"><div class="section-title">Open to join</div><div id="public-list" class="muted">Loading rooms…</div><div class="section-title watch-title" id="watch-title" hidden>Watch public rooms</div><div id="watch-list" class="muted" hidden></div></div></section></div>${homeDetails()}</main>${toast()}`;
  app.insertAdjacentHTML('beforeend', '<div id="rejoin-root"></div>');
  loadPublicRooms();
  loadRejoin();
}
async function loadRejoin() {
  if (rejoinDismissed) return;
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
  return `<div class="leaderboard">${state.leaderboard.map(p => `<div class="leader-row ${state.you?.id === p.id ? 'self' : ''}"><span class="rank">${String(p.rank).padStart(2, '0')}</span><span class="person"><span class="dot ${p.connected ? 'online' : ''}"></span>${escape(p.name)}${state.hostId === p.id ? '<small>HOST</small>' : ''}</span><strong>${p.score}</strong></div>`).join('')}</div>`;
}
function clock() {
  const target = state?.room.status === 'ready' ? state.startsAt : state?.endsAt;
  if (!target) return '00:00';
  const seconds = Math.max(0, Math.ceil((target - (Date.now() - offset)) / 1000));
  return formatClock(seconds);
}
function graphSvg() {
  const expanded = state.room.status === 'results';
  const width = 720, height = expanded ? 330 : 210;
  const left = 43, right = 18, top = 12, bottom = 30;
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
  const ticks = [0, .25, .5, .75, 1].map(fraction => `<text x="${x(duration * fraction)}" y="${height - 7}" text-anchor="middle" class="graph-label">${formatClock(Math.round(duration * fraction))}</text>`).join('');
  const lines = state.progress.map((player, index) => {
    const color = graphColor(index);
    const points = player.points || [[0, 0]];
    let path = `M ${x(0)} ${y(0)}`;
    for (const [time, score] of points.slice(1)) path += ` H ${x(time)} V ${y(score)}`;
    path += ` H ${x(Math.max(now, points.at(-1)?.[0] ?? 0))}`;
    const dots = points.slice(1).map(([time, score]) => `<circle cx="${x(time)}" cy="${y(score)}" r="${expanded ? 4 : 3}" fill="${color}"><title>${escape(player.name)}: ${score} correct at ${time.toFixed(1)}s</title></circle>`).join('');
    return `<path d="${path}" fill="none" stroke="${color}" stroke-width="${expanded ? 3 : 2.5}" stroke-linejoin="round"/>${dots}`;
  }).join('');
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Progress over time: seconds on the horizontal axis and problems solved on the vertical axis"><text x="${left}" y="9" class="graph-label">PROBLEMS SOLVED</text>${grid}${ticks}${lines}</svg>`;
}
function graphColor(index) {
  return `hsl(${Math.round((index * 137.5 + 84) % 360)} ${theme() === 'light' ? '68% 35%' : '82% 67%'})`;
}
function graphCard() {
  const expanded = state.room.status === 'results';
  return `<section class="graph-card ${expanded ? 'expanded' : ''}"><div class="graph-heading"><div><span class="eyebrow">${expanded ? 'ROUND RECAP' : 'LIVE PROGRESS'}</span><h3>Problems solved over time</h3></div><span>TIME →</span></div><div class="graph-scroll"><div data-graph-svg>${graphSvg()}</div></div><div class="graph-legend">${state.progress.map((player, index) => `<span><i style="background:${graphColor(index)}"></i>${escape(player.name)}</span>`).join('')}</div></section>`;
}
function resultSummary() {
  const summary = state.summary;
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
  ];
  if (state.you) stats.push(['Your average pace', pace(summary?.yourAverageSecondsPerCorrect)]);
  const longest = entry => entry?.timeTakenSeconds == null ? '—' : `${pace(entry.timeTakenSeconds)} · Q${entry.index + 1}`;
  const yourLongest = state.you ? `<div><strong>${longest(summary?.yourLongestQuestion)}</strong><span>Your longest question</span></div>` : '';
  const roomLongest = summary?.roomLongestQuestion;
  const longestHighlights = `<div class="longest-highlights">${yourLongest}<div><strong>${longest(roomLongest)}</strong><span>Room longest${roomLongest ? ` · ${escape(roomLongest.name)}` : ''}</span></div></div>`;
  const allLongest = summary?.longestByPlayer?.length > 1 ? `<details class="longest-details" ${summary.longestByPlayer.length <= 4 ? 'open' : ''}><summary>All players’ longest questions</summary><div>${summary.longestByPlayer.map(item => `<div><span>${escape(item.name)}</span><strong>${longest(item)}</strong></div>`).join('')}</div></details>` : '';
  const tiedNames = winners.length > 2 ? `<p class="result-tie">${escape(winners.map(item => item.name).join(', '))}</p>` : '';
  const reviewNudge = state.you && state.review?.length ? '<button class="review-nudge" type="button" data-action="review">Your question review is below <span aria-hidden="true">↓</span></button>' : '';
  return `<div class="eyebrow">${spectator ? 'ROUND RESULTS' : 'TIME’S UP'}</div><h2 class="winner-title">${title}</h2>${tiedNames}<div class="result-stats">${stats.map(([label, value]) => `<div><strong>${value}</strong><span>${label}</span></div>`).join('')}</div>${longestHighlights}${allLongest}${reviewNudge}<p class="result-note">Pace = time through the last correct answer ÷ correct answers. Longest times include skipped and unanswered questions.</p>`;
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
    const selected = item.result === 'skipped' ? 'Skipped' : item.selected === null ? 'No answer' : item.choices ? mathAnswer(item.selected) : escape(item.selected);
    const correct = item.topic === 'trig' ? mathAnswer(item.correctAnswer) : escape(item.correctAnswer);
    const choices = item.choices ? `<div class="review-choices">${item.choices.map((choice, index) => `<div class="review-choice ${choice === item.selected ? 'chosen' : ''} ${choice === item.correctAnswer ? 'right' : ''}"><span>${index + 1}</span>${mathAnswer(choice)}<small>${choice === item.correctAnswer ? 'Correct' : choice === item.selected ? 'Your choice' : ''}</small></div>`).join('')}</div>` : '';
    return `<details class="review-entry ${item.result} ${slow ? 'slow' : ''}" ${item.result === 'correct' && !slow ? '' : 'open'}><summary><span class="review-number">${String(item.index + 1).padStart(2, '0')}</span><span class="review-summary-question">${escape(item.text)}</span><span class="review-status">${label}</span>${slow ? '<span class="review-long">Long time</span>' : ''}</summary><div class="review-detail"><div class="review-question ${item.topic === 'integration' ? `review-integral ${item.math?.kind === 'partialFractions' ? 'review-pfd' : ''}` : ''}">${formatQuestion(item)}</div>${choices}<div class="review-answers"><div><small>Your answer</small><strong>${selected}</strong></div><div><small>Correct answer</small><strong>${correct}</strong></div>${item.timeTakenSeconds === null ? '' : `<div><small>Time taken</small><strong>${item.timeTakenSeconds.toFixed(1)}s</strong></div>`}</div></div></details>`;
  }).join('')}</div></section>`;
}
const arithmeticOptions = ['addition', 'subtraction', 'multiplication', 'division'];
const trigOptions = ['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'asin', 'acos', 'atan'];
const integrationOptions = ['constant', 'linear', 'quadratic', 'substitution', 'parts', 'trig', 'partialFractions', 'numeric', 'inverseTrig'];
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
    if (math.variant === 'affine') return `${mathNumber(math.power * k)}${math.power === 2 ? `<mrow>${mathOperator('(')}<mi>x</mi>${mathOperator('+')}${mathNumber(1)}${mathOperator(')')}</mrow>` : `<msup><mrow>${mathOperator('(')}<mi>x</mi>${mathOperator('+')}${mathNumber(1)}${mathOperator(')')}</mrow>${mathNumber(2)}</msup>`}`;
    if (math.variant === 'sine') return `${mathNumber(math.power * k)}${math.power === 2 ? '<mi mathvariant="normal">sin</mi>' : `<msup><mi mathvariant="normal">sin</mi>${mathNumber(2)}</msup>`}<mi>x</mi><mi mathvariant="normal">cos</mi><mi>x</mi>`;
    if (math.variant === 'exponential') return `${mathNumber(2 * k)}<msup><mi>e</mi><mi>x</mi></msup>${mathOperator('(')}<msup><mi>e</mi><mi>x</mi></msup>${mathOperator('+')}${mathNumber(1)}${mathOperator(')')}`;
    const power = math.power;
    return `${mathNumber(2 * power * k)}${power === 2 ? '<mi>x</mi>' : squaredX}${mathOperator('(')}<msup><mi>x</mi>${mathNumber(power)}</msup>${mathOperator('+')}${mathNumber(1)}${mathOperator(')')}`;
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
function formatQuestion(question) {
  let expression;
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
  return `<math display="block" aria-label="${escape(question.text)} equals question mark"><mrow>${expression}${answerPrompt}</mrow></math>`;
}
function readyQuestion() {
  return `<math display="block" aria-label="Question starts soon: unknown plus unknown equals unknown"><mrow>${mathOperator('?')}${mathOperator('+')}${mathOperator('?')}${answerPrompt}</mrow></math>`;
}
function topicList(group, options, selected) {
  const labels = { asin: 'sin⁻¹', acos: 'cos⁻¹', atan: 'tan⁻¹', substitution: 'u-substitution', parts: 'By parts', trig: 'Trig powers I–VI', partialFractions: 'Partial fractions', numeric: 'Error estimates', inverseTrig: 'Inverse trig' };
  const familyGuide = group === 'integration' ? `<details class="topic-explainer"><summary>What are trig families I–VI?</summary><div><span><b>I</b> Odd sin or cos powers</span><span><b>II</b> Even sin or cos powers</span><span><b>III</b> Mixed sin/cos, one odd</span><span><b>IV</b> Mixed sin/cos, both even</span><span><b>V</b> Tan or cot powers</span><span><b>VI</b> Tan·sec or cot·csc, even sec/csc power</span></div></details>` : '';
  return `<label class="select-all"><input type="checkbox" data-select-all="${group}" ${selected.length === options.length ? 'checked' : ''}> Select all ${group}</label><div class="topic-list">${options.map(value => `<label class="topic-option"><input type="checkbox" name="${group}" value="${value}" ${selected.includes(value) ? 'checked' : ''}><span>${labels[value] ?? value[0].toUpperCase() + value.slice(1)}</span></label>`).join('')}</div>${familyGuide}`;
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
function difficultyControl(subject, selected) {
  return `<div class="difficulty-setting"><div class="difficulty-control" role="group" aria-label="${subject} difficulty">${['easy', 'medium', 'hard'].map(level => `<label title="${escape(difficultyDescriptions[subject][level])}"><input type="radio" name="${subject}-difficulty" value="${level}" ${selected === level ? 'checked' : ''}><span>${level}</span></label>`).join('')}</div><p class="difficulty-summary" data-difficulty-summary="${subject}">${difficultyDescriptions[subject][selected]}</p></div>`;
}
const difficultyDescriptions = {
  arithmetic: { easy: '2–20 for +/−; factors 2–12.', medium: '2–100 for +/−; factors up to 12 × 100.', hard: '2–300 for +/−; factors up to 20 × 200.' },
  trig: { easy: 'First-quadrant unit-circle angles.', medium: 'Standard angles around the full circle.', hard: 'Full circle, negative angles, and angles beyond 2π.' },
  integration: { easy: 'Polynomial bounds to 3; basic u-sub; odd trig families I and III; quadratic error bounds.', medium: 'Bounds to 4; more u-sub; trig families I–IV; varied error intervals.', hard: 'Bounds to 5 with signed coefficients; exp u-sub; all six trig families; cubic error bounds.' },
};
function updateDifficultySummaries(form) {
  for (const node of form.querySelectorAll('[data-difficulty-summary]')) {
    const subject = node.dataset.difficultySummary;
    const level = form.querySelector(`input[name="${subject}-difficulty"]:checked`)?.value;
    if (level) node.textContent = difficultyDescriptions[subject][level];
  }
}
function settingsPanel(room) {
  const settings = state.settings;
  return `<section class="settings-card"><div class="eyebrow">HOST CONTROLS</div><h2>Room settings</h2><p class="settings-intro">Choose the questions for the next round. Players can mix arithmetic, trig, and integration.</p><form id="settings-form"><div class="settings-row"><label>Room name<input name="roomName" maxlength="40" value="${escape(room.name)}" required></label><label>Round length<select name="duration">${durations.map(value => `<option value="${value}" ${room.duration === value ? 'selected' : ''}>${durationLabel(value)}</option>`).join('')}</select></label><label>Player limit<select name="capacity">${[2, 5, 10, 20, 30].filter(value => value >= room.players).map(value => `<option value="${value}" ${room.capacity === value ? 'selected' : ''}>${value} players</option>`).join('')}</select></label></div><label class="checkline"><input type="checkbox" name="public" ${state.room.public ? 'checked' : ''}> Show in public rooms</label><div class="subject-box"><div class="subject-heading"><div><span class="panel-label">ORIGINAL ZETAMAC</span><h3>Arithmetic</h3></div>${difficultyControl('arithmetic', settings.arithmetic.difficulty)}</div>${topicList('arithmetic', arithmeticOptions, settings.arithmetic.operations)}</div><div class="subject-box"><div class="subject-heading"><div><span class="panel-label">AP PRECALCULUS</span><h3>Trigonometry</h3></div>${difficultyControl('trig', settings.trig.difficulty)}</div>${topicList('trig', trigOptions, settings.trig.functions)}<div class="trig-controls"><label>Answer format<select name="trig-format"><option value="frq" ${(settings.trig.format ?? 'frq') === 'frq' ? 'selected' : ''}>Type answer (FRQ)</option><option value="mcq" ${settings.trig.format === 'mcq' ? 'selected' : ''}>Four choices (MCQ)</option></select></label><label>Angle unit<select name="trig-unit"><option value="radians" ${(settings.trig.unit ?? 'radians') === 'radians' ? 'selected' : ''}>Radians</option><option value="degrees" ${settings.trig.unit === 'degrees' ? 'selected' : ''}>Degrees</option></select></label></div><p class="settings-note">Common unit-circle angles; asin, acos, and atan use principal values. In MCQ, a wrong choice skips the question.</p></div><div class="subject-box"><div class="subject-heading"><div><span class="panel-label">AP CALCULUS</span><h3>Definite integrals</h3></div>${difficultyControl('integration', settings.integration?.difficulty ?? 'easy')}</div>${topicList('integration', integrationOptions, settings.integration?.types ?? [])}<p class="settings-note">Definite integrals with short integer answers. Trig covers six power families by difficulty; numerical asks for trapezoid or midpoint error bounds. Parts, partial fractions, and inverse trig use compact fixed families.</p></div><div class="settings-actions"><button class="button secondary" type="submit">Save settings</button><button class="button primary" type="submit" data-action="save-start">Save & start round →</button></div></form></section>`;
}
function render() {
  if (!roomCode || !state) return home();
  const previousSettings = document.querySelector('#settings-form');
  const draftSettings = previousSettings ? new FormData(previousSettings) : null;
  const familyGuideOpen = document.querySelector('.topic-explainer')?.open ?? false;
  const oldInput = document.querySelector('#answer');
  const oldValue = oldInput?.value ?? '';
  const oldIndex = oldInput?.dataset.index;
  const focused = document.activeElement === oldInput;
  const room = state.room;
  const isHost = state.you?.id === state.hostId;
  const isReady = room.status === 'ready';
  const isPlaying = room.status === 'playing';
  const isResults = room.status === 'results';
  const awaitingResults = isPlaying && Date.now() - offset >= state.endsAt;
  const showJoin = !state.you && !spectator && room.status === 'lobby' && room.players < room.capacity;
  const banner = `<div class="room-kicker"><span class="live-dot"></span> ${room.status === 'closed' ? 'ROOM ENDED' : isReady ? 'ROUND STARTING' : isPlaying ? 'ROUND IN PROGRESS' : isResults ? 'ROUND COMPLETE' : 'WAITING ROOM'} <span class="divider">/</span> ${escape(room.code)}</div>`;
  let main;
  if (isHost && settingsOpen && (room.status === 'lobby' || isResults)) {
    main = settingsPanel(room);
  } else if (showJoin) {
    main = `<section class="panel join-card"><div class="panel-label">JOIN THIS ROOM</div><h2>${escape(room.name)}</h2><p>${room.players} of ${room.capacity} players are here.</p><form id="join-form"><input type="hidden" name="code" value="${room.code}"><label>Your name<input name="name" maxlength="24" minlength="2" required autocomplete="nickname" autofocus placeholder="Your name"></label><button class="button primary">Join room →</button></form></section>`;
  } else if (!state.you && !spectator) {
    main = `<section class="panel join-card"><h2>Room is underway</h2><p>Players can join before the round begins. You can watch this one live.</p><a class="button primary" href="#spectate/${room.code}">Watch round →</a></section>`;
  } else if (awaitingResults) {
    main = `<section class="play-card results-card sync-card"><div class="eyebrow">TIME’S UP</div><h2>Finalizing results…</h2><p>Scores are syncing with the server.</p></section>`;
  } else if ((isReady || isPlaying) && state.you) {
    main = `<section class="play-card"><div class="play-top"><span>YOUR QUESTION <b>${isReady ? '01' : String(state.question.index + 1).padStart(2, '0')}</b></span><span>YOUR SCORE <b>${state.you.score}</b></span></div><div class="question ${!isReady && state.question.topic === 'integration' ? `question-integral question-${state.question.math?.kind ?? 'polynomial'}` : ''}">${isReady ? readyQuestion() : formatQuestion(state.question)}</div>${answerControls(state.question, isReady)}${isReady ? '' : '<div class="skip-row"><button class="skip-button" type="button" data-action="skip">Skip question <span>0 points →</span></button></div>'}<p class="hint">${isReady ? `Round begins in <strong data-clock>${clock()}</strong>. The first question appears at the start.` : state.question.choices ? 'Press 1–4 or click an answer. One choice per question.' : state.question.topic === 'trig' ? 'Auto-checks as you type. Use 1/2, sqrt(2)/2, pi/6, or degrees as a number.' : 'Auto-checks as you type. Enter also works.'}</p>${choiceFeedbackMarkup()}</section>`;
  } else if (isReady || isPlaying) {
    main = `<section class="play-card spectator-card"><div class="eyebrow">${isReady ? 'GET READY' : 'SPECTATOR VIEW'}</div><h2>${isReady ? 'The round starts soon.' : "Game is live."}</h2><p>Everyone answers the same questions at their own pace.</p><div class="big-clock" data-clock>${clock()}</div></section>`;
  } else if (isResults) {
    main = `<section class="play-card results-card">${resultSummary()}${isHost ? '<div class="results-actions"><button class="button primary" data-action="start">Play another round →</button><button class="button secondary" data-action="settings">Edit settings</button></div>' : state.you ? '<p class="hint">Waiting for the host to start another round.</p>' : ''}</section>`;
  } else {
    main = `<section class="play-card lobby-card"><div class="eyebrow">GET READY</div><h2>${spectator ? 'Watching the room.' : 'Your room is ready.'}</h2><p>${spectator ? 'The leaderboard will appear here when the round starts.' : 'Share the code with friends. Everyone starts together.'}</p><div class="share-code">${escape(room.code)}</div><div class="lobby-actions"><button class="button secondary" data-action="copy">Copy invite link</button>${isHost ? '<button class="button secondary" data-action="settings">Edit settings</button><button class="button primary" data-action="start">Start round →</button>' : ''}</div>${!isHost && !spectator ? '<p class="hint">Waiting for the host to start the round.</p>' : ''}</section>`;
  }
  if (room.status === 'closed') main = `<section class="play-card results-card"><div class="eyebrow">ROOM ENDED</div><h2>Thanks for playing.</h2><p>${escape(state.closeReason || 'This room has ended.')}</p><a class="button primary" href="#">Back to home →</a></section>`;
  const roomActions = room.status === 'closed' ? '<a href="#">← Back to home</a>' : spectator || !state.you ? '<button class="room-action" data-action="leave-view">← Leave view</button>' : `<div class="room-actions"><button class="room-action" data-action="leave">← Leave room</button>${isHost ? '<button class="room-action danger-text" data-action="close">End room</button>' : ''}</div>`;
  app.innerHTML = `${header()}<main class="room-wrap"><div class="room-heading"><div>${banner}<h1>${escape(room.name)}</h1><p>${room.players} / ${room.capacity} players · ${durationLabel(room.duration)} rounds</p></div><div class="timer-box"><small>${isReady ? 'STARTING IN' : isPlaying ? 'TIME LEFT' : isResults ? 'ROUND OVER' : 'READY WHEN YOU ARE'}</small><strong data-clock>${isReady || isPlaying ? clock() : isResults ? '00:00' : formatClock(room.duration)}</strong></div></div><div class="room-toolbar">${roomActions}</div><div class="game-grid">${main}<aside class="side-card"><div class="side-heading"><span>${isResults ? 'FINAL STANDINGS' : 'LIVE LEADERBOARD'}</span><b>${room.players} PLAYERS</b></div>${leaderboard()}${spectator ? '' : `<a class="spectator-link" href="#spectate/${room.code}">Open spectator view ↗</a>`}</aside></div>${isReady || isPlaying || isResults ? graphCard() : ''}${isResults && state.you ? reviewCard() : ''}<div class="room-bottom"><span>Room code ${room.code}</span></div></main>${toast()}`;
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
  if (settingsForm) { syncSelectAll(settingsForm); updateDifficultySummaries(settingsForm); const guide = settingsForm.querySelector('.topic-explainer'); if (guide) guide.open = familyGuideOpen; }
  const input = document.querySelector('#answer');
  if (input) {
    if (oldIndex === input.dataset.index) input.value = oldValue;
    if (!input.disabled && (focused || !oldInput || oldInput.disabled || oldIndex !== input.dataset.index)) input.focus();
  }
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
    state = incoming;
    offset = Date.now() - state.serverTime;
    if (state.room.status === 'closed') { connection.close(); localStorage.removeItem(sessionKey(roomCode)); }
    render();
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
  } catch { /* The live connection or a later refresh can deliver the result. */ }
  finally { phaseRefreshInFlight = false; }
}
async function navigate() {
  const navigation = ++navigationId;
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
    state = data; offset = Date.now() - state.serverTime; if (state.room.status === 'closed') localStorage.removeItem(sessionKey(roomCode)); settingsOpen = Boolean(state.you?.id === state.hostId && state.room.status === 'lobby'); render(); if (state.room.status !== 'closed') connect();
  } catch (error) { if (navigation === navigationId) app.innerHTML = `${header()}<main class="loading"><h2>${escape(error.message)}</h2><a href="#">← Back to home</a></main>`; }
}
document.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  try {
    if (form.id === 'create-form') {
      const fields = new FormData(form);
      const data = await request('/api/rooms', { name: fields.get('name'), roomName: fields.get('roomName'), duration: Number(fields.get('duration')), capacity: Number(fields.get('capacity')), public: fields.has('public') });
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
        arithmetic: { operations: fields.getAll('arithmetic'), difficulty: fields.get('arithmetic-difficulty') },
        trig: { functions: fields.getAll('trig'), difficulty: fields.get('trig-difficulty'), format: fields.get('trig-format'), unit: fields.get('trig-unit') },
        integration: { types: fields.getAll('integration'), difficulty: fields.get('integration-difficulty') },
      };
      await request(`/api/rooms/${roomCode}/settings`, { token: token(), name: fields.get('roomName'), duration: Number(fields.get('duration')), capacity: Number(fields.get('capacity')), public: fields.has('public'), settings });
      settingsOpen = false;
      if (event.submitter?.dataset.action === 'save-start') await request(`/api/rooms/${roomCode}/start`, { token: token() });
      else flash('Settings saved.');
    } else if (form.id === 'answer-form') {
      await checkAnswer();
    }
  } catch (error) { flash(error.message); }
});
async function checkAnswer() {
  const input = document.querySelector('#answer');
  if (!input || skipPending || state?.room.status !== 'playing' || !state.question) return;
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
  if (choicePending || skipPending || state?.room.status !== 'playing' || !state.question?.choices) return;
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
  if (skipPending || choicePending || state?.room.status !== 'playing' || !state.question) return;
  const index = state.question.index, roundId = state.roundId;
  skipPending = true;
  const button = document.querySelector('[data-action="skip"]');
  if (button) button.disabled = true;
  try {
    await request(`/api/rooms/${roomCode}/skip`, { token: token(), index, roundId });
    lastAttemptedKey = '';
  } catch (error) {
    if (error.message !== 'Question changed.' && error.message !== 'This round is over.') flash(error.message);
  } finally {
    skipPending = false;
    if (button?.isConnected) button.disabled = false;
  }
}
document.addEventListener('input', event => { if (event.target.id === 'answer') checkAnswer(); });
document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || !/^[1-4]$/.test(event.key) || event.target.closest('input, select, textarea')) return;
  if (state?.room.status === 'playing' && state.question?.choices) { event.preventDefault(); chooseAnswer(Number(event.key) - 1); }
});
document.addEventListener('change', event => {
  const form = event.target.closest('#settings-form');
  if (!form) return;
  if (event.target.matches('input[type="radio"][name$="-difficulty"]')) updateDifficultySummaries(form);
  if (event.target.matches('[data-select-all]')) {
    for (const option of form.querySelectorAll(`input[name="${event.target.dataset.selectAll}"]`)) option.checked = event.target.checked;
  }
  if (event.target.matches('[data-select-all], .topic-list input')) syncSelectAll(form);
});
document.addEventListener('click', async event => {
  const choiceButton = event.target.closest('[data-choice]');
  if (choiceButton) { chooseAnswer(Number(choiceButton.dataset.choice)); return; }
  const button = event.target.closest('[data-action]'); if (!button) return;
  const action = button.dataset.action;
  if (action === 'dismiss') { notice = ''; render(); }
  if (action === 'review') document.querySelector('#question-review')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  if (action === 'theme') setTheme(theme() === 'dark' ? 'light' : 'dark');
  if (action === 'skip') skipQuestion();
  if (action === 'dismiss-rejoin') { rejoinDismissed = true; document.querySelector('#rejoin-root')?.replaceChildren(); }
  if (action === 'copy') { try { await navigator.clipboard.writeText(link(roomCode)); flash('Invite link copied.'); } catch { flash(link(roomCode)); } }
  if (action === 'settings') { settingsOpen = true; render(); }
  if (action === 'start') { try { await request(`/api/rooms/${roomCode}/start`, { token: token() }); } catch (error) { flash(error.message); } }
  if (action === 'leave-view') { if (window.confirm('Leave the spectator view?')) location.hash = ''; }
  if (action === 'leave' && window.confirm('Leave this room? Your place and score will be removed.')) {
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
  const phaseEnd = state.room.status === 'ready' ? state.startsAt : state.endsAt;
  if (Date.now() - offset >= phaseEnd) {
    if (state.room.status === 'playing' && !document.querySelector('.sync-card')) render();
    refreshPhase();
  }
  const second = Math.floor((Date.now() - offset - state.startsAt) / 1000);
  if (second !== lastGraphSecond) {
    lastGraphSecond = second;
    const graph = document.querySelector('[data-graph-svg]');
    if (graph) graph.innerHTML = graphSvg();
  }
}, 250);
setInterval(() => { if (!roomCode) loadPublicRooms(); }, 5000);
window.addEventListener('hashchange', navigate);
navigate();
