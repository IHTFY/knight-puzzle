// @ts-nocheck -- existing strict-lint exception, tracked in #42
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

// The ad code lives in main.js between markers.
const source = readFileSync(`${__dirname}/../main.js`, 'utf8').match(/\/\/ ads:start\n([\s\S]*?)\/\/ ads:end/)[1];
let added;
let shown;
let online;
let stored;
let cookie;
let context;
let listeners;
let railSize;
let now;
let classes;

const tick = () => new Promise((resolve) => setTimeout(resolve));
const box = () => ({ isConnected: true });
const showAd = (...args) => context.showAd(...args);

beforeEach(() => {
  added = [];
  shown = [];
  online = true;
  stored = {};
  cookie = '';
  listeners = {};
  railSize = [160, 600];
  now = 1_000_000;
  // The page's head script sets this class for a browser that may hold a token.
  classes = Object.assign(new Set(['ad-free']), {
    contains(name) { return this.has(name); },
    remove(name) { this.delete(name); },
    toggle(name, force) { if (force) this.add(name); else this.delete(name); },
  });
  // Record script tags instead of fetching them; a fresh context has no loader request.
  context = vm.createContext({
    Error,
    Promise,
    Date: { now: () => now },
    document: {
      createElement: () => {
        const listeners = {};
        const el = {
          removed: false,
          addEventListener: (name, fn) => (listeners[name] = fn),
          fire: (name) => listeners[name](),
          remove() { el.removed = true; },
        };
        return el;
      },
      head: { appendChild: (el) => added.push(el) },
      documentElement: { classList: classes },
      get cookie() { return cookie; },
    },
    localStorage: { getItem: (key) => stored[key] ?? null },
    navigator: { get onLine() { return online; } },
    window: {
      ihtfyAds: { show: (b, key) => shown.push([b, key]) },
      addEventListener: (type, fn) => (listeners[type] ??= []).push(fn),
    },
  });
  vm.runInContext(source, context);
});

test('loads the shared loader once, then hands it each box', async () => {
  const a = box();
  showAd(a, 'a');
  showAd(a, 'b');
  assert.equal(added.length, 1);
  assert.equal(added[0].src, 'https://ihtfy.com/ads/v1.js');
  added[0].fire('load');
  await tick();
  assert.deepEqual(shown, [[a, 'a'], [a, 'b']]);
});

test('skips a box that left the page before the loader arrived', async () => {
  const gone = box();
  const back = box();
  showAd(gone, 'a');
  gone.isConnected = false;
  showAd(back, 'a');
  added[0].fire('load');
  await tick();
  assert.deepEqual(shown, [[back, 'a']]);
});

test('loads nothing offline', () => {
  online = false;
  showAd(box(), 'a');
  assert.equal(added.length, 0);
});

test('stays quiet when the loader fails, and tries again on the next game over', async () => {
  showAd(box(), 'a');
  added[0].fire('error');
  await tick();
  assert.deepEqual(shown, []);
  showAd(box(), 'b');
  assert.equal(added.length, 2);
});

test('a box swapped out on close is skipped by a request still waiting on the loader', async () => {
  const old = { isConnected: true, cloneNode: () => ({ isConnected: false }), replaceWith(fresh) { old.isConnected = false; fresh.isConnected = true; } };
  showAd(old, 'a');
  const fresh = context.renewAdBox(old);
  added[0].fire('load');
  await tick();
  assert.equal(old.isConnected, false);
  assert.equal(fresh.isConnected, true);
  assert.deepEqual(shown, []);
});

test('loadForBuyer loads nothing for a visitor without an ad-free token', () => {
  context.loadForBuyer();
  assert.equal(added.length, 0);
});

test('loadForBuyer loads the loader at startup when localStorage holds a token', () => {
  stored['ihtfy-ad-free'] = 'token';
  context.loadForBuyer();
  assert.equal(added.length, 1);
  assert.equal(added[0].src, 'https://ihtfy.com/ads/v1.js');
  showAd(box(), 'a');
  assert.equal(added.length, 1);
});

test('loadForBuyer loads the loader at startup when only the cookie holds a token', () => {
  cookie = 'a=b; ihtfy-ad-free=token';
  context.loadForBuyer();
  assert.equal(added.length, 1);
});

test('loadForBuyer does nothing when storage and cookies cannot be read', () => {
  context.localStorage = { getItem: () => { throw new Error('blocked'); } };
  context.loadForBuyer();
  assert.equal(added.length, 0);
});

test('loadForBuyer still finds the cookie when storage cannot be read', () => {
  context.localStorage = { getItem: () => { throw new Error('blocked'); } };
  cookie = 'ihtfy-ad-free=token';
  context.loadForBuyer();
  assert.equal(added.length, 1);
});

// A box beside the board, as wide and tall as the stylesheet makes it in the current window.
function railBox() {
  const rail = {
    isConnected: true,
    dataset: {},
    style: {},
    removeAttribute(name) { if (name === 'style') rail.style = {}; },
    // The aside around the box, and the ad the loader puts in it.
    parentElement: { hidden: false },
    ins: null,
    querySelector: (selector) => (selector === 'ins' ? rail.ins : null),
    get offsetWidth() { return railSize[0]; },
    get offsetHeight() { return railSize[1]; },
    cloneNode: () => Object.assign(railBox(), { dataset: { ...rail.dataset }, style: { ...rail.style }, parentElement: rail.parentElement }),
    replaceWith(next) { rail.isConnected = false; rail.next = next; },
  };
  return rail;
}
const fire = (type) => listeners[type]?.forEach((fn) => fn());
const shownKeys = () => shown.map(([b, key]) => [b.dataset.adSize, key]);

// Starts the ad beside the board and lets the first tap load it.
async function startAndTap(rail = railBox()) {
  context.startPlayAd(rail);
  fire('pointerdown');
  await tick();
  added[0].fire('load');
  await tick();
  return rail;
}

test('the ad beside the board waits for the first tap or key press', async () => {
  const rail = railBox();
  context.startPlayAd(rail);
  await tick();
  assert.equal(added.length, 0);
  fire('keydown');
  await tick();
  assert.equal(added.length, 1);
  added[0].fire('load');
  await tick();
  assert.deepEqual(shownKeys(), [['160x600', 'play/1']]);
  assert.equal(shown[0][0], rail.next);
  assert.equal(rail.next.dataset.adSlot, '7239875855');
});

test('a window too small for the ad beside the board loads nothing', async () => {
  railSize = [0, 0];
  context.startPlayAd(railBox());
  fire('pointerdown');
  await tick();
  assert.equal(added.length, 0);
});

test('a new run replaces the ad beside the board only after a minute', async () => {
  await startAndTap();
  now += 59_000;
  context.newPlayAd();
  await tick();
  assert.deepEqual(shownKeys(), [['160x600', 'play/1']]);
  now += 1_000;
  context.newPlayAd();
  await tick();
  assert.deepEqual(shownKeys(), [['160x600', 'play/1'], ['160x600', 'play/2']]);
  assert.notEqual(shown[1][0], shown[0][0]);
});

test('crossing into another ad size gets a new ad; resizing within one does not', async () => {
  await startAndTap();
  fire('resize');
  railSize = [300, 600];
  fire('resize');
  await tick();
  assert.deepEqual(shownKeys(), [['160x600', 'play/1'], ['300x600', 'play/2']]);
  railSize = [0, 0];
  fire('resize');
  await tick();
  assert.equal(shown.length, 2);
  assert.equal(shown[1][0].isConnected, false);
});

// The aside beside the board, holding a box.
function rail() {
  const aside = { box: railBox(), querySelector: () => aside.box };
  return aside;
}

async function setUpForToken(valid) {
  stored['ihtfy-ad-free'] = 'token';
  context.window.ihtfyAds.adFree = async () => valid;
  context.setUpPlayAd(rail());
  added[0].fire('load');
  await tick();
  fire('pointerdown');
  await tick();
}

test('a buyer gets no box beside the board', async () => {
  await setUpForToken(true);
  assert.equal(classes.has('ad-free'), true);
  assert.deepEqual(shown, []);
});

test('the box beside the board comes back when the token is not valid', async () => {
  await setUpForToken(false);
  assert.equal(classes.has('ad-free'), false);
  assert.deepEqual(shownKeys(), [['160x600', 'play/1']]);
});

test('the head script\'s class follows the token as main.js finds it', () => {
  context.setUpPlayAd(rail());
  assert.equal(classes.has('ad-free'), false);
  stored['ihtfy-ad-free'] = 'token';
  context.setUpPlayAd(rail());
  assert.equal(classes.has('ad-free'), true);
});

test('the minute for the ad beside the board starts when it is placed, not when the loader is asked', async () => {
  context.startPlayAd(railBox());
  fire('pointerdown');
  await tick();
  // A slow connection: the loader arrives a minute and a half after the request.
  now += 90_000;
  added[0].fire('load');
  await tick();
  assert.deepEqual(shownKeys(), [['160x600', 'play/1']]);
  now += 30_000;
  context.newPlayAd();
  await tick();
  assert.equal(shown.length, 1);
  now += 30_000;
  context.newPlayAd();
  await tick();
  assert.deepEqual(shownKeys(), [['160x600', 'play/1'], ['160x600', 'play/2']]);
});

test('a new run keeps waiting while the ad beside the board is still being placed', async () => {
  context.startPlayAd(railBox());
  fire('pointerdown');
  await tick();
  now += 120_000;
  context.newPlayAd();
  await tick();
  added[0].fire('load');
  await tick();
  assert.deepEqual(shownKeys(), [['160x600', 'play/1']]);
});

test('a failed request lets the next run try the ad beside the board again', async () => {
  context.startPlayAd(railBox());
  fire('pointerdown');
  await tick();
  added[0].fire('error');
  await tick();
  assert.deepEqual(shown, []);
  context.newPlayAd();
  await tick();
  assert.equal(added.length, 2);
  added[1].fire('load');
  await tick();
  assert.deepEqual(shownKeys(), [['160x600', 'play/2']]);
});

// The results screen: a section holding the box the stylesheet sizes for the window.
// `fits` says whether the window can hold the result, the ad and the buttons without scrolling.
function screen(size = [300, 250]) {
  railSize = size;
  const aside = {
    box: railBox(),
    fits: true,
    // Whether the result and the ad fit once the crown above the title is left out.
    fitsCrownless: false,
    classList: Object.assign(new Set(), { remove(name) { this.delete(name); } }),
    querySelector: () => aside.box,
    clientHeight: 400,
    clientWidth: 360,
    get scrollHeight() {
      const crownless = aside.fitsCrownless && aside.classList.has('crownless');
      return aside.fits || crownless || aside.box.parentElement.hidden ? 400 : 600;
    },
    scrollWidth: 360,
  };
  return aside;
}
const adFreeGone = () => classes.delete('ad-free');

test('only the results screen gets an ad box', async () => {
  adFreeGone();
  for (const name of ['play', 'stats', 'howTo', 'home']) {
    context.showScreenAd(name, screen(), 'k');
  }
  assert.equal(added.length, 0);
  const results = screen();
  context.showScreenAd('results', results, 'k');
  added[0].fire('load');
  await tick();
  assert.equal(shown.length, 1);
  assert.equal(shown[0][0], results.box.next);
});

test('the play screen never gets a box, even where one would fit', async () => {
  adFreeGone();
  const play = screen([300, 250]);
  context.showScreenAd('play', play, 'k');
  assert.equal(added.length, 0);
  assert.equal(play.box.next, undefined);
});

test('a visitor who may have bought ad-free gets no results box and no request', async () => {
  const results = screen();
  context.showScreenAd('results', results, 'k');
  assert.equal(added.length, 0);
  assert.equal(results.box.next, undefined);
  assert.deepEqual(shown, []);
});

test('the results box is passed the shared unit and the size the stylesheet gave it', async () => {
  adFreeGone();
  const results = screen([320, 100]);
  context.showScreenAd('results', results, 'k');
  const fresh = results.box.next;
  assert.equal(fresh.dataset.adSlot, '6470163205');
  assert.equal(fresh.dataset.adSize, '320x100');
  assert.deepEqual({ ...fresh.style }, { width: '320px', height: '100px', minHeight: '100px' });
});

test('a window too small for a results box requests nothing', () => {
  adFreeGone();
  context.showScreenAd('results', screen([0, 0]), 'k');
  assert.equal(added.length, 0);
});

test('each results visit gets a new box, and leaving empties the last one', () => {
  adFreeGone();
  const results = screen();
  context.showScreenAd('results', results, 'a');
  const first = results.box.next;
  results.box = first;
  context.clearScreenAd(results);
  assert.equal(first.isConnected, false);
  assert.equal(first.next.dataset.adSize, '300x250');
  assert.equal(first.next.isConnected, true);
});

test('a results screen that opened while a stored token was unchecked gets its ad once the token proves invalid', async () => {
  stored['ihtfy-ad-free'] = 'token';
  context.window.ihtfyAds.adFree = async () => false;
  context.setUpPlayAd(rail());
  const results = screen();
  context.showScreenAd('results', results, 'k');
  assert.equal(results.box.next, undefined);
  added[0].fire('load');
  await tick();
  assert.equal(classes.has('ad-free'), false);
  assert.equal(shown.some(([b, key]) => key === 'k' && b === results.box.next), true);
});

test('a results screen that opened while a stored token was unchecked stays empty for a valid buyer', async () => {
  stored['ihtfy-ad-free'] = 'token';
  context.window.ihtfyAds.adFree = async () => true;
  context.setUpPlayAd(rail());
  const results = screen();
  context.showScreenAd('results', results, 'k');
  added[0].fire('load');
  await tick();
  assert.deepEqual(shown, []);
  assert.equal(results.box.next, undefined);
});

test('a results screen that was left is not given its ad when the token check ends late', async () => {
  stored['ihtfy-ad-free'] = 'token';
  context.window.ihtfyAds.adFree = async () => false;
  context.setUpPlayAd(rail());
  const results = screen();
  context.showScreenAd('results', results, 'k');
  context.clearScreenAd(results);
  added[0].fire('load');
  await tick();
  assert.equal(shown.some(([, key]) => key === 'k'), false);
});

test('a results box the window cannot hold is left out and asked for once the window turns to hold it', async () => {
  adFreeGone();
  const results = screen();
  results.fits = false;
  context.showScreenAd('results', results, 'k');
  const fresh = results.box.next;
  assert.equal(fresh.parentElement.hidden, true);
  assert.equal(added.length, 0);
  results.fits = true;
  fire('resize');
  assert.equal(fresh.parentElement.hidden, false);
  added[0].fire('load');
  await tick();
  assert.deepEqual(shownKeys(), [['300x250', 'k']]);
  assert.equal(shown[0][0], fresh);
});

test('the crown gives way to a results ad that fits only without it, and comes back once the window holds both', async () => {
  adFreeGone();
  const results = screen();
  results.fits = false;
  results.fitsCrownless = true;
  context.showScreenAd('results', results, 'k');
  const fresh = results.box.next;
  assert.equal(fresh.parentElement.hidden, false);
  assert.equal(results.classList.has('crownless'), true);
  added[0].fire('load');
  await tick();
  assert.deepEqual(shownKeys(), [['300x250', 'k']]);
  results.fits = true;
  fire('resize');
  assert.equal(results.classList.has('crownless'), false);
  assert.equal(fresh.parentElement.hidden, false);
});

test('where the ad does not fit even without the crown, the crown stays and the ad is left out', () => {
  adFreeGone();
  const results = screen();
  results.fits = false;
  context.showScreenAd('results', results, 'k');
  assert.equal(results.box.next.parentElement.hidden, true);
  assert.equal(results.classList.has('crownless'), false);
});

test('a placed results ad is left out while the window cannot hold it, and comes back without a new request', async () => {
  adFreeGone();
  const results = screen();
  context.showScreenAd('results', results, 'k');
  added[0].fire('load');
  await tick();
  const fresh = results.box.next;
  fresh.ins = {};
  results.fits = false;
  fire('resize');
  assert.equal(fresh.parentElement.hidden, true);
  assert.equal(fresh.isConnected, true);
  assert.deepEqual({ ...fresh.style }, { width: '300px', height: '250px', minHeight: '250px' });
  results.fits = true;
  fire('resize');
  await tick();
  assert.equal(fresh.parentElement.hidden, false);
  assert.equal(shown.length, 1);
});

test('a results box left out while the loader is arriving gets no ad, and a new box is asked for when it shows', async () => {
  adFreeGone();
  const results = screen();
  context.showScreenAd('results', results, 'k');
  const first = results.box.next;
  results.fits = false;
  fire('resize');
  assert.equal(first.isConnected, false);
  added[0].fire('load');
  await tick();
  assert.deepEqual(shown, []);
  results.fits = true;
  fire('resize');
  await tick();
  assert.deepEqual(shownKeys(), [['300x250', 'k/1']]);
  assert.equal(shown[0][0], first.next);
  assert.deepEqual({ ...first.next.style }, { width: '300px', height: '250px', minHeight: '250px' });
  assert.equal(added.length, 1);
});

test('a results box left out after the loader took it, before its ad arrived, is swapped for one asked for when it shows', async () => {
  adFreeGone();
  const results = screen();
  context.showScreenAd('results', results, 'k');
  added[0].fire('load');
  await tick();
  const first = results.box.next;
  assert.deepEqual(shownKeys(), [['300x250', 'k']]);
  results.fits = false;
  fire('resize');
  // The loader still holds the first box, but it is off the page, so its ad goes nowhere.
  assert.equal(first.isConnected, false);
  results.fits = false;
  fire('resize');
  assert.equal(first.next.isConnected, true);
  results.fits = true;
  fire('resize');
  await tick();
  assert.deepEqual(shownKeys(), [['300x250', 'k'], ['300x250', 'k/1']]);
  assert.equal(shown[1][0], first.next);
});

test('a results screen that was left stops following the window', async () => {
  adFreeGone();
  const results = screen();
  results.fits = false;
  context.showScreenAd('results', results, 'k');
  const fresh = results.box.next;
  results.box = fresh;
  context.clearScreenAd(results);
  results.fits = true;
  fire('resize');
  await tick();
  assert.equal(added.length, 0);
  assert.deepEqual(shown, []);
});

test('an empty loader script resolves showAd to false and retries on a later play ad', async () => {
  delete context.window.ihtfyAds;
  const result = showAd(box(), 'empty');
  assert.equal(added.length, 1);
  added[0].fire('load');
  assert.equal(await result, false);
  assert.equal(added[0].removed, true);
  assert.deepEqual(shown, []);

  // A play-rail request that sees an empty loader must clear adLoader and leave playPlacedAt unset.
  context.startPlayAd(railBox());
  fire('pointerdown');
  await tick();
  assert.equal(added.length, 2);
  added[1].fire('load');
  await tick();
  assert.deepEqual(shown, []);

  context.newPlayAd();
  await tick();
  assert.equal(added.length, 3);
  context.window.ihtfyAds = { show: (b, key) => shown.push([b, key]) };
  added[2].fire('load');
  await tick();
  assert.deepEqual(shownKeys(), [['160x600', 'play/2']]);
});

test('hiding the rail for results clears its box and respects the minute rule on return', async () => {
  await startAndTap();
  assert.deepEqual(shownKeys(), [['160x600', 'play/1']]);

  // Results hides the rail: the old ad box leaves the DOM.
  railSize = [0, 0];
  context.fitPlayAd();
  assert.equal(shown[0][0].isConnected, false);

  // Returning within a minute brings the rail size back without requesting another ad yet.
  railSize = [160, 600];
  now += 30_000;
  context.fitPlayAd(true);
  await tick();
  assert.equal(shown.length, 1);

  // Once the minute is up, a new run gets a new ad beside the board.
  now += 30_000;
  context.newPlayAd();
  await tick();
  assert.deepEqual(shownKeys(), [['160x600', 'play/1'], ['160x600', 'play/2']]);
});

test('a pending play-rail request interrupted by results does not block the rail on return', async () => {
  context.startPlayAd(railBox());
  fire('pointerdown');
  await tick();
  railSize = [0, 0];
  context.fitPlayAd();
  added[0].fire('load');
  await tick();
  assert.deepEqual(shown, []);

  railSize = [160, 600];
  context.fitPlayAd(true);
  await tick();
  assert.deepEqual(shownKeys(), [['160x600', 'play/2']]);
});
