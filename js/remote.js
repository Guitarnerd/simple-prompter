// Keyboard / Bluetooth remote mapping and the "Remote setup" panel.

const $ = id => document.getElementById(id);

// Covers the keys common Bluetooth prompter remotes send (keyboard, page-turner and media modes)
export const DEFAULTS = {
  toggle: [' ', 'Enter', 'MediaPlayPause', 'MediaPlay', 'MediaPause', 'k', 'p', 'b', '.'],
  faster: ['ArrowUp', 'AudioVolumeUp', 'ArrowRight'],
  slower: ['ArrowDown', 'AudioVolumeDown', 'ArrowLeft'],
  forward: ['PageDown', 'MediaTrackNext', 'MediaFastForward'],
  back: ['PageUp', 'MediaTrackPrevious', 'MediaRewind', 'Backspace'],
  bigger: ['+', '='],
  smaller: ['-', '_'],
  restart: ['r', 'R', 'Home', 'Escape'],
};

const clone = o => JSON.parse(JSON.stringify(o));
const nameOf = e => e.key === ' ' ? 'Space' : e.key && e.key !== 'Unidentified' ? e.key : (e.code || 'keyCode ' + e.keyCode);
export const idOf = e => e.key && e.key !== 'Unidentified' ? e.key : (e.code || 'kc' + e.keyCode);
// Everything the browser said about a key, for reporting a remote that isn't recognized
const detailOf = e => `key “${e.key ?? ''}”, code “${e.code ?? ''}”, number ${e.keyCode ?? 0}`;
// Some remotes send a key combination. The modifier arrives first and isn't the button itself.
const MODIFIERS = ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'NumLock', 'ScrollLock', 'Fn'];

// actions: { id: { label, run } }. canRun() says whether the prompter is on screen and should take keys.
export function createRemote({ actions, canRun, saved, onSave }) {
  const panel = $('remote');
  const list = $('rpList');
  const map = Object.assign(clone(DEFAULTS), saved);
  let listening = null;
  let tabbing = false;   // someone is moving around with the Tab key, so leave form controls alone

  function renderList() {
    list.replaceChildren(...Object.entries(actions).map(([id, action]) => {
      const row = document.createElement('div');
      row.className = 'rp-row' + (listening === id ? ' listening' : '');
      const label = document.createElement('span');
      label.textContent = action.label;
      const keys = document.createElement('span');
      keys.className = 'keys';
      keys.textContent = map[id].map(k => k === ' ' ? 'Space' : k).join(', ') || 'none';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.act = id;
      btn.textContent = listening === id ? 'Press remote…' : 'Assign';
      row.append(label, keys, btn);
      return row;
    }));
  }

  list.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    listening = listening === b.dataset.act ? null : b.dataset.act;
    b.blur();
    renderList();
  });
  const close = () => { panel.hidden = true; listening = null; };
  $('rpClose').onclick = close;
  $('rpReset').onclick = e => {
    for (const id in DEFAULTS) map[id] = [...DEFAULTS[id]];
    onSave(map);
    listening = null;
    e.target.blur();
    renderList();
  };

  function showLast(name, detail) {
    $('lastKey').textContent = name;
    $('lastDetail').textContent = detail;
  }

  function assign(id) {
    for (const k in map) map[k] = map[k].filter(x => x !== id);   // one button, one job
    map[listening] = [id, ...map[listening]];
    listening = null;
    onSave(map);
    renderList();
  }

  // Does what the button is mapped to. False if it isn't mapped to anything.
  function press(id, repeat) {
    const k = Object.keys(map).find(a => map[a].includes(id));
    if (!k) return false;
    if (!repeat || k === 'faster' || k === 'slower') actions[k].run();
    return true;
  }

  document.addEventListener('pointerdown', () => { tabbing = false; }, true);
  document.addEventListener('keydown', e => {
    const id = idOf(e);
    if (id === 'Tab' && !listening) tabbing = true;
    if (!panel.hidden) {
      showLast(nameOf(e), detailOf(e));
      // Keep the remote from pressing whatever was tapped last or scrolling the page
      if (listening || !tabbing) e.preventDefault();
      if (listening && !e.repeat && !MODIFIERS.includes(e.key)) assign(id);
      return;
    }
    if (!canRun()) return;
    // A slider or menu keeps focus after a tap. Only someone using Tab wants its own key handling.
    if (tabbing && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && id !== ' ' && id !== 'Enter') return;
    if (press(id, e.repeat)) e.preventDefault();
  }, true);

  // Media buttons that arrive through the browser's media controls instead of as keys. They act
  // like the matching key, so Remote setup shows them and can reassign them. Browsers may only
  // deliver these while the page is playing sound, which this app doesn't do.
  const media = { play: 'MediaPlay', pause: 'MediaPause', nexttrack: 'MediaTrackNext', previoustrack: 'MediaTrackPrevious' };
  for (const [action, id] of Object.entries(media)) {
    try {
      navigator.mediaSession?.setActionHandler(action, () => {
        if (!panel.hidden) {
          showLast(id, `media control “${action}”`);
          if (listening) assign(id);
        } else if (canRun()) press(id);
      });
    } catch {}   // not every browser knows every action
  }

  return {
    open() {
      document.activeElement?.blur?.();   // or the remote's Enter would press "Remote setup" again
      showLast('none yet', '');
      panel.hidden = false;
      renderList();
    },
    close,
    isOpen: () => !panel.hidden,
  };
}
