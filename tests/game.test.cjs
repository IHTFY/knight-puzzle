// @ts-nocheck -- existing strict-lint exception, tracked in #42
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

function game(globals = {}) {
  const elements = new Map();
  const windowListeners = {};
  let squares = [];
  let boardWidth = 400;
  let boardResizes = 0;
  const intervals = new Set();
  const timeouts = [];
  let now = 1000;
  let position;
  let dragCancels = 0;
  function element(id) {
    if (!elements.has(id)) {
      const classes = new Set();
      elements.set(id, {
        textContent: '',
        innerHTML: '',
        style: {
          setProperty(name, value) {
            this[name] = value;
          },
        },
        attributes: {},
        dataset: {},
        parentElement: {},
        cloneNode: () => ({ ...elements.get(id), dataset: {} }),
        replaceWith: (next) => elements.set(id, next),
        removeAttribute() {},
        focus() {},
        setAttribute(name, value) {
          this.attributes[name] = value;
        },
        showModal() {
          this.open = true;
        },
        close() {
          this.open = false;
        },
        classList: {
          add: (name) => classes.add(name),
          remove: (name) => classes.delete(name),
          toggle: (name, force = !classes.has(name)) =>
            force ? classes.add(name) : classes.delete(name),
          contains: (name) => classes.has(name),
        },
        querySelector: (selector) => element(selector),
        querySelectorAll: (selector) =>
          id === 'board' && selector === '[data-square]' ? squares : [],
        contains: () => false,
        clientLeft: 0,
        clientTop: 0,
        getBoundingClientRect: () => ({
          left: 0,
          top: 0,
          width: boardWidth,
          height: boardWidth,
        }),
        matches: () => false,
        addEventListener(event, handler) {
          this[event] = handler;
        },
      });
    }
    return elements.get(id);
  }
  // chessboard.js puts 64 new squares in the page each time it resizes.
  function drawSquares() {
    squares = [];
    for (let i = 0; i < 64; i++) {
      const square = 'abcdefgh'[i % 8] + (8 - Math.floor(i / 8));
      elements.delete(square);
      element(square).dataset.square = square;
      squares.push(element(square));
    }
  }
  const context = vm.createContext({
    document: {
      getElementById: element,
      documentElement: { classList: { toggle() {}, contains: () => false } },
      querySelector(selector) {
        if (selector === '.help-dots') return element('helpDots');
        return selector === '.board-b72b1' ? element('drawnBoard') : null;
      },
      querySelectorAll: () => [],
      addEventListener() {},
    },
    window: {
      addEventListener(event, handler) {
        windowListeners[event] ??= [];
        windowListeners[event].push(handler);
      },
    },
    navigator: { onLine: false },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    performance: { now: () => now },
    setTimeout(fn) {
      timeouts.push(fn);
      return timeouts.length;
    },
    setInterval(fn) {
      intervals.add(fn);
      return fn;
    },
    clearInterval(fn) {
      intervals.delete(fn);
    },
    Chessboard: () => {
      drawSquares();
      return {
        position(value) {
          position = value;
        },
        move() {},
        resize() {
          boardResizes++;
          drawSquares();
        },
        cancelDrag() {
          dragCancels++;
        },
      };
    },
    ...globals,
  });
  const run = (code) => vm.runInContext(code, context);
  run(readFileSync(new URL('../main.js', `file://${__filename}`), 'utf8'));
  return {
    run,
    element,
    intervals,
    // Runs the timers a move has scheduled.
    flushTimeouts: () => timeouts.splice(0).forEach((fn) => fn()),
    advance: (ms) => (now += ms),
    position: () => position,
    dragCancels: () => dragCancels,
    boardResizes: () => boardResizes,
    resizeWindow(width) {
      boardWidth = width;
      windowListeners.resize.forEach((listener) => listener());
    },
  };
}

// Independently enumerate safe squares and shortest knight paths.
const safe = [];
for (let rank = 8; rank >= 1; rank--) {
  for (let file = 7; file >= 0; file--) {
    if (file !== 3 && rank !== 5 && Math.abs(file - 3) !== Math.abs(rank - 5)) {
      safe.push(String.fromCharCode(97 + file) + rank);
    }
  }
}
function path(source, target) {
  const queue = [[source]];
  const seen = new Set([source]);
  for (const route of queue) {
    const last = route.at(-1);
    if (last === target) return route.slice(1);
    for (const square of safe) {
      const dx = Math.abs(square.charCodeAt(0) - last.charCodeAt(0));
      const dy = Math.abs(Number(square[1]) - Number(last[1]));
      if (dx * dy === 2 && !seen.has(square)) {
        seen.add(square);
        queue.push([...route, square]);
      }
    }
  }
  throw new Error(`No route from ${source} to ${target}`);
}

test('targets cover all safe squares in order and best counts are shortest paths', () => {
  const g = game();
  assert.deepEqual(
    JSON.parse(g.run('JSON.stringify(targets.map(t => t.square))')),
    safe,
  );
  const optimal = JSON.parse(
    g.run('JSON.stringify(targets.map(t => t.optimal))'),
  );
  assert.deepEqual(
    optimal,
    safe.map((square, i) => (i ? path(safe[i - 1], square).length : 0)),
  );
  assert.match(g.element('statsDisplay').innerHTML, /<th scope="row">e8<\/th>/);
});

test('rejects illegal, attacked, and off-board drops and prevents moving the queen', () => {
  const g = game();
  for (const target of ['offboard', 'h7', 'f7', 'd5']) {
    assert.equal(g.run(`config.onDrop('h8', '${target}')`), 'snapback');
  }
  assert.equal(g.run("config.onDragStart('d5', 'bQ')"), false);
  assert.equal(g.run('moveCount'), 0);
  assert.equal(g.intervals.size, 0);
  assert.equal(g.run("config.onDrop('h8', 'g6')"), undefined);
  assert.equal(g.run('moveCount'), 1);
  assert.equal(g.intervals.size, 1);
});

test('complete a tour, freeze final results, then reset and start again', () => {
  const g = game();
  let source = safe[0];
  let moves = 0;
  for (const target of safe.slice(1)) {
    for (const destination of path(source, target)) {
      g.advance(1100);
      assert.equal(
        g.run(`config.onDrop('${source}', '${destination}')`),
        undefined,
      );
      source = destination;
      moves++;
    }
  }
  assert.equal(g.run('finished'), true);
  // The results come a beat after the last move, as a screen of their own, not a dialog.
  assert.notEqual(g.element('solvedPanel').hidden, false);
  g.flushTimeouts();
  assert.equal(g.element('solvedPanel').hidden, false);
  assert.equal(g.element('layout').hidden, true);
  assert.equal(g.element('solvedPanel').open, undefined);
  assert.equal(g.element('.ad-box').dataset.adSlot, '6470163205');
  assert.equal(g.run('nextTarget'), null);
  assert.equal(g.run('targetCount'), 35);
  assert.equal(g.run('moveCount'), moves);
  assert.equal(g.intervals.size, 0);
  // The clock starts on the first legal move, so it misses that move's step.
  const finalTime = new Date((moves - 1) * 1100).toISOString().slice(11, 19);
  assert.equal(g.element('timerDisplay').textContent, finalTime);
  g.advance(5000);
  assert.equal(g.run("config.onDrop('a1', 'c2')"), 'snapback');
  assert.equal(g.run("config.onDragStart('a1', 'wN')"), false);
  assert.equal(g.run('config.onDragMove'), undefined);
  assert.equal(g.intervals.size, 0);
  assert.equal(g.run('moveCount'), moves);
  assert.equal(g.element('timerDisplay').textContent, finalTime);
  g.element('confirmReset').click();
  assert.equal(g.run('finished'), false);
  assert.equal(g.run('moveCount + targetCount'), 0);
  assert.equal(
    g.run('stats.every(s => s.moves === 0 && s.time === 0 && s.split === 0)'),
    true,
  );
  assert.equal(g.element('timerDisplay').textContent, '00:00:00');
  assert.equal(g.position(), g.run('initialPosition'));
  g.run("config.onDrop('h8', 'g6')");
  assert.equal(g.intervals.size, 1);
});

function finishTour(g) {
  let source = safe[0];
  for (const target of safe.slice(1)) {
    for (const destination of path(source, target)) {
      g.advance(1100);
      g.run(`config.onDrop('${source}', '${destination}')`);
      source = destination;
    }
  }
  g.flushTimeouts();
}

test('the results screen replaces the board; Back to board and Play again bring it back', () => {
  const g = game();
  assert.equal(g.element('layout').hidden, undefined);
  finishTour(g);
  assert.equal(g.element('layout').hidden, true);
  assert.equal(g.element('solvedPanel').hidden, false);
  assert.equal(g.element('app').classList.contains('on-results'), true);
  g.element('closeSolved').click();
  assert.equal(g.element('layout').hidden, false);
  assert.equal(g.element('solvedPanel').hidden, true);
  assert.equal(g.element('app').classList.contains('on-results'), false);
  assert.equal(g.run('finished'), true);
});

test('Play again leaves the results and starts a fresh run', () => {
  const g = game();
  finishTour(g);
  g.element('playAgain').click();
  assert.equal(g.element('solvedPanel').hidden, true);
  assert.equal(g.element('layout').hidden, false);
  assert.equal(g.run('finished'), false);
  assert.equal(g.run('moveCount + targetCount'), 0);
});

test('resetting from the results screen brings the board back', () => {
  const g = game();
  finishTour(g);
  g.element('confirmReset').click();
  assert.equal(g.element('solvedPanel').hidden, true);
  assert.equal(g.element('layout').hidden, false);
  assert.equal(g.element('app').classList.contains('on-results'), false);
});

test('a reset during the pause after the last move keeps the results away', () => {
  const g = game();
  let source = safe[0];
  for (const target of safe.slice(1))
    for (const destination of path(source, target)) {
      g.advance(1100);
      g.run(`config.onDrop('${source}', '${destination}')`);
      source = destination;
    }
  g.element('confirmReset').click();
  g.flushTimeouts();
  assert.notEqual(g.element('solvedPanel').hidden, false);
});

test('target, queen, and knight hints remain independent and persist after reset', () => {
  const g = game();
  const has = (square, name) => g.element(square).classList.contains(name);
  assert.equal(has('f8', 'next-target'), true);
  assert.equal(has('g6', 'knight-available'), true);
  g.element('queenVision').click();
  g.element('showTarget').click();
  g.element('knightVision').click();
  assert.equal(has('d5', 'queen-attacked'), true);
  assert.equal(has('f8', 'next-target'), false);
  assert.equal(has('g6', 'knight-available'), false);
  assert.equal(g.element('nextTargetDisplay').textContent, '••');
  assert.equal(
    g.element('nextTargetButton').attributes['aria-pressed'],
    'false',
  );
  assert.equal(
    g.run("config.onDrop('h8', 'g6')"),
    undefined,
    'moves remain legal with hints hidden',
  );
  g.element('confirmReset').click();
  assert.equal(has('d5', 'queen-attacked'), true);
  assert.equal(has('g6', 'knight-available'), false);
  g.element('nextTargetButton').click();
  assert.equal(has('f8', 'next-target'), true);
  assert.equal(g.element('showTarget').attributes['aria-pressed'], 'true');
  assert.equal(g.element('nextTargetDisplay').textContent, 'f8');
  g.element('knightVision').click();
  assert.equal(has('g6', 'knight-available'), true);
});

test('squares are labeled for the knight, the queen, and the hints', () => {
  const g = game();
  const label = (square) => g.element(square).attributes['aria-label'];
  g.element('queenVision').click();
  assert.equal(label('h8'), 'h8, knight');
  assert.equal(label('d5'), 'd5, queen, attacked by queen');
  assert.equal(label('f8'), 'f8, next target');
  assert.equal(label('a1'), 'a1');
  assert.equal(g.element('h8').attributes.tabindex, 0);
  assert.equal(g.element('g6').attributes.tabindex, -1);
  g.run("config.onDrop('h8', 'g6')");
  assert.equal(label('g6'), 'g6, knight');
  assert.equal(label('h8'), 'h8');
  assert.equal(g.element('g6').attributes.tabindex, 0);
});

test('only a new board width redraws the squares, and the new ones get the hints', () => {
  const g = game();
  g.resizeWindow(400);
  assert.equal(g.boardResizes(), 0);
  g.resizeWindow(0);
  assert.equal(g.boardResizes(), 0, 'a hidden board keeps its squares');
  g.resizeWindow(320.5);
  assert.equal(g.boardResizes(), 1);
  assert.equal(g.element('routeOverlay').style.width, '320.5px');
  assert.equal(g.element('g6').classList.contains('knight-available'), true);
  g.resizeWindow(320.5);
  assert.equal(g.boardResizes(), 1);
});

test('a window resize cancels a held drag even when the board keeps its width', () => {
  const g = game();
  const before = g.dragCancels();
  g.resizeWindow(400);
  assert.equal(g.dragCancels(), before + 1);
});

test('the route keeps its curves and its pulse in place while the knight follows it', () => {
  const g = game();
  // The last target is far enough away to leave steps after the first.
  g.run("nextTarget = targets[targets.length - 1].square");
  g.element('showRoute').click();
  const route = JSON.parse(g.run('JSON.stringify(cachedRoute)'));
  assert.ok(route.length > 3);
  const curves = () => g.element('flowTrack').attributes.d.split(' C ').slice(1);
  const offset = () =>
    parseFloat(g.element('flowPulse').style['--pulse-offset']);
  const allCurves = curves();
  assert.equal(allCurves.length, route.length - 1);
  assert.equal(offset(), -110);
  const firstStep = g.run('flowGeometry.steps[1].start');
  // A knight's step is 223.6 units long, and its curve a little longer.
  assert.ok(firstStep > 223 && firstStep < 260, String(firstStep));

  g.run(`config.onDrop('${route[0]}', '${route[1]}')`);
  assert.deepEqual(curves(), allCurves.slice(1));
  assert.ok(Math.abs(offset() - (firstStep - 110)) < 1e-9);
  assert.equal(
    g.element('routeCount').textContent,
    `${route.length - 2} moves`,
  );

  g.element('showRoute').click();
  assert.equal(g.element('flowTrack').attributes.d, '');
  assert.equal(g.element('flowPulse').innerHTML, '');
  assert.equal(g.element('flowLabels').innerHTML, '');
});

test('the pulse layers add up to a bell curve and repeat every 180 units', () => {
  const g = game();
  g.element('showRoute').click();
  const layers = [
    ...g
      .element('flowPulse')
      .innerHTML.matchAll(/stroke-opacity="([^"]+)" stroke-dasharray="([^"]+)"/g),
  ].map(([, opacity, dashes]) => ({
    opacity: Number(opacity),
    dashes: dashes.split(' ').map(Number),
  }));
  assert.equal(layers.length, 6);
  for (const { dashes } of layers) {
    assert.equal(dashes[0], dashes[2]);
    assert.ok(dashes.every((dash) => dash >= 0));
    assert.ok(Math.abs(dashes.reduce((a, b) => a + b) - 180) < 1e-9);
  }
  for (let distance = 0; distance <= 90; distance++) {
    let clear = 1;
    for (const { opacity, dashes } of layers)
      if (distance <= dashes[0] + 5) clear *= 1 - opacity;
    const bell = Math.exp(-((distance / 24) ** 2));
    assert.ok(Math.abs(1 - clear - bell) <= 1 / 12 + 1e-9, String(distance));
  }
});

test('timer continues while hidden and restores elapsed time', () => {
  const g = game();
  g.run("config.onDrop('h8', 'g6')");
  g.element('showTimer').click();
  g.advance(61000);
  g.run('updateTimer()');
  assert.equal(g.element('timerDisplay').textContent, '--:--:--');
  assert.equal(g.intervals.size, 1);
  g.element('showTimer').click();
  assert.equal(g.element('timerDisplay').textContent, '00:01:01');
  assert.equal(g.element('showTimer').attributes['aria-pressed'], 'true');
});

test('stats mark only excess moves and slow completed splits, normalized by optimal moves', () => {
  const g = game();
  g.run(`targetCount = 8;
    const sample = [[2,4],[5,10],[6,12],[9,18],[7,14],[3,17],[6,12],[8,42]];
    sample.forEach(([moves,split],i) => Object.assign(stats[i+1], { moves, split }));
    updateStatsDisplay();`);
  const html = g.element('statsDisplay').innerHTML;
  assert.equal((html.match(/class="extra-moves"/g) || []).length, 3);
  assert.equal((html.match(/class="split-cell slow-split"/g) || []).length, 2);
  const rows = html.split('<tr>').slice(1);
  assert.doesNotMatch(rows[0], /extra-moves|slow-split/);
  assert.doesNotMatch(
    rows[4],
    /slow-split/,
    'a longer route at normal pace is not slow',
  );
  assert.match(rows[5], /slow-split/, 'a perfect route may still be slow');
  assert.doesNotMatch(
    rows[8],
    /extra-moves|slow-split/,
    'unfinished targets have no warnings',
  );
  g.run('targetCount = 4; updateStatsDisplay()');
  assert.doesNotMatch(
    g.element('statsDisplay').innerHTML,
    /class="split-cell slow-split"/,
  );
});

test('slow split thresholds handle an even median and small timing differences', () => {
  const g = game();
  assert.equal(g.run('analyzeSplits([]).threshold'), null);
  assert.equal(
    g.run(
      'analyzeSplits([1,2,3,4,5,6].map(split => ({optimal:1,split}))).median',
    ),
    3.5,
  );
  assert.equal(
    g.run('analyzeSplits(Array(5).fill({optimal:1,split:0})).threshold'),
    0.75,
  );
  assert.equal(
    g.run('analyzeSplits(Array(5).fill({optimal:1,split:2})).threshold'),
    3.5,
  );
});

test('extra player moves do not raise split allowances', () => {
  const g = game();
  g.run(
    `targetCount=5; stats.slice(1,6).forEach(s=>{s.moves=s.optimal; s.split=s.optimal*2;}); updateStatsDisplay();`,
  );
  const cutoffs = (html) =>
    [...html.matchAll(/data-cutoff-seconds="([^"]*)"/g)].map((m) => m[1]);
  const before = cutoffs(g.element('statsDisplay').innerHTML);
  assert.equal(g.run('analyzeSplits(stats.slice(1,6)).threshold'), 3.5);
  g.run('stats.slice(1,6).forEach(s=>s.moves+=100); updateStatsDisplay();');
  assert.equal(g.run('analyzeSplits(stats.slice(1,6)).threshold'), 3.5);
  assert.deepEqual(cutoffs(g.element('statsDisplay').innerHTML), before);
});

test('new completed targets update earlier split cutoffs retroactively', () => {
  const g = game();
  g.run(
    `targetCount=5; stats.slice(1,6).forEach((s,i)=>{s.moves=s.optimal; s.split=s.optimal*(i+1);}); updateStatsDisplay();`,
  );
  assert.equal(g.run('analyzeSplits(stats.slice(1,6)).threshold'), 5.25);
  assert.match(
    g.element('statsDisplay').innerHTML.split('<tr>')[1],
    /data-cutoff-seconds="10.5"/,
  );
  g.run(
    'targetCount=6; stats[6].moves=stats[6].optimal; stats[6].split=stats[6].optimal*10; updateStatsDisplay();',
  );
  assert.equal(g.run('analyzeSplits(stats.slice(1,7)).threshold'), 6.125);
  assert.match(
    g.element('statsDisplay').innerHTML.split('<tr>')[1],
    /data-cutoff-seconds="12.25"/,
  );
});

test('best routes are safe and shortest for every pair of safe squares', () => {
  const g = game();
  for (const source of safe) {
    for (const target of safe) {
      const route = JSON.parse(
        g.run(`JSON.stringify(shortestRoute('${source}', '${target}'))`),
      );
      assert.equal(route[0], source);
      assert.equal(route.at(-1), target);
      assert.equal(
        route.length - 1,
        source === target ? 0 : path(source, target).length,
      );
      for (let i = 1; i < route.length; i++) {
        assert.ok(safe.includes(route[i]));
        assert.equal(
          g.run(`legalKnight('${route[i - 1]}', '${route[i]}')`),
          true,
        );
      }
    }
  }
  assert.equal(g.run("shortestRoute('h8', null).length"), 0);
});

test('route cache reuses the remaining path and searches only for new destinations', () => {
  const g = game();
  g.run("const initialRoute = routeForPosition('h8', 'a1')");
  const initial = JSON.parse(g.run('JSON.stringify(initialRoute)'));
  assert.equal(g.run("routeForPosition('h8', 'a1') === initialRoute"), true);
  const trees = g.run('routeTrees.size');
  g.run(`const remainingRoute = routeForPosition('${initial[1]}', 'a1')`);
  assert.deepEqual(
    JSON.parse(g.run('JSON.stringify(remainingRoute)')),
    initial.slice(1),
  );
  assert.equal(g.run('routeTrees.size'), trees);
  assert.equal(
    g.run(`routeForPosition('${initial[1]}', 'a1') === remainingRoute`),
    true,
  );
  const detour = safe.find((square) => !initial.includes(square));
  assert.deepEqual(
    JSON.parse(g.run(`JSON.stringify(routeForPosition('${detour}', 'a1'))`)),
    JSON.parse(g.run(`JSON.stringify(shortestRoute('${detour}', 'a1'))`)),
  );
  assert.equal(g.run('routeTrees.size'), trees);
  g.run("routeForPosition('h8', 'f8')");
  assert.equal(g.run('routeTrees.size'), trees + 1);
  assert.equal(g.run("shortestRoute('h8', 'a8').length"), 0);
  assert.equal(g.run("routeForPosition('h8', null).length"), 0);
});

test('rewind clears only the current leg and preserves elapsed time and completed stats', () => {
  const g = game();
  g.run("config.onDrop('h8', 'g6')");
  const start = g.run('t_start');
  g.advance(5000);
  g.element('rewind').click();
  assert.equal(g.run('currentSquare'), 'h8');
  assert.equal(g.run('moveCount'), 0);
  assert.equal(g.run('stats[1].moves'), 0);
  assert.equal(g.run('undoCount'), 1);
  assert.equal(
    g.element('gameStatus').textContent,
    'Rewound to h8. Timer continues. 1 rewind used.',
  );
  assert.equal(g.run('t_start'), start);
  assert.equal(g.intervals.size, 1);
  assert.equal(g.element('timerDisplay').textContent, '00:00:05');
  g.element('rewind').click();
  assert.equal(g.run('undoCount'), 1, 'empty legs do not count as rewinds');
  g.run("config.onDrop('h8', 'g6')");
  g.advance(1000);
  g.run("config.onDrop('g6', 'f8')");
  const completed = g.run('JSON.stringify(stats[1])');
  assert.equal(g.run('stats[1].moves'), 2);
  assert.equal(g.run('stats[1].rewinds'), 1);
  assert.equal(g.run('Number(stats[1].split)'), 6);
  g.run("config.onDrop('f8', 'g6')");
  g.element('rewind').click();
  assert.equal(g.run('currentSquare'), 'f8');
  assert.equal(g.run('nextTarget'), 'e8');
  assert.equal(g.run('moveCount'), 2);
  assert.equal(g.run('targetCount'), 1);
  assert.equal(g.run('undoCount'), 2);
  assert.equal(
    g.element('gameStatus').textContent,
    'Rewound to f8. Timer continues. 2 rewinds used.',
  );
  assert.equal(g.run('stats[2].rewinds'), 1);
  assert.equal(g.run('JSON.stringify(stats[1])'), completed);
  g.element('confirmReset').click();
  assert.equal(g.run('undoCount'), 0);
  assert.equal(g.run('stats.every(s => s.rewinds === 0)'), true);
  assert.equal(g.run('t_start'), null);
});

test('reset opens confirmation and cancellation preserves the run', () => {
  const g = game();
  g.run("config.onDrop('h8', 'g6')");
  g.element('reset').click();
  assert.equal(g.element('resetConfirm').open, true);
  assert.equal(g.dragCancels(), 1);
  assert.equal(g.run('moveCount'), 1);
  g.element('cancelReset').click();
  assert.equal(g.element('resetConfirm').open, false);
  assert.equal(g.run('currentSquare'), 'g6');
  assert.equal(g.intervals.size, 1);
  g.element('reset').click();
  g.element('confirmReset').click();
  assert.equal(g.element('resetConfirm').open, false);
  assert.equal(g.run('currentSquare'), 'h8');
  assert.equal(g.run('moveCount'), 0);
  assert.equal(g.intervals.size, 0);
});

test('app updates wait until no game is in progress', async () => {
  const listeners = {};
  const posted = [];
  let reloads = 0;
  const registration = {
    waiting: null,
    addEventListener(event, handler) {
      listeners[event] = handler;
    },
    update: async () => {},
  };
  const serviceWorker = {
    controller: {},
    addEventListener(event, handler) {
      listeners[event] = handler;
    },
    register: async () => registration,
  };
  const g = game({
    navigator: { serviceWorker },
    location: { reload: () => reloads++ },
  });
  await new Promise(setImmediate);

  // Start a game, then a new version finishes installing.
  g.run("config.onDrop('h8', 'g6')");
  const installing = {
    state: 'installing',
    addEventListener(event, handler) {
      this.onchange = handler;
    },
  };
  registration.installing = installing;
  listeners.updatefound();
  installing.state = 'installed';
  registration.waiting = { postMessage: (message) => posted.push(message) };
  installing.onchange();
  assert.deepEqual(posted, [], 'no update while a game is in progress');

  // Rewinding to zero moves still leaves a run in progress.
  g.element('rewind').click();
  assert.equal(g.run('moveCount'), 0);
  assert.equal(g.run('t_start !== null'), true);
  g.run('applyPendingUpdate()');
  assert.deepEqual(posted, []);

  // Another tab activates it: still no reload mid-game.
  listeners.controllerchange();
  assert.equal(reloads, 0);

  // Resetting applies the update.
  g.element('confirmReset').click();
  assert.equal(reloads, 1);
});

test('display settings survive a reset that reloads for a waiting update', async () => {
  const store = new Map();
  const sessionStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  const listeners = {};
  let reloads = 0;
  const registration = {
    waiting: null,
    addEventListener(event, handler) {
      listeners[event] = handler;
    },
    update: async () => {},
  };
  const serviceWorker = {
    controller: {},
    addEventListener(event, handler) {
      listeners[event] = handler;
    },
    register: async () => registration,
  };
  const first = game({
    navigator: { serviceWorker },
    location: { reload: () => reloads++ },
    sessionStorage,
  });
  await new Promise(setImmediate);

  first.element('queenVision').click();
  first.element('showTarget').click();
  first.element('knightVision').click();
  first.element('showTimer').click();
  first.run("config.onDrop('h8', 'g6')");
  listeners.controllerchange();
  assert.equal(reloads, 0);
  first.element('confirmReset').click();
  assert.equal(reloads, 1);

  const reloaded = game({ sessionStorage });
  assert.equal(reloaded.element('d5').classList.contains('queen-attacked'), true);
  assert.equal(reloaded.element('f8').classList.contains('next-target'), false);
  assert.equal(
    reloaded.element('g6').classList.contains('knight-available'),
    false,
  );
  assert.equal(reloaded.element('timerDisplay').textContent, '--:--:--');
  assert.equal(reloaded.element('gameStatus').textContent, 'Target hidden.');
  assert.equal(
    reloaded.element('queenVision').attributes['aria-pressed'],
    'true',
  );
  assert.equal(
    reloaded.element('showTarget').attributes['aria-pressed'],
    'false',
  );
  assert.equal(
    reloaded.element('nextTargetButton').attributes['aria-pressed'],
    'false',
  );
  assert.equal(
    reloaded.element('knightVision').attributes['aria-pressed'],
    'false',
  );
  assert.equal(
    reloaded.element('showTimer').attributes['aria-pressed'],
    'false',
  );

  // The handoff is one-shot, so a later fresh load starts with defaults again.
  const fresh = game({ sessionStorage });
  assert.equal(fresh.element('d5').classList.contains('queen-attacked'), false);
  assert.equal(fresh.element('f8').classList.contains('next-target'), true);
  assert.equal(
    fresh.element('g6').classList.contains('knight-available'),
    true,
  );
  assert.equal(fresh.element('timerDisplay').textContent, '00:00:00');
});

test('a waiting update is activated straight away when idle', async () => {
  const posted = [];
  const registration = {
    waiting: { postMessage: (message) => posted.push(message) },
    addEventListener() {},
    update: async () => {},
  };
  const serviceWorker = {
    controller: {},
    addEventListener() {},
    register: async () => registration,
  };
  game({ navigator: { serviceWorker }, location: { reload() {} } });
  await new Promise(setImmediate);
  assert.deepEqual(posted, ['skipWaiting']);
});

test('a waiting update waits for the installed app launch to end', async () => {
  const posted = [];
  const registration = {
    waiting: { postMessage: (message) => posted.push(message) },
    addEventListener() {},
    update: async () => {},
  };
  const serviceWorker = {
    controller: {},
    addEventListener() {},
    register: async () => registration,
  };
  const g = game({ navigator: { serviceWorker }, location: { reload() {} } });
  // The launch is still playing when the registration resolves.
  g.run(`
    globalThis.launching = true;
    document.documentElement.classList.contains = (name) => name === 'launching' && launching;
    globalThis.MutationObserver = class {
      constructor(callback) { globalThis.classChanged = callback; }
      observe() {}
      disconnect() {}
    };
  `);
  await new Promise(setImmediate);
  assert.deepEqual(posted, [], 'no update mid-launch');
  g.run('classChanged()');
  assert.deepEqual(posted, [], 'a class change that leaves the launch going');
  g.run('launching = false; classChanged()');
  assert.deepEqual(posted, ['skipWaiting'], 'applied once the launch ends');
});

test('a later update reloads an idle page that first installed without a controller', async () => {
  const listeners = {};
  const posted = [];
  let reloads = 0;
  const registration = {
    waiting: null,
    addEventListener(event, handler) {
      listeners[event] = handler;
    },
    update: async () => {},
  };
  const serviceWorker = {
    controller: null,
    addEventListener(event, handler) {
      listeners[event] = handler;
    },
    register: async () => registration,
  };
  const g = game({
    navigator: { serviceWorker },
    location: { reload: () => reloads++ },
  });
  await new Promise(setImmediate);

  // The initial install claims this previously uncontrolled first-visit page.
  serviceWorker.controller = { version: 'first' };
  listeners.controllerchange();
  assert.equal(reloads, 0, 'first install must not reload');

  // A later release installs while that same page is still open and idle.
  const installing = {
    state: 'installing',
    addEventListener(event, handler) {
      this.onchange = handler;
    },
  };
  registration.installing = installing;
  listeners.updatefound();
  registration.waiting = { postMessage: (message) => posted.push(message) };
  installing.state = 'installed';
  installing.onchange();
  assert.deepEqual(posted, ['skipWaiting'], 'the page activates the later update');
  serviceWorker.controller = { version: 'second' };
  registration.waiting = null;
  listeners.controllerchange();
  assert.equal(g.run('t_start'), null, 'no run blocks the reload');
  assert.equal(reloads, 1, 'later activation must load the new app code');
});

/** The text for 35 targets, each reached with the given moves over its shortest route. */
function shared(extras, ms = 754000) {
  const g = game();
  return g.run(`shareText(targets.slice(1).map((target, i) => ({
    ...target,
    moves: target.optimal + ${JSON.stringify(extras)}[i],
  })), ${ms})`);
}
const everyTarget = (extra) => Array.from({ length: 35 }, () => extra);

test('the best, a middling, and a slow tour read as expected', () => {
  assert.equal(
    shared(everyTarget(0), 59999),
    `Knight Puzzle · 35 targets
⬛🟢🟢⬛🟢🟢⬛🐴
🟢⬛🟢⬛🟢⬛🟢🟢
🟢🟢⬛⬛⬛🟢🟢🟢
⬛⬛⬛👑⬛⬛⬛⬛
🟢🟢⬛⬛⬛🟢🟢🟢
🟢⬛🟢⬛🟢⬛🟢🟢
⬛🟢🟢⬛🟢🟢⬛🟢
🟢🟢🟢⬛🟢🟢🟢⬛
158 moves (par 158) · 0:59
https://knightpuzzle.ihtfy.com`,
  );
  const middling = everyTarget(0);
  middling[3] = 1;
  middling[9] = 2;
  middling[10] = 3;
  middling[34] = 12;
  assert.equal(
    shared(middling),
    `Knight Puzzle · 35 targets
⬛🟡🟢⬛🟢🟢⬛🐴
🟢⬛🟢⬛🟢⬛🟢🟢
🟢🟢⬛⬛⬛🟢🟠🟡
⬛⬛⬛👑⬛⬛⬛⬛
🟢🟢⬛⬛⬛🟢🟢🟢
🟢⬛🟢⬛🟢⬛🟢🟢
⬛🟢🟢⬛🟢🟢⬛🟢
🟠🟢🟢⬛🟢🟢🟢⬛
176 moves (par 158) · 12:34
https://knightpuzzle.ihtfy.com`,
  );
  assert.equal(
    shared(everyTarget(40), 3723000),
    `Knight Puzzle · 35 targets
⬛🟠🟠⬛🟠🟠⬛🐴
🟠⬛🟠⬛🟠⬛🟠🟠
🟠🟠⬛⬛⬛🟠🟠🟠
⬛⬛⬛👑⬛⬛⬛⬛
🟠🟠⬛⬛⬛🟠🟠🟠
🟠⬛🟠⬛🟠⬛🟠🟠
⬛🟠🟠⬛🟠🟠⬛🟠
🟠🟠🟠⬛🟠🟠🟠⬛
1558 moves (par 158) · 1:02:03
https://knightpuzzle.ihtfy.com`,
  );
});

test('two routes with the same score send the same text', () => {
  /** Plays the tour, taking `route` to the first target. */
  const play = (route) => {
    const g = game();
    let at = 'h8';
    const go = (squares) => {
      for (const square of squares) {
        assert.notEqual(g.run(`config.onDrop('${at}', '${square}')`), 'snapback');
        g.advance(1000);
        at = square;
      }
    };
    go(route);
    for (const target of safe.slice(safe.indexOf(at) + 1)) go(path(at, target));
    return g.run('shareText(stats.slice(1), stats.at(-1).time - t_start)');
  };
  // Both reach f8 in 4 moves, by way of different squares.
  const first = play(['g6', 'h8', 'g6', 'f8']);
  const second = play(['g6', 'h4', 'g6', 'f8']);
  assert.match(first, /\n⬛🟢🟢⬛🟢🟡⬛🐴\n/u);
  assert.equal(first, second);
});

test('a shared tour uses only emoji any phone draws in color, and fits one post', () => {
  for (const extra of [0, 1, 2, 3, 99]) {
    const text = shared(everyTarget(extra), 359999000);
    const symbols = text.match(/[^\x20-\x7e\n·]/gu);
    assert.equal(symbols.length, 64);
    for (const symbol of symbols) assert.match(symbol, /^\p{Emoji_Presentation}$/u);
    // A post counts an emoji as 2 characters and a link as 23. `length` counts 1 or 2 per emoji.
    assert.ok(text.replace(/https:\S+/, '').length + symbols.length + 23 < 280);
  }
});
