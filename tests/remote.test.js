// Remote key handling, run against a small stand-in for the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRemote, DEFAULTS, idOf } from '../js/remote.js';

function setup({ saved, canRun = true } = {}) {
  const ids = {}, docHandlers = {}, media = {}, ran = [], saves = [];
  const element = () => ({
    hidden: false, textContent: '', dataset: {}, handlers: {}, children: [],
    append() {}, blur() {},
    replaceChildren(...kids) { this.children = kids; },
    addEventListener(type, fn) { this.handlers[type] = fn; },
  });
  const active = { blurred: false, blur() { this.blurred = true; } };
  globalThis.document = {
    activeElement: active,
    getElementById: id => ids[id] ??= element(),
    createElement: element,
    addEventListener: (type, fn) => { docHandlers[type] = fn; },
  };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { mediaSession: { setActionHandler: (name, fn) => { media[name] = fn; } } },
  });
  document.getElementById('remote').hidden = true;
  const actions = Object.fromEntries(Object.keys(DEFAULTS).map(id => [id, { label: id, run: () => ran.push(id) }]));
  const remote = createRemote({ actions, canRun: () => canRun, saved, onSave: m => saves.push(structuredClone(m)) });
  return {
    remote, ran, saves, media, active,
    text: id => ids[id].textContent,
    tap: () => docHandlers.pointerdown({}),
    key(key, { tag = 'BODY', ...more } = {}) {
      const e = { key, code: '', keyCode: 0, repeat: false, target: { tagName: tag }, prevented: false, preventDefault() { this.prevented = true; }, ...more };
      docHandlers.keydown(e);
      return e;
    },
    assign: act => ids.rpList.handlers.click({ target: { closest: () => ({ dataset: { act }, blur() {} }) } }),
  };
}

test('default keys run their action and nothing else', () => {
  const expected = {
    ' ': 'toggle', Enter: 'toggle', MediaPlayPause: 'toggle', MediaPlay: 'toggle', MediaPause: 'toggle',
    ArrowUp: 'faster', ArrowRight: 'faster', ArrowDown: 'slower', ArrowLeft: 'slower',
    PageDown: 'forward', MediaTrackNext: 'forward', PageUp: 'back', MediaTrackPrevious: 'back',
  };
  for (const [key, action] of Object.entries(expected)) {
    const t = setup();
    assert.ok(t.key(key).prevented, key);
    assert.deepEqual(t.ran, [action], key);
  }
});

test('keys are left alone when no script is open', () => {
  const t = setup({ canRun: false });
  assert.equal(t.key('Enter').prevented, false);
  assert.deepEqual(t.ran, []);
});

test('holding a button repeats speed but not play or jump', () => {
  const t = setup();
  for (const key of ['ArrowUp', ' ', 'PageDown']) assert.ok(t.key(key, { repeat: true }).prevented);
  assert.deepEqual(t.ran, ['faster']);
});

test('a slider that was tapped does not swallow the remote; Tab users keep slider keys', () => {
  const t = setup();
  t.tap();
  t.key('ArrowDown', { tag: 'INPUT' });
  t.key('PageDown', { tag: 'SELECT' });
  assert.deepEqual(t.ran, ['slower', 'forward']);
  t.key('Tab');
  assert.equal(t.key('ArrowDown', { tag: 'INPUT' }).prevented, false);
  t.tap();
  t.key('ArrowDown', { tag: 'INPUT' });
  assert.deepEqual(t.ran, ['slower', 'forward', 'slower']);
});

test('keys with no name fall back to the code, then the number', () => {
  assert.equal(idOf({ key: 'Unidentified', code: 'F13', keyCode: 0 }), 'F13');
  assert.equal(idOf({ key: '', code: '', keyCode: 183 }), 'kc183');
  const t = setup();
  t.remote.open();
  t.assign('toggle');
  t.key('Unidentified', { keyCode: 183 });
  t.remote.close();
  t.key('', { keyCode: 183 });
  assert.deepEqual(t.ran, ['toggle']);
});

test('assigning moves the button, saves it, and the saved map works after a restart', () => {
  const t = setup();
  t.remote.open();
  t.assign('restart');
  t.key('Shift');                          // first half of a combination
  t.key('PageDown', { repeat: true });     // still held from before
  assert.equal(t.saves.length, 0);
  t.key('PageDown');
  assert.equal(t.saves.length, 1);
  assert.deepEqual(t.ran, []);

  const again = setup({ saved: t.saves[0] });
  again.key('PageDown');
  again.key('MediaTrackNext');
  assert.deepEqual(again.ran, ['restart', 'forward']);
});

test('Remote setup shows the button without letting it press anything on the page', () => {
  const t = setup();
  t.remote.open();
  assert.ok(t.active.blurred);
  assert.ok(t.key('Enter', { tag: 'BUTTON', code: 'Enter', keyCode: 13 }).prevented);
  assert.equal(t.text('lastKey'), 'Enter');
  assert.match(t.text('lastDetail'), /code “Enter”, number 13/);
  assert.deepEqual(t.ran, []);
  t.key('Tab');
  assert.equal(t.key('Enter', { tag: 'BUTTON' }).prevented, false);
});

test('media controls act like keys: shown in Remote setup and reassignable', () => {
  const t = setup();
  t.media.play();
  t.media.play();     // a browser that thinks nothing is playing sends "play" every time
  t.media.nexttrack();
  assert.deepEqual(t.ran, ['toggle', 'toggle', 'forward']);
  t.remote.open();
  t.assign('restart');
  t.media.nexttrack();
  assert.equal(t.text('lastKey'), 'MediaTrackNext');
  t.remote.close();
  t.media.nexttrack();
  assert.equal(t.ran.at(-1), 'restart');
});
