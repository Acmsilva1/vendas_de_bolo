import assert from 'node:assert/strict';
import test from 'node:test';

test('efeitos sonoros são seguros sem áudio e respeitam a preferência de mudo', async () => {
  const sound = await import('../web/lib/soundEffects');
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const storage = new Map<string, string>();
  let contexts = 0;
  let oscillators = 0;
  let failResume = false;

  class Param {
    values: number[] = [];
    setValueAtTime(value: number) { this.values.push(value); return this; }
    exponentialRampToValueAtTime(value: number) { this.values.push(value); return this; }
  }
  class FakeAudioContext {
    currentTime = 0;
    state = 'running';
    destination = {};
    constructor() { contexts++; }
    resume() { return failResume ? Promise.reject(new Error('blocked')) : Promise.resolve(); }
    createOscillator() {
      oscillators++;
      return {
        type: 'sine', frequency: new Param(), onended: null,
        connect() {}, disconnect() {}, start() {}, stop() {}
      };
    }
    createGain() {
      return { gain: new Param(), connect() {}, disconnect() {} };
    }
  }

  try {
    assert.equal(sound.isSoundMuted(), false);
    assert.doesNotThrow(() => { sound.playBellClick(); sound.playOrderSuccess(); sound.prepareSound(); });

    const localStorage = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); }
    };
    const listeners = new Map<string, (event: any) => void>();
    const fakeWindow: any = {
      localStorage,
      addEventListener(name: string, listener: (event: any) => void) { listeners.set(name, listener); },
      removeEventListener(name: string) { listeners.delete(name); }
    };
    Object.defineProperty(globalThis, 'window', { value: fakeWindow, configurable: true, writable: true });

    assert.doesNotThrow(() => { sound.playBellClick(); sound.playOrderSuccess(); });

    fakeWindow.webkitAudioContext = FakeAudioContext;
    assert.equal(sound.isSoundMuted(), false);
    assert.equal(contexts, 0);

    sound.setSoundMuted(true);
    assert.equal(storage.get(sound.SOUND_MUTED_KEY), 'true');
    sound.playBellClick();
    sound.playOrderSuccess();
    assert.equal(contexts, 0);
    assert.equal(oscillators, 0);

    // Reload the module to verify that the saved preference is restored.
    const reloaded = await import(["../web/lib/soundEffects.ts?reload=1"].join(""));
    assert.equal(reloaded.isSoundMuted(), true);

    assert.equal(sound.toggleSoundMuted(), false);
    assert.equal(storage.get(sound.SOUND_MUTED_KEY), 'false');
    sound.playBellClick();
    assert.equal(contexts, 1);
    assert.equal(oscillators, 2);
    sound.playOrderSuccess();
    assert.equal(contexts, 1);
    assert.equal(oscillators, 5);

    sound.toggleSoundMuted();
    sound.playBellClick();
    sound.playOrderSuccess();
    sound.playUiClick();
    assert.equal(oscillators, 5);

    storage.set(sound.SOUND_MUTED_KEY, 'false');
    assert.equal(sound.isSoundMuted(), false);

    fakeWindow.localStorage = {
      getItem() { throw new Error('storage blocked'); },
      setItem() { throw new Error('storage blocked'); }
    };
    assert.doesNotThrow(() => sound.setSoundMuted(true));
    assert.equal(sound.isSoundMuted(), true);
    sound.playBellClick();
    assert.equal(oscillators, 5);
    assert.doesNotThrow(() => sound.setSoundMuted(false));
    assert.equal(sound.isSoundMuted(), false);

    const blocked = await import(["../web/lib/soundEffects.ts?reload=2"].join(""));
    fakeWindow.webkitAudioContext = class {
      constructor() { throw new Error('audio blocked'); }
    };
    assert.doesNotThrow(() => { blocked.playBellClick(); blocked.playOrderSuccess(); });

    failResume = true;
    const suspended = await import(["../web/lib/soundEffects.ts?reload=3"].join(""));
    fakeWindow.webkitAudioContext = class extends FakeAudioContext {
      state = 'suspended';
    };
    assert.doesNotThrow(() => suspended.playBellClick());
    await Promise.resolve();
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else delete (globalThis as any).window;
  }
});

test('clique global toca somente em controles habilitados e não duplica sons específicos', async () => {
  const sound = await import(["../web/lib/soundEffects.ts?reload=global"].join(""));
  const names = ['window', 'document', 'Element'] as const;
  const originals = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const notes: { type: string; frequency: number; duration: number; peak: number }[] = [];
  const timers = new Map<number, () => void>();
  let nextTimer = 1;
  let listener: ((event: any) => void) | undefined;
  let storage = 'false';

  class FakeElement {
    constructor(public kind = 'button', public disabled = false, public custom = false) {}
    matches(selector: string) {
      if (selector === ':disabled, [aria-disabled="true"]') return this.disabled;
      return ['button', 'role-button', 'switch', 'link'].includes(this.kind);
    }
    closest(selector: string) {
      if (selector === '[data-sound="custom"]') return this.custom ? this : null;
      return null;
    }
  }

  class FakeAudio {
    currentTime = 0;
    state = 'running';
    destination = {};
    resume() { return Promise.resolve(); }
    createOscillator() {
      const note = { type: 'sine', frequency: 0, duration: 0, peak: 0, start: 0 };
      const oscillator = {
        type: 'sine',
        frequency: { setValueAtTime(value: number) { note.frequency = value; } },
        gainNote: note,
        connect(gain: any) { gain.note = note; },
        disconnect() {},
        start(time: number) { note.start = time; note.type = oscillator.type; },
        stop(time: number) { if (!notes.includes(note)) { note.duration = time - note.start; notes.push(note); } }
      };
      return oscillator;
    }
    createGain() {
      const gain: any = {
        connect() {},
        disconnect() {},
        gain: {
          setValueAtTime() {},
          exponentialRampToValueAtTime(value: number) {
            if (gain.note) gain.note.peak = Math.max(gain.note.peak, value);
          }
        }
      };
      const scheduled: number[] = [];
      gain.gain.exponentialRampToValueAtTime = (value: number) => { scheduled.push(value); };
      gain.connect = () => {
        if (gain.note) gain.note.peak = Math.max(...scheduled);
      };
      return gain;
    }
  }

  const flush = () => {
    const callbacks = [...timers.values()];
    timers.clear();
    for (const callback of callbacks) callback();
  };
  const click = (element: FakeElement, action?: () => void, trusted = true) => {
    listener?.({ isTrusted: trusted, button: 0, composedPath: () => [element] });
    action?.();
    flush();
  };
  let uninstall = () => {};

  try {
    Object.defineProperty(globalThis, 'Element', { configurable: true, writable: true, value: FakeElement });
    Object.defineProperty(globalThis, 'window', { configurable: true, writable: true, value: {
      AudioContext: FakeAudio,
      localStorage: { getItem: () => storage, setItem: (_key: string, value: string) => { storage = value; } },
      setTimeout(callback: () => void) { const id = nextTimer++; timers.set(id, callback); return id; },
      clearTimeout(id: number) { timers.delete(id); }
    } });
    Object.defineProperty(globalThis, 'document', { configurable: true, writable: true, value: {
      hidden: false,
      addEventListener(name: string, callback: (event: any) => void, capture: boolean) {
        assert.equal(name, 'click');
        assert.equal(capture, true);
        listener = callback;
      },
      removeEventListener() { listener = undefined; }
    } });

    uninstall = sound.installGlobalClickSound();
    assert.equal(notes.length, 0);

    click(new FakeElement());
    assert.equal(notes.length, 1);
    assert.equal(notes[0].type, 'triangle');
    assert.ok(Math.abs(notes[0].duration - 0.045) < 0.0001);
    assert.equal(notes[0].peak, 0.11);

    for (const kind of ['role-button', 'switch', 'link']) click(new FakeElement(kind));
    assert.equal(notes.length, 4);

    click(new FakeElement('button', true));
    click(new FakeElement('div'));
    click(new FakeElement(), undefined, false);
    click(new FakeElement('button', false, true), () => sound.toggleSoundMuted());
    assert.equal(notes.length, 4);
    click(new FakeElement());
    sound.playUiClick();
    assert.equal(notes.length, 4);
    sound.setSoundMuted(false);

    click(new FakeElement(), () => sound.playBellClick());
    assert.equal(notes.length, 6);
    assert.deepEqual(notes.slice(4).map(note => [note.frequency, note.peak]), [[1046.5, 0.18], [2093, 0.045]]);

    click(new FakeElement(), () => sound.playOrderSuccess());
    assert.equal(notes.length, 9);
    assert.ok(notes.slice(6).every(note => note.peak === 0.19));

    click(new FakeElement(), () => sound.prepareSound());
    sound.playBellClick();
    assert.equal(notes.length, 11);

    click(new FakeElement());
    assert.equal(notes.length, 12);

    uninstall();
    assert.equal(listener, undefined);
  } finally {
    uninstall();
    for (const name of names) {
      const original = originals.get(name);
      if (original) Object.defineProperty(globalThis, name, original);
      else delete (globalThis as any)[name];
    }
  }
});

test('botão de som aparece no cabeçalho do Cardápio e do Admin', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { Navbar } = await import('../web/components/Navbar');
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  try {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: { localStorage: { getItem: () => null }, matchMedia: () => ({ matches: false }) }
    });
    for (const currentView of ['catalog', 'admin'] as const) {
      const html = renderToStaticMarkup(createElement(Navbar, {
        currentView, onViewChange() {}, cartCount: 0, onOpenCart() {}, onToggleStore() {}
      }));
      assert.equal((html.match(/id="btn-nav-sound"/g) || []).length, 1, currentView);
      assert.match(html, /aria-label="Desativar sons"/);
    }
  } finally {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else delete (globalThis as any).window;
  }
});
