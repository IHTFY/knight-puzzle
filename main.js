// @ts-nocheck -- existing strict-lint exception, tracked in #42
'use strict';

// ads:start
// The ads on the results screen and beside the board come from the shared IHTFY
// loader, which ihtfy.com serves for all the games (its source is in the
// IHTFY/com.ihtfy repo). Nothing ad-related loads before the player's first
// tap or key press: the loader arrives then if the window is wide enough for
// the ad beside the board, otherwise at the first finished run, and AdSense
// after it at browser idle. A visitor who may have bought ad-free gets no box
// and the loader at startup instead (loadForBuyer), so it can hide the ad box
// before the results screen shows.
//
// On a phone the results screen is the only screen with an ad. The play screen
// never has one, and the stats and instructions are dialogs, which never do.
const ADS_LOADER = 'https://ihtfy.com/ads/v1.js';

// The shared 300×250 display unit for the games' result screens.
const AD_SLOT = '6470163205';

// The games-play unit: 300×600 in AdSense; the 160×600 box uses it too.
const PLAY_AD_SLOT = '7239875855';

// A new run replaces the ad beside the board only once it has shown this long.
const PLAY_AD_MIN_MS = 60 * 1000;

let adLoader = null;

const loadAds = () =>
  (adLoader ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.async = true;
    script.src = ADS_LOADER;
    const fail = () => {
      script.remove();
      adLoader = null;
      reject(new Error('The ad loader did not load'));
    };
    script.addEventListener('load', () => {
      // A blocker can answer with an empty script.
      if (typeof window.ihtfyAds?.show !== 'function') return fail();
      resolve();
    });
    script.addEventListener('error', fail);
    document.head.appendChild(script);
  }));

/** Whether this browser holds an ad-free token, unchecked; the loader checks it. */
function mayBeAdFree() {
  let found = false;
  try {
    found = Boolean(localStorage.getItem('ihtfy-ad-free'));
  } catch {
    // Storage off: the cookie may still hold the token.
  }
  try {
    found ||= /(?:^|;\s*)ihtfy-ad-free=/.test(document.cookie);
  } catch {
    // Cookies off too: there is no token to find.
  }
  return found;
}

/** Loads the loader now if this browser holds an ad-free token. */
function loadForBuyer() {
  if (mayBeAdFree()) loadAds().catch(() => {});
}

/** Fills `box` with an ad for the game over named `key`; offline or on failure it stays empty. Resolves to whether the loader was asked to place it. */
function showAd(box, key) {
  if (!navigator.onLine) return Promise.resolve(false);
  return loadAds().then(
    () => {
      if (!box.isConnected || typeof window.ihtfyAds?.show !== 'function') return false;
      window.ihtfyAds.show(box, key);
      return true;
    },
    () => false,
  );
}

/** Swaps `box` for an empty copy, so callbacks still waiting on the old one find it detached. */
function renewAdBox(box) {
  const fresh = box.cloneNode(false);
  box.replaceWith(fresh);
  return fresh;
}

// The screen that carries an ad on a phone.
const AD_SCREEN = 'results';

// The results screen that opened before the loader had checked a stored ad-free token.
let waitingScreen = null;

// The results ad on screen: its section, box and key, whether the loader has been
// asked to fill this box, and how many boxes were swapped out before their ad arrived.
let screenAd = null;

/**
 * Puts a new box on the screen named `name` (whose element is `screen`, already
 * showing, so the stylesheet has sized the box) and fills it for the game over
 * named `key`. Any other screen gets nothing, and so does a visitor who may have
 * bought ad-free.
 */
function showScreenAd(name, screen, key) {
  if (name !== AD_SCREEN) return;
  // The head script's class stands for a stored token the loader hasn't checked yet.
  waitingScreen = document.documentElement.classList.contains('ad-free') ? { name, screen, key } : null;
  if (waitingScreen) return;
  const box = renewAdBox(screen.querySelector('.ad-box'));
  box.dataset.adSlot = AD_SLOT;
  screenAd = { screen, box, key, asked: false, swaps: 0 };
  fitScreenAd();
}

/**
 * Leaves the results ad, its label and its link out while the window can't hold
 * them with the result and its buttons, as on a phone turned on its side, and
 * brings them back once it can. The ad is asked for when its box first shows,
 * and a placed ad stays in its box, so none is asked for twice. The loader
 * places an ad in any box still on the page, shown or not, so a box left out
 * before its ad arrived is swapped for an empty one, which is asked for as soon
 * as the unit this window gives it fits.
 */
function fitScreenAd() {
  if (!screenAd) return;
  const { screen, box } = screenAd;
  const ad = box.parentElement;
  ad.hidden = false;
  screen.classList.remove('crownless');
  // Until the loader has the box, it takes the size the stylesheet gives this
  // window. The loader's unit keeps its size after that, so the box does too.
  if (!screenAd.asked) {
    box.removeAttribute('style');
    box.dataset.adSize = sizeOf(box);
    const [width, height] = box.dataset.adSize.split('x');
    if (height) Object.assign(box.style, { width: `${width}px`, height: `${height}px`, minHeight: `${height}px` });
  }
  const overflows = () =>
    !box.offsetWidth ||
    screen.scrollHeight > screen.clientHeight ||
    screen.scrollWidth > screen.clientWidth;
  // The crown above the title gives way to the ad where the window can't hold both.
  if (overflows()) screen.classList.add('crownless');
  ad.hidden = overflows();
  if (ad.hidden) screen.classList.remove('crownless');
  if (!ad.hidden && !screenAd.asked) {
    screenAd.asked = true;
    const { key, swaps } = screenAd;
    // The loader keeps a key it is still placing, so a swapped box gets a key of its own.
    showAd(box, swaps ? `${key}/${swaps}` : key);
  } else if (ad.hidden && screenAd.asked && !screenAd.box.querySelector('ins')) {
    screenAd.box = renewAdBox(screenAd.box);
    screenAd.asked = false;
    screenAd.swaps++;
    fitScreenAd(); // The new box may fit at the size this window gives it.
  }
}
window.addEventListener('resize', fitScreenAd);

/** Swaps the box on a screen that is going away for an empty one, so no ad stays on the page out of view. */
function clearScreenAd(screen) {
  waitingScreen = null;
  screenAd = null;
  renewAdBox(screen.querySelector('.ad-box'));
}

// The player's first tap, key press, or screen-reader click.
const firstInput = new Promise((resolve) => {
  if (window.launchSkipped) return resolve(); // The player skipped before this script ran.
  for (const type of ['pointerdown', 'keydown', 'click'])
    window.addEventListener(type, resolve, { once: true, capture: true });
});

let playBox = null;
let playSize = '';
let playKeys = 0;
// When the ad beside the board was placed; Infinity while its request is pending.
let playPlacedAt = -Infinity;

// The box's size as the stylesheet sets it, such as "160x600"; empty where the ad doesn't fit.
const sizeOf = (box) =>
  box.offsetWidth ? `${box.offsetWidth}x${box.offsetHeight}` : '';

// The loader won't fill a box twice, so each ad gets a new box. The old one
// goes even when the new one is hidden, so no ad stays on the page out of view.
function renewPlayAd(ask = true) {
  // A request still waiting for the loader can't fill the box that leaves now, so it doesn't count.
  if (playPlacedAt === Infinity) playPlacedAt = -Infinity;
  playBox = renewAdBox(playBox);
  playSize = sizeOf(playBox);
  if (!playSize) return;
  playBox.dataset.adSize = playSize;
  if (!ask) return;
  const box = playBox;
  playPlacedAt = Infinity;
  // The minute starts once the loader has been asked to place the ad; a failed
  // request frees the next run to try again.
  showAd(box, `play/${++playKeys}`).then((placed) => {
    if (box === playBox) playPlacedAt = placed ? Date.now() : -Infinity;
  });
}

/**
 * Gives the ad beside the board a new box when the stylesheet has changed its size: the window
 * crossed into another ad size, or the results screen hid the rail or brought it back. A rail
 * brought back by the results closing (`afterResults`) gets an ad only if the last one has had
 * its minute; otherwise its box stays empty until a new run asks (newPlayAd).
 */
function fitPlayAd(afterResults = false) {
  if (!playBox || sizeOf(playBox) === playSize) return;
  renewPlayAd(!afterResults || Date.now() - playPlacedAt >= PLAY_AD_MIN_MS);
}

/** Fills `box`, beside the board, after the first tap or key press, and again whenever the window crosses into another ad size. */
function startPlayAd(box) {
  box.dataset.adSlot = PLAY_AD_SLOT;
  firstInput.then(() => {
    playBox = box;
    renewPlayAd();
    window.addEventListener('resize', () => fitPlayAd());
  });
}

/** A new run gets a new ad beside the board once the current one has shown for a minute. */
function newPlayAd() {
  if (playBox && Date.now() - playPlacedAt >= PLAY_AD_MIN_MS) renewPlayAd();
}

/**
 * Starts the ad beside the board. A visitor who may have bought ad-free starts
 * without it: the page's head script has already hidden the rail (the `ad-free`
 * class), so a buyer's game keeps the whole window from the first frame. The rail
 * comes back if the loader finds no valid token.
 */
function setUpPlayAd(rail) {
  const box = rail.querySelector('.play-ad-box');
  // The head script ran earlier; the token may have come or gone since.
  const buyer = mayBeAdFree();
  document.documentElement.classList.toggle('ad-free', buyer);
  if (!buyer) return startPlayAd(box);
  loadAds()
    .then(() => window.ihtfyAds.adFree())
    .then(
      (free) => {
        if (free) return;
        document.documentElement.classList.remove('ad-free');
        startPlayAd(box);
        // The token wasn't valid: a results screen already showing gets its ad now.
        if (waitingScreen) showScreenAd(waitingScreen.name, waitingScreen.screen, waitingScreen.key);
      },
      () => {}, // The loader didn't arrive, so no ad could show either.
    );
}
// ads:end

loadForBuyer();
setUpPlayAd(document.getElementById('playAd'));

const initialPosition = '7N/8/8/3q4/8/8/8/8 w - - 0 1';
// Target order and best move counts are shared by gameplay and the stats table.
const targets = [
  { square: 'h8', optimal: 0 },
  { square: 'f8', optimal: 2 },
  { square: 'e8', optimal: 3 },
  { square: 'c8', optimal: 6 },
  { square: 'b8', optimal: 9 },
  { square: 'h7', optimal: 5 },
  { square: 'g7', optimal: 3 },
  { square: 'e7', optimal: 6 },
  { square: 'c7', optimal: 6 },
  { square: 'a7', optimal: 8 },
  { square: 'h6', optimal: 8 },
  { square: 'g6', optimal: 5 },
  { square: 'f6', optimal: 3 },
  { square: 'b6', optimal: 6 },
  { square: 'a6', optimal: 7 },
  { square: 'h4', optimal: 7 },
  { square: 'g4', optimal: 5 },
  { square: 'f4', optimal: 3 },
  { square: 'b4', optimal: 6 },
  { square: 'a4', optimal: 5 },
  { square: 'h3', optimal: 4 },
  { square: 'g3', optimal: 3 },
  { square: 'e3', optimal: 2 },
  { square: 'c3', optimal: 4 },
  { square: 'a3', optimal: 2 },
  { square: 'h2', optimal: 4 },
  { square: 'f2', optimal: 2 },
  { square: 'e2', optimal: 3 },
  { square: 'c2', optimal: 4 },
  { square: 'b2', optimal: 5 },
  { square: 'g1', optimal: 4 },
  { square: 'f1', optimal: 3 },
  { square: 'e1', optimal: 3 },
  { square: 'c1', optimal: 6 },
  { square: 'b1', optimal: 3 },
  { square: 'a1', optimal: 3 },
];
const stats = targets.map((target) => ({
  ...target,
  moves: 0,
  time: 0,
  split: 0,
  rewinds: 0,
}));
let nextTarget = targets[1].square;
let currentSquare = targets[0].square;
let showTargets = true;
let showTimer = true;
let showMoves = true;
let qv = false;
let finished = false;
let timerInterval = null;
let moveCount = 0;
let targetCount = 0;
let t_start = null;
let undoCount = 0;
let showRoute = false;
const routeGraph = new Map();
const routeTrees = new Map();
let cachedRoute = [],
  cachedDestination = null;
function shortestRoute(source, target) {
  if (!target || inQVision(source) || inQVision(target)) return [];
  if (!routeGraph.size) {
    for (const file of 'abcdefgh')
      for (let rank = 1; rank <= 8; rank++) {
        const square = file + rank;
        if (inQVision(square)) continue;
        const neighbors = [];
        for (const [dx, dy] of [
          [-2, -1],
          [-2, 1],
          [-1, -2],
          [-1, 2],
          [1, -2],
          [1, 2],
          [2, -1],
          [2, 1],
        ]) {
          const f = file.charCodeAt(0) + dx,
            r = rank + dy;
          if (f < 97 || f > 104 || r < 1 || r > 8) continue;
          const next = String.fromCharCode(f) + r;
          if (!inQVision(next)) neighbors.push(next);
        }
        routeGraph.set(square, neighbors);
      }
  }
  if (!routeGraph.has(source) || !routeGraph.has(target)) return [];
  let distances = routeTrees.get(target);
  if (!distances) {
    distances = new Map([[target, 0]]);
    const queue = [target];
    for (let head = 0; head < queue.length; head++) {
      const square = queue[head];
      for (const next of routeGraph.get(square))
        if (!distances.has(next)) {
          distances.set(next, distances.get(square) + 1);
          queue.push(next);
        }
    }
    routeTrees.set(target, distances);
  }
  if (!distances.has(source)) return [];
  const path = [source];
  while (path.at(-1) !== target) {
    const square = path.at(-1);
    path.push(
      routeGraph
        .get(square)
        .find((next) => distances.get(next) === distances.get(square) - 1),
    );
  }
  return path;
}
function routeForPosition(source, target) {
  if (target === cachedDestination && cachedRoute[0] === source)
    return cachedRoute;
  if (target === cachedDestination && cachedRoute[1] === source)
    cachedRoute = cachedRoute.slice(1);
  else cachedRoute = shortestRoute(source, target);
  cachedDestination = target;
  return cachedRoute;
}

const flowOptions = {
  curve: 0.7,
  width: 10,
  numbers: true,
};
// Where the first pulse of light sits on a new route, and how far apart the pulses are. The
// flow-pulse animation moves them by one period.
const PULSE_START = 110;
const PULSE_PERIOD = 180;
// Dashes stacked from longest to shortest, each a sixth nearer the full color, stand in for a
// pulse that fades along a bell curve.
const PULSE_LAYERS = 6;
const PULSE_SPREAD = 24;
let flowGeometry = null,
  flowDrawingKey = null;

const routeOverlay = document.getElementById('routeOverlay');
// #flowPulse stays in the page while its paths change, so its animation carries on across moves.
routeOverlay.innerHTML =
  `<g fill="none" stroke-width="${flowOptions.width}" stroke-linecap="round" stroke-linejoin="round">` +
  '<path id="flowTrack" stroke="#ee4a1f"/><g id="flowPulse" stroke="#ffaa78"></g></g><g id="flowLabels"></g>';
const flowTrack = document.getElementById('flowTrack');
const flowPulse = document.getElementById('flowPulse');
const flowLabels = document.getElementById('flowLabels');

const reducedFlow = matchMedia('(prefers-reduced-motion: reduce)');

const statsPanel = document.getElementById('statsPanel');
const statsDisplay = document.getElementById('statsDisplay');
const movesDisplay = document.getElementById('moveCount');
const targetCountDisplay = document.getElementById('targetsHit');
const timerDisplay = document.getElementById('timerDisplay');
const statusDisplay = document.getElementById('gameStatus');

function analyzeSplits(completed) {
  const rates = completed
    .filter((stat) => stat.optimal > 0 && Number.isFinite(Number(stat.split)))
    .map((stat) => Number(stat.split) / stat.optimal)
    .sort((a, b) => a - b);
  const n = rates.length;
  const median = n
    ? n % 2
      ? rates[(n - 1) / 2]
      : (rates[n / 2 - 1] + rates[n / 2]) / 2
    : null;
  return {
    median,
    threshold: n >= 5 ? Math.max(median * 1.75, median + 0.75) : null,
  };
}

function updateStatsDisplay() {
  const longestSplit = Math.max(
    0,
    ...stats
      .slice(1, targetCount + 1)
      .map((stat) => Math.max(0, Number(stat.split) || 0)),
  );
  const { threshold } = analyzeSplits(stats.slice(1, targetCount + 1));
  statsDisplay.innerHTML = stats
    .slice(1)
    .map((stat, i) => {
      const completed = i < targetCount;
      const extra = completed ? stat.moves - stat.optimal : 0;
      const rate =
        completed && stat.optimal > 0 ? Number(stat.split) / stat.optimal : 0;
      const slow = completed && threshold !== null && rate > threshold;
      const cutoffSeconds =
        completed && threshold !== null && stat.optimal > 0
          ? threshold * stat.optimal
          : null;
      const fill =
        completed && longestSplit > 0
          ? Math.min(
              100,
              (Math.max(0, Number(stat.split) || 0) / longestSplit) * 100,
            )
          : 0;
      const cutoff =
        cutoffSeconds !== null && longestSplit > 0
          ? (cutoffSeconds / longestSplit) * 100
          : null;
      const excess = cutoff === null ? 0 : Math.max(0, fill - cutoff);
      const moveTitle =
        extra > 0
          ? `${extra} extra move${extra === 1 ? '' : 's'} above the best route`
          : completed
            ? 'Matches the best route'
            : '';
      const timeTitle = slow
        ? `${rate.toFixed(2)} seconds per optimal move; cutoff ${cutoffSeconds.toFixed(2)}s for ${stat.optimal} optimal moves; ${(Number(stat.split) - cutoffSeconds).toFixed(2)}s above cutoff`
        : '';
      return `<tr>
      <th scope="row">${stat.square}</th><td>${stat.optimal}</td>
      <td class="${extra > 0 ? 'extra-moves' : ''}" >${completed ? stat.moves : '—'}${extra > 0 ? `<button class="stat-modifier extra-badge" aria-haspopup="dialog" aria-controls="statTip" aria-expanded="false" data-stat-tip="extra" data-stat-note="${moveTitle}" aria-label="${moveTitle}. Show explanation">+${extra}</button>` : ''}</td>
      <td class="split-cell ${slow ? 'slow-split' : ''}" style="--split-fill:${fill}%;--split-base:${cutoff === null ? fill : Math.min(fill, cutoff)}%;--split-cutoff:${cutoff === null ? 0 : Math.min(100, cutoff)}%;--split-excess:${excess}%" data-cutoff-seconds="${cutoffSeconds === null ? '' : cutoffSeconds}" >${completed ? `${Number(stat.split).toFixed(2)}s` : '—'}${slow ? `<button class="stat-modifier slow-dot" aria-haspopup="dialog" aria-controls="statTip" aria-expanded="false" data-stat-tip="slow" data-stat-note="${timeTitle}" aria-label="Slow split. Show explanation"></button>` : ''}</td>
      <td class="undo-cell">${completed ? stat.rewinds : '—'}</td>
    </tr>`;
    })
    .join('');
}

function inQVision(square) {
  return (
    square[0] === 'd' ||
    square[1] === '5' ||
    Math.abs(square.charCodeAt(0) - 100) === Math.abs(Number(square[1]) - 5)
  );
}

function legalKnight(source, target) {
  const dx = Math.abs(source.charCodeAt(0) - target.charCodeAt(0));
  const dy = Math.abs(source.charCodeAt(1) - target.charCodeAt(1));
  return (dx === 1 && dy === 2) || (dx === 2 && dy === 1);
}

function startTimer() {
  if (t_start !== null || finished) return;
  t_start = performance.now();
  stats[0].time = t_start;
  timerInterval = setInterval(updateTimer, 1000);
}

function renderHighlights() {
  for (const [square, cell] of squares) {
    const attacked = inQVision(square);
    const isNextTarget = showTargets && square === nextTarget;
    cell.classList.toggle('queen-attacked', qv && attacked);
    cell.classList.toggle(
      'knight-available',
      showMoves &&
        !finished &&
        !attacked &&
        legalKnight(currentSquare, square),
    );
    cell.classList.toggle('next-target', isNextTarget);
    cell.setAttribute('role', 'button');
    cell.setAttribute('tabindex', square === currentSquare ? 0 : -1);
    cell.setAttribute(
      'aria-label',
      square +
        (square === currentSquare
          ? ', knight'
          : square === 'd5'
            ? ', queen'
            : '') +
        (isNextTarget ? ', next target' : '') +
        (qv && attacked ? ', attacked by queen' : ''),
    );
  }
  document.getElementById('nextTargetDisplay').textContent = showTargets
    ? nextTarget || '✓'
    : '••';
  document
    .getElementById('showTarget')
    .setAttribute('aria-pressed', String(showTargets));
  document
    .getElementById('nextTargetButton')
    .setAttribute('aria-pressed', String(showTargets));
  document.getElementById('progress').style.width =
    `${(targetCount / (targets.length - 1)) * 100}%`;
  document.getElementById('undoCount').textContent = undoCount;
  document.getElementById('rewind').disabled =
    finished || !stats[targetCount + 1]?.moves;
  document.getElementById('showRoute').disabled = finished;
  renderRoute();
}

function announceTarget() {
  statusDisplay.textContent = finished
    ? 'All targets reached. Open Stats to review your run.'
    : showTargets
      ? `Reach ${nextTarget} next.`
      : 'Target hidden.';
}

// The results replace the board and its controls, so the ad has no pop-up or backdrop around
// it and nothing to cover it. The header buttons are out of sight meanwhile.
const results = document.getElementById('solvedPanel');

// A held drag would keep following the pointer behind the backdrop and drop on release.
function showDialog(dialog) {
  board.cancelDrag();
  dialog.showModal();
}

function showSolved() {
  // A dialog left open would sit over the ad.
  document.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close());
  document.getElementById('solvedText').textContent =
    `All ${targetCount} targets reached in ${moveCount} moves.`;
  document.getElementById('layout').hidden = true;
  results.hidden = false;
  document.getElementById('app').classList.add('on-results');
  fitPlayAd();
  showScreenAd(AD_SCREEN, results, `${moveCount}/${Math.round(stats.at(-1).time)}`);
  document.getElementById('playAgain').focus();
}

function closeSolved() {
  if (results.hidden) return;
  clearScreenAd(results);
  results.hidden = true;
  document.getElementById('layout').hidden = false;
  document.getElementById('app').classList.remove('on-results');
  fitPlayAd(true);
  // The window may have changed size while the board was hidden.
  resizeBoard();
  boardElement.querySelector('[tabindex="0"]')?.focus();
}

const SHARE_LINK = 'https://knightpuzzle.ihtfy.com';

/** A circle for one target: the fewest moves, up to 2 extra, or more. */
function shareCircle({ moves, optimal }) {
  if (moves <= optimal) return '🟢';
  return moves <= optimal + 2 ? '🟡' : '🟠';
}

/** m:ss, or h:mm:ss from an hour. */
function shareTime(ms) {
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const tail = String(seconds % 60).padStart(2, '0');
  return hours
    ? `${hours}:${String(minutes).padStart(2, '0')}:${tail}`
    : `${minutes}:${tail}`;
}

/**
 * The finished tour as text: the board with a circle on each target, the facts,
 * and the link. It shows no order and no move, so it gives no route away.
 */
function shareText(reached, ms) {
  const drawn = new Map(
    reached.map((target) => [target.square, shareCircle(target)]),
  );
  drawn.set('d5', '👑').set(targets[0].square, '🐴');
  // What is left are the squares the queen guards.
  const rows = Array.from('87654321', (rank) =>
    Array.from('abcdefgh', (file) => drawn.get(file + rank) ?? '⬛').join(''),
  );
  const total = (key) => reached.reduce((sum, target) => sum + target[key], 0);
  return [
    `Knight Puzzle · ${reached.length} targets`,
    ...rows,
    `${total('moves')} moves (par ${total('optimal')}) · ${shareTime(ms)}`,
    SHARE_LINK,
  ].join('\n');
}

// A sheet the player closed, or a second tap while one is open.
const SHEET_CLOSED = ['AbortError', 'InvalidStateError'];

/** Opens the share sheet: 'shared', 'closed', or 'failed'. */
const openShareSheet = (text) =>
  navigator.share({ text }).then(
    () => 'shared',
    (error) => (SHEET_CLOSED.includes(error?.name) ? 'closed' : 'failed'),
  );

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}

/** Uses the share sheet on a touch device, and copies anywhere else or when the sheet fails. */
async function share(text) {
  const sheet =
    typeof navigator.share === 'function' &&
    matchMedia('(pointer: coarse)').matches;
  const outcome = sheet ? await openShareSheet(text) : 'failed';
  return outcome === 'failed' ? copyText(text) : outcome;
}

const SHARE_LABEL_MS = 2000;
let shareLabelTimer = null;

async function shareResult() {
  const outcome = await share(
    // The first entry is the square the knight starts on.
    shareText(stats.slice(1), stats.at(-1).time - t_start),
  );
  if (outcome !== 'copied' && outcome !== 'failed') return;
  const button = document.getElementById('shareResult');
  const status = document.getElementById('shareStatus');
  button.textContent = outcome === 'copied' ? 'Copied' : 'Failed';
  status.textContent = outcome === 'copied' ? 'Copied' : "Couldn't copy";
  clearTimeout(shareLabelTimer);
  shareLabelTimer = setTimeout(() => {
    button.textContent = 'Share';
    status.textContent = '';
  }, SHARE_LABEL_MS);
}

const SOLVED_DELAY_MS = 500;

const config = {
  draggable: true,
  // Only the knight and queen are drawn; chessboard.js also asks for a hidden white-pawn drag image.
  pieceTheme: (piece) => `images/pieces/${piece === 'bQ' ? 'bQ' : 'wN'}.webp`,
  position: initialPosition,
  onDragStart: (source, piece) => {
    if (finished || piece !== 'wN') return false;
  },
  onDrop: (source, target) => {
    if (
      finished ||
      source !== currentSquare ||
      !/^[a-h][1-8]$/.test(target) ||
      inQVision(target) ||
      !legalKnight(source, target)
    )
      return 'snapback';
    startTimer();
    currentSquare = target;
    movesDisplay.textContent = ++moveCount;
    stats[targetCount + 1].moves++;
    if (target === nextTarget) {
      targetCountDisplay.textContent = ++targetCount;
      stats[targetCount].time = performance.now();
      stats[targetCount].split = (
        (stats[targetCount].time - stats[targetCount - 1].time) /
        1000
      ).toFixed(2);
      nextTarget = targets[targetCount + 1]?.square ?? null;
      if (nextTarget === null) {
        finished = true;
        showRoute = false;
        document
          .getElementById('showRoute')
          .setAttribute('aria-pressed', 'false');
        clearInterval(timerInterval);
        timerInterval = null;
      }
      updateStatsDisplay();
    }
    renderHighlights();
    updateTimer();
    announceTarget();
    // A beat to see the last move before the board gives way to the results.
    if (finished) setTimeout(() => finished && showSolved(), SOLVED_DELAY_MS);
  },
};
const UPDATE_SETTINGS_KEY = 'knight-puzzle-update-settings';

function saveUpdateSettings() {
  try {
    sessionStorage.setItem(
      UPDATE_SETTINGS_KEY,
      JSON.stringify({ showTargets, showTimer, showMoves, qv }),
    );
  } catch {
    // Storage unavailable: proceed with the reload.
  }
}

function restoreUpdateSettings() {
  try {
    const raw = sessionStorage.getItem(UPDATE_SETTINGS_KEY);
    if (!raw) return;
    sessionStorage.removeItem(UPDATE_SETTINGS_KEY);
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return;
    if (typeof saved.showTargets === 'boolean') showTargets = saved.showTargets;
    if (typeof saved.showTimer === 'boolean') showTimer = saved.showTimer;
    if (typeof saved.showMoves === 'boolean') showMoves = saved.showMoves;
    if (typeof saved.qv === 'boolean') qv = saved.qv;
  } catch {
    // Ignore unavailable or malformed session storage.
  }
}

const board = Chessboard('board', config);
const boardElement = document.getElementById('board');
// chessboard.js replaces the squares only when it resizes.
let squares = findSquares();
let boardWidth = boardElement.getBoundingClientRect().width;
restoreUpdateSettings();
document
  .getElementById('showTimer')
  .setAttribute('aria-pressed', String(showTimer));
document
  .getElementById('queenVision')
  .setAttribute('aria-pressed', String(qv));
document
  .getElementById('knightVision')
  .setAttribute('aria-pressed', String(showMoves));
renderHighlights();
if (!showTargets) announceTarget();
updateTimer();
positionRouteOverlay();
updateStatsDisplay();

function findSquares() {
  return new Map(
    Array.from(boardElement.querySelectorAll('[data-square]'), (cell) => [
      cell.dataset.square,
      cell,
    ]),
  );
}

// Clicking a destination supplements dragging; both use the same validation.
function moveTo(square) {
  const source = currentSquare;
  if (config.onDrop(source, square) === 'snapback') return;
  // onDrop already drew the highlights, and moving the piece leaves the squares alone.
  board.move(`${source}-${square}`, false);
}
boardElement.addEventListener('click', (event) => {
  const square = event.target.closest('[data-square]')?.dataset.square;
  if (square && square !== currentSquare) moveTo(square);
});
boardElement.addEventListener('keydown', (event) => {
  const cell = event.target.closest('[data-square]');
  if (!cell) return;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    moveTo(cell.dataset.square);
    boardElement.querySelector(`[data-square="${currentSquare}"]`)?.focus();
    return;
  }
  const offset = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, 1],
    ArrowDown: [0, -1],
  }[event.key];
  if (!offset) return;
  event.preventDefault();
  const file = cell.dataset.square.charCodeAt(0) + offset[0];
  const rank = Number(cell.dataset.square[1]) + offset[1];
  if (file >= 97 && file <= 104 && rank >= 1 && rank <= 8) {
    boardElement
      .querySelector(`[data-square="${String.fromCharCode(file)}${rank}"]`)
      ?.focus();
  }
});

function resetRun() {
  board.position(initialPosition, false);
  currentSquare = targets[0].square;
  nextTarget = targets[1].square;
  finished = false;
  moveCount = targetCount = undoCount = 0;
  showRoute = false;
  document.getElementById('showRoute').setAttribute('aria-pressed', 'false');
  stats.forEach((stat) => {
    stat.moves = stat.time = stat.split = stat.rewinds = 0;
  });
  movesDisplay.textContent = targetCountDisplay.textContent = 0;
  t_start = null;
  clearInterval(timerInterval);
  timerInterval = null;
  renderHighlights();
  updateTimer();
  updateStatsDisplay();
  announceTarget();
  applyPendingUpdate();
  closeSolved();
  newPlayAd();
}

document.getElementById('confirmReset').addEventListener('click', () => {
  document.getElementById('resetConfirm').close();
  resetRun();
});

function updateTimer() {
  const elapsed =
    t_start === null
      ? 0
      : (finished ? stats.at(-1).time : performance.now()) - t_start;
  const seconds = Math.floor(elapsed / 1000);
  const duration = [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((value) => String(value).padStart(2, '0'))
    .join(':');
  timerDisplay.textContent = showTimer ? duration : '--:--:--';
}

document
  .getElementById('reset')
  .addEventListener('click', () =>
    showDialog(document.getElementById('resetConfirm')),
  );
document
  .getElementById('cancelReset')
  .addEventListener('click', () =>
    document.getElementById('resetConfirm').close(),
  );

document.getElementById('showTimer').addEventListener('click', () => {
  showTimer = !showTimer;
  document
    .getElementById('showTimer')
    .setAttribute('aria-pressed', String(showTimer));
  updateTimer();
});

function toggleTargets() {
  showTargets = !showTargets;
  renderHighlights();
  announceTarget();
}
document.getElementById('showTarget').addEventListener('click', toggleTargets);
document
  .getElementById('nextTargetButton')
  .addEventListener('click', toggleTargets);
document.getElementById('queenVision').addEventListener('click', () => {
  qv = !qv;
  document
    .getElementById('queenVision')
    .setAttribute('aria-pressed', String(qv));
  renderHighlights();
});
document.getElementById('knightVision').addEventListener('click', () => {
  showMoves = !showMoves;
  document
    .getElementById('knightVision')
    .setAttribute('aria-pressed', String(showMoves));
  renderHighlights();
});

document.getElementById('closeSolved').addEventListener('click', closeSolved);
// A page cached from before this button existed doesn't have it.
document
  .getElementById('shareResult')
  ?.addEventListener('click', () => void shareResult());
document.getElementById('playAgain').addEventListener('click', () => {
  resetRun();
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeSolved();
});

document.getElementById('statsButton').addEventListener('click', () => {
  updateStatsDisplay();
  showDialog(statsPanel);
});
document
  .getElementById('closeStats')
  .addEventListener('click', () => statsPanel.close());
statsPanel.addEventListener('click', (event) => {
  if (event.target !== statsPanel) return;
  const bounds = statsPanel.getBoundingClientRect();
  if (
    event.clientX < bounds.left ||
    event.clientX > bounds.right ||
    event.clientY < bounds.top ||
    event.clientY > bounds.bottom
  )
    statsPanel.close();
});

function resizeBoard() {
  const width = boardElement.getBoundingClientRect().width;
  // A hidden board measures 0 wide, and resizing to that would empty the squares.
  if (!width) return;
  if (width === boardWidth) {
    // The board may still have moved, and a held drag remembers where the squares were.
    board.cancelDrag();
    positionRouteOverlay();
    return;
  }
  boardWidth = width;
  // Resizing replaces the squares, so the focused one is focused again afterward.
  const focused = boardElement.contains(document.activeElement)
    ? document.activeElement.closest('[data-square]')?.dataset.square
    : undefined;
  board.resize();
  squares = findSquares();
  renderHighlights();
  positionRouteOverlay();
  if (focused) squares.get(focused).focus();
}
window.addEventListener('resize', resizeBoard);
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(resizeBoard).observe(
    document.getElementById('boardContainer'),
  );
}

function flowCurves(points) {
  const k = flowOptions.curve / 6;
  const tangents = points.map((p, i) => {
    const before = points[Math.max(0, i - 1)],
      after = points[Math.min(points.length - 1, i + 1)];
    const x = (after.x - before.x) * k,
      y = (after.y - before.y) * k;
    const scale = Math.min(
      1,
      x ? Math.min(p.x - 30, 770 - p.x) / Math.abs(x) : 1,
      y ? Math.min(p.y - 30, 770 - p.y) / Math.abs(y) : 1,
    );
    return { x: x * scale, y: y * scale };
  });
  return points.slice(1).map((b, i) => {
    const a = points[i],
      ta = tangents[i],
      tb = tangents[i + 1];
    return [
      a,
      { x: a.x + ta.x, y: a.y + ta.y },
      { x: b.x - tb.x, y: b.y - tb.y },
      b,
    ];
  });
}
function curveCommand(c) {
  return `C ${c[1].x} ${c[1].y} ${c[2].x} ${c[2].y} ${c[3].x} ${c[3].y}`;
}
function cubicPoint(c, t) {
  const u = 1 - t,
    a = u * u * u,
    b = 3 * u * u * t,
    d = 3 * u * t * t,
    e = t * t * t;
  return {
    x: a * c[0].x + b * c[1].x + d * c[2].x + e * c[3].x,
    y: a * c[0].y + b * c[1].y + d * c[2].y + e * c[3].y,
  };
}
function buildFlowGeometry(route) {
  const points = route.map((square) => ({
    x: (square.charCodeAt(0) - 97) * 100 + 50,
    y: (8 - Number(square[1])) * 100 + 50,
  }));
  let distance = 0;
  const steps = flowCurves(points).map((c) => {
    const start = distance;
    let previous = c[0];
    for (let i = 1; i <= 48; i++) {
      const p = cubicPoint(c, i / 48);
      distance += Math.hypot(p.x - previous.x, p.y - previous.y);
      previous = p;
    }
    return { command: curveCommand(c), start };
  });
  return { route: [...route], curve: flowOptions.curve, points, steps };
}
// Each pattern starts and ends halfway through its dash, which centers every layer on the same
// point and lets one offset move them all.
function pulsePaths(d) {
  let paths = '';
  for (let layer = 0; layer < PULSE_LAYERS; layer++) {
    // The round caps add half the line's width.
    const reach =
      PULSE_SPREAD * Math.sqrt(-Math.log((layer + 0.5) / PULSE_LAYERS)) -
      flowOptions.width / 2;
    paths += `<path d="${d}" stroke-opacity="${1 / (PULSE_LAYERS - layer)}" stroke-dasharray="${reach} ${PULSE_PERIOD - 2 * reach} ${reach} 0"/>`;
  }
  return paths;
}
function positionRouteOverlay() {
  const rect = document.querySelector('.board-b72b1').getBoundingClientRect(),
    wrap = document.getElementById('boardContainer'),
    bounds = wrap.getBoundingClientRect();
  Object.assign(routeOverlay.style, {
    left: rect.left - bounds.left - wrap.clientLeft + 'px',
    top: rect.top - bounds.top - wrap.clientTop + 'px',
    width: rect.width + 'px',
    height: rect.height + 'px',
  });
}
function renderRoute() {
  const destination = nextTarget;
  const route = showRoute ? routeForPosition(currentSquare, destination) : [];
  const drawingKey = `${showRoute}:${route.join(',')}:${flowOptions.curve}:${flowOptions.width}:${flowOptions.numbers}`;
  if (drawingKey === flowDrawingKey) return;
  flowDrawingKey = drawingKey;
  const steps = Math.max(0, route.length - 1);
  document.getElementById('routeCount').textContent = showRoute
    ? `${steps} move${steps === 1 ? '' : 's'}`
    : '';
  document.getElementById('routeSummary').textContent = showRoute
    ? `Best route from ${currentSquare}: ${route.join(', ')}.`
    : '';
  if (route.length < 2) {
    flowTrack.setAttribute('d', '');
    flowPulse.innerHTML = '';
    flowLabels.innerHTML = '';
    return;
  }
  let offset = flowGeometry?.route.indexOf(route[0]) ?? -1;
  if (
    !flowGeometry ||
    flowGeometry.curve !== flowOptions.curve ||
    offset < 0 ||
    flowGeometry.route.slice(offset).join(',') !== route.join(',')
  ) {
    flowGeometry = buildFlowGeometry(route);
    offset = 0;
  }
  // Following a route keeps its remaining curves and their original arc lengths.
  const geometry = flowGeometry,
    points = geometry.points.slice(offset),
    remaining = geometry.steps.slice(offset);
  const d =
    `M ${points[0].x} ${points[0].y} ` +
    remaining.map((step) => step.command).join(' ');
  flowTrack.setAttribute('d', d);
  flowPulse.innerHTML = pulsePaths(d);
  flowPulse.style.setProperty(
    '--pulse-offset',
    `${remaining[0].start - PULSE_START}px`,
  );
  flowLabels.innerHTML = flowOptions.numbers
    ? points
        .slice(1)
        .map(
          (p, i) =>
            `<g data-route-step="${i + 1}"><rect class="flow-step-bg" x="${p.x - 15}" y="${p.y - 14}" width="30" height="28" rx="9"/><text class="flow-step" x="${p.x}" y="${p.y}">${i + 1}</text></g>`,
        )
        .reverse()
        .join('')
    : '';
}

document.getElementById('showRoute').addEventListener('click', () => {
  showRoute = !showRoute;
  document
    .getElementById('showRoute')
    .setAttribute('aria-pressed', String(showRoute));
  renderRoute();
  statusDisplay.textContent = showRoute
    ? document.getElementById('routeSummary').textContent
    : 'Route hidden.';
});
document.getElementById('rewind').addEventListener('click', () => {
  if (finished || !stats[targetCount + 1]?.moves) return;
  moveCount -= stats[targetCount + 1].moves;
  stats[targetCount + 1].moves = 0;
  stats[targetCount + 1].rewinds++;
  undoCount++;
  currentSquare = targets[targetCount].square;
  board.position({ [currentSquare]: 'wN', d5: 'bQ' }, false);
  movesDisplay.textContent = moveCount;
  renderHighlights();
  updateTimer();
  updateStatsDisplay();
  statusDisplay.textContent = `Rewound to ${currentSquare}. Timer continues. ${undoCount} rewind${undoCount === 1 ? '' : 's'} used.`;
});
const howTo = document.getElementById('howTo');
const helpCarousel = document.getElementById('helpCarousel');
let helpStep = 0,
  helpScrollFrame = 0;
function updateHelpDots(index) {
  if (helpStep !== index)
    document.getElementById('helpAnnouncement').textContent = [
      'Move',
      'Stay safe',
      'Reach targets',
    ][index];
  helpStep = index;
  document
    .querySelectorAll('[data-help-dot]')
    .forEach((b, i) => b.setAttribute('aria-current', i === index));
}
function showHelpStep(index, instant = false) {
  index = Math.max(0, Math.min(2, index));
  helpCarousel.scrollTo({
    left: helpCarousel.clientWidth * index,
    behavior: instant || reducedFlow.matches ? 'instant' : 'smooth',
  });
  updateHelpDots(index);
}
document.getElementById('howToButton').onclick = () => {
  showDialog(howTo);
  showHelpStep(0, true);
};
document.getElementById('closeHowTo').onclick = () => howTo.close();
document.querySelectorAll('[data-help-dot]').forEach((b) => {
  b.onclick = () => showHelpStep(Number(b.dataset.helpDot));
});
helpCarousel.addEventListener('scroll', () => {
  cancelAnimationFrame(helpScrollFrame);
  helpScrollFrame = requestAnimationFrame(() =>
    updateHelpDots(
      Math.round(helpCarousel.scrollLeft / helpCarousel.clientWidth),
    ),
  );
});
function helpKeys(e) {
  let next;
  if (e.key === 'ArrowRight') next = Math.min(2, helpStep + 1);
  else if (e.key === 'ArrowLeft') next = Math.max(0, helpStep - 1);
  else if (e.key === 'Home') next = 0;
  else if (e.key === 'End') next = 2;
  else return;
  e.preventDefault();
  showHelpStep(next);
  if (e.target.matches('[data-help-dot]'))
    document.querySelector(`[data-help-dot="${next}"]`).focus();
}
helpCarousel.addEventListener('keydown', helpKeys);
document.querySelector('.help-dots').addEventListener('keydown', helpKeys);
let helpDrag = null;
helpCarousel.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || e.button !== 0) return;
  helpDrag = { x: e.clientX, left: helpCarousel.scrollLeft };
  helpCarousel.setPointerCapture(e.pointerId);
  helpCarousel.style.scrollSnapType = 'none';
});
helpCarousel.addEventListener('pointermove', (e) => {
  if (helpDrag)
    helpCarousel.scrollLeft = helpDrag.left + helpDrag.x - e.clientX;
});
function endHelpDrag() {
  if (!helpDrag) return;
  helpDrag = null;
  helpCarousel.style.scrollSnapType = '';
  showHelpStep(Math.round(helpCarousel.scrollLeft / helpCarousel.clientWidth));
}
helpCarousel.addEventListener('pointerup', endHelpDrag);
helpCarousel.addEventListener('pointercancel', endHelpDrag);
window.addEventListener('resize', () => {
  if (howTo.open) showHelpStep(helpStep, true);
});
document
  .querySelectorAll('[data-help-piece]')
  .forEach((img) =>
    img.setAttribute('href', `images/pieces/${img.dataset.helpPiece}.webp`),
  );
howTo.addEventListener('click', (e) => {
  if (e.target === howTo) {
    const r = howTo.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      howTo.close();
  }
});
const statTip = document.getElementById('statTip');
let tipOwner = null,
  tipPinned = false;
function statExplanation(key) {
  const { threshold } = analyzeSplits(stats.slice(1, targetCount + 1));
  const copy = {
    square: [
      'Square',
      'The target for this leg. Each leg starts at the previous target.',
    ],
    best: ['Best', 'Fewest safe knight moves from the previous target.'],
    moves: [
      'Moves',
      'Moves kept for this leg. Rewind clears moves on the unfinished leg.',
    ],
    split: [
      'Split time',
      'Time to reach this target, including retries. Bar width compares this time with the longest split. Blue shows used time up to the slow cutoff; red shows excess. The remaining space is unused. One seconds-per-optimal-move cutoff applies to every completed row, using its optimal move count, and updates throughout the run. Extra moves do not raise the time allowance. Hidden timer time still counts.',
    ],
    rewinds: [
      'Rewinds',
      `${undoCount} used this run. Each row counts retries for that target. Rewind keeps the timer running.`,
    ],
    extra: [
      'Extra moves',
      'Amber +N is how many moves exceeded the best route. Matching routes stay unmarked.',
    ],
    slow: [
      'Slow split',
      threshold === null
        ? 'Compared after 5 targets. Split time per optimal move must exceed both 1.75× the run median and the median + 0.75 seconds. Retries count toward time.'
        : `Split time per optimal move exceeds ${threshold.toFixed(2)} seconds. This is the higher of 1.75× the run median or the median + 0.75 seconds. Retries count toward time.`,
    ],
  };
  return copy[key];
}
function hideStatTip() {
  if (statTip.matches(':popover-open')) statTip.hidePopover();
  if (tipOwner) {
    tipOwner.setAttribute('aria-expanded', 'false');
    tipOwner.removeAttribute('aria-describedby');
  }
  tipOwner = null;
  tipPinned = false;
}
function showStatTip(owner, pin = false) {
  if (tipOwner === owner && tipPinned && !pin) return;
  hideStatTip();
  tipOwner = owner;
  tipPinned = pin;
  const [title, text] = statExplanation(owner.dataset.statTip);
  document.getElementById('statTipTitle').textContent = title;
  document.getElementById('statTipText').textContent =
    (owner.dataset.statNote ? owner.dataset.statNote + '. ' : '') + text;
  owner.setAttribute('aria-expanded', 'true');
  owner.setAttribute('aria-describedby', 'statTipText');
  statTip.showPopover();
  const r = owner.getBoundingClientRect(),
    box = statTip.getBoundingClientRect();
  const fitX = (x) => Math.max(12, Math.min(innerWidth - box.width - 12, x));
  const fitY = (y) => Math.max(12, Math.min(innerHeight - box.height - 12, y));
  const middleX = r.left + r.width / 2 - box.width / 2;
  const middleY = r.top + r.height / 2 - box.height / 2;
  const below = r.bottom + 8;
  const above = r.top - box.height - 8;
  // Below or above the button when either has room. On a short landscape screen neither does, so
  // the tip goes beside the button: over it, the tap's click would land on the tip and dismiss it.
  let left = fitX(middleX),
    top = fitY(below + box.height < innerHeight - 12 ? below : above);
  if (below + box.height >= innerHeight - 12 && above < 12) {
    const right = r.right + 8,
      beside = right + box.width <= innerWidth - 12 ? right : r.left - box.width - 8;
    left = fitX(beside);
    top = fitY(middleY);
  }
  statTip.style.left = left + 'px';
  statTip.style.top = top + 'px';
}
statsPanel.addEventListener('pointerover', (e) => {
  const b = e.target.closest('[data-stat-tip]');
  if (b && e.pointerType === 'mouse' && !tipPinned) showStatTip(b);
});
statsPanel.addEventListener('pointerout', (e) => {
  const b = e.target.closest('[data-stat-tip]');
  if (
    b &&
    b === tipOwner &&
    !tipPinned &&
    !b.contains(e.relatedTarget) &&
    !statTip.contains(e.relatedTarget)
  )
    hideStatTip();
});
statsPanel.addEventListener('focusin', (e) => {
  const b = e.target.closest('[data-stat-tip]');
  if (b && !tipPinned) showStatTip(b);
});
statsPanel.addEventListener('focusout', (e) => {
  if (
    !tipPinned &&
    !statTip.contains(e.relatedTarget) &&
    !e.relatedTarget?.closest('[data-stat-tip]')
  )
    hideStatTip();
});
statsPanel.addEventListener('click', (e) => {
  const b = e.target.closest('[data-stat-tip]');
  if (b) {
    if (tipOwner === b && tipPinned) hideStatTip();
    else showStatTip(b, true);
  } else if (!statTip.contains(e.target)) hideStatTip();
});
document.getElementById('closeStatTip').onclick = () => hideStatTip();
statsPanel.addEventListener('cancel', (e) => {
  if (statTip.matches(':popover-open')) {
    e.preventDefault();
    hideStatTip();
  }
});
statsPanel.addEventListener('close', hideStatTip);
statsPanel.querySelector('.table-wrap').addEventListener('scroll', hideStatTip);
window.addEventListener('resize', hideStatTip);
document.querySelectorAll('[data-stat-tip]').forEach((b) => {
  b.setAttribute('aria-controls', 'statTip');
  b.setAttribute('aria-haspopup', 'dialog');
  b.setAttribute('aria-expanded', 'false');
});

// Offline support. A new app version is applied only between games so a reload never loses a run.
let swRegistration = null;
let controllerChanged = false;
let waitingForLaunch = false;
function applyPendingUpdate() {
  if (t_start !== null || !swRegistration || waitingForLaunch) return;
  // Nor during the installed app's launch, which a reload would cut short; it's applied once that ends.
  const root = document.documentElement;
  if (root.classList.contains('launching')) {
    waitingForLaunch = true;
    const launch = new MutationObserver(() => {
      if (root.classList.contains('launching')) return;
      launch.disconnect();
      waitingForLaunch = false;
      applyPendingUpdate();
    });
    launch.observe(root, { attributeFilter: ['class'] });
    return;
  }
  if (controllerChanged) {
    saveUpdateSettings();
    location.reload();
  } else if (swRegistration.waiting && navigator.serviceWorker.controller) {
    swRegistration.waiting.postMessage('skipWaiting');
  }
}
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // The first install takes control without a reload; later ones swap in the new version.
    if (!hadController) {
      hadController = true;
      return;
    }
    controllerChanged = true;
    applyPendingUpdate();
  });
  navigator.serviceWorker
    .register('./service-worker.js')
    .then((registration) => {
      swRegistration = registration;
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed') applyPendingUpdate();
        });
      });
      applyPendingUpdate();
      // Installed apps can stay open for days, so check for updates when brought back.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible')
          registration.update().catch(() => {});
      });
    })
    .catch((err) => console.error('Service worker not registered.', err));
}

// Installed-app launch: the helmet from the launch screen makes a knight's move into the header
// logo, the long leg first and then the short one, while the launch screen fades to show the board.
globalThis.launchExit?.((overlay) => {
  const icon = document.getElementById('launch-icon');
  const logo = document.querySelector('.brand img');
  const from = icon.getBoundingClientRect();
  const to = logo.getBoundingClientRect();
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const corner = Math.abs(dy) >= Math.abs(dx) ? [0, dy] : [dx, 0];
  // Lifted in place like a picked-up piece while Chrome still shows or crossfades from its launch
  // screen (about 250 ms on a phone), then shrinking evenly along both legs.
  const lift = 1.12;
  const scale = to.width / from.width;
  const longLeg = Math.max(Math.abs(dx), Math.abs(dy));
  const midScale = lift + ((scale - lift) * longLeg) / (Math.abs(dx) + Math.abs(dy) || 1);
  const duration = 1100;
  const animations = [
    overlay.animate(
      { backgroundColor: ['#03142b', 'rgb(3 20 43 / 0)'] },
      { duration: 700, delay: 250, easing: 'ease-in', fill: 'forwards' },
    ),
    icon.animate(
      [
        { transform: 'none', borderRadius: '0%', easing: 'ease-in-out' },
        { transform: `scale(${lift})`, offset: 0.3, easing: 'cubic-bezier(0.45, 0, 0.55, 1)' },
        {
          transform: `translate(${corner[0]}px, ${corner[1]}px) scale(${midScale})`,
          offset: 0.66,
          easing: 'cubic-bezier(0.45, 0, 0.2, 1)',
        },
        // The logo's own corners: rx 96 of 512.
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, borderRadius: '18.75%' },
      ],
      { duration, fill: 'forwards' },
    ),
    // The real logo stays hidden until the helmet lands on it.
    logo.animate({ opacity: [0, 0] }, { duration }),
  ];
  // A resize or the ad rail coming back mid-flight (a stored ad-free token the loader rejects) can
  // move the helmet's start or the logo, so the flight skips to the end if either moves.
  const { clientWidth, clientHeight } = overlay;
  const check = () => {
    const now = logo.getBoundingClientRect();
    if (
      overlay.clientWidth !== clientWidth ||
      overlay.clientHeight !== clientHeight ||
      now.left !== to.left ||
      now.top !== to.top ||
      now.width !== to.width
    ) {
      animations.forEach((animation) => animation.finish());
    }
  };
  const moved = new MutationObserver(check);
  moved.observe(document.documentElement, { attributeFilter: ['class'] });
  addEventListener('resize', check);
  const stop = () => {
    moved.disconnect();
    removeEventListener('resize', check);
  };
  Promise.all(animations.map((animation) => animation.finished)).then(stop, stop);
  return animations;
});
