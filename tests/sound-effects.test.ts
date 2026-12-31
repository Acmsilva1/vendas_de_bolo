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
    assert.equal(oscillators, 1);
    sound.playOrderSuccess();
    assert.equal(contexts, 1);
    assert.equal(oscillators, 4);

    sound.toggleSoundMuted();
    sound.playBellClick();
    sound.playOrderSuccess();
    assert.equal(oscillators, 4);

    storage.set(sound.SOUND_MUTED_KEY, 'false');
    assert.equal(sound.isSoundMuted(), false);

    fakeWindow.localStorage = {
      getItem() { throw new Error('storage blocked'); },
      setItem() { throw new Error('storage blocked'); }
    };
    assert.doesNotThrow(() => sound.setSoundMuted(true));
    assert.equal(sound.isSoundMuted(), true);
    sound.playBellClick();
    assert.equal(oscillators, 4);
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
