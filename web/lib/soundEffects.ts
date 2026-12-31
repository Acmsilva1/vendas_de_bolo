export const SOUND_MUTED_KEY = 'delicias_da_ju_sound_muted';

type AudioWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

let audioContext: AudioContext | null = null;
let memoryMuted = false;
let storageUnavailable = false;
let pendingClick: { custom: boolean } | null = null;

function markCustomSound(): void {
  if (pendingClick) pendingClick.custom = true;
}
const activeOscillators = new Set<OscillatorNode>();
const listeners = new Set<() => void>();

export function isSoundMuted(): boolean {
  try {
    if (storageUnavailable || typeof window === 'undefined') return memoryMuted;
    memoryMuted = window.localStorage.getItem(SOUND_MUTED_KEY) === 'true';
  } catch {
    storageUnavailable = true;
  }
  return memoryMuted;
}

export function setSoundMuted(muted: boolean): void {
  memoryMuted = muted;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(SOUND_MUTED_KEY, String(muted));
      storageUnavailable = false;
    }
  } catch {
    storageUnavailable = true;
  }
  if (muted) {
    for (const oscillator of activeOscillators) {
      try { oscillator.stop(); } catch {}
    }
    activeOscillators.clear();
  }
  for (const listener of listeners) listener();
}

export function toggleSoundMuted(): boolean {
  const next = !isSoundMuted();
  setSoundMuted(next);
  return next;
}

export function subscribeSoundMuted(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === SOUND_MUTED_KEY || event.key === null) {
      if (isSoundMuted()) {
        for (const oscillator of activeOscillators) {
          try { oscillator.stop(); } catch {}
        }
        activeOscillators.clear();
      }
      listener();
    }
  };
  try {
    if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
  } catch {}
  return () => {
    listeners.delete(listener);
    try {
      if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
    } catch {}
  };
}

function getAudioContext(): AudioContext | null {
  try {
    if (isSoundMuted() || typeof window === 'undefined') return null;
    if (typeof document !== 'undefined' && document.hidden) return null;
    if (!audioContext || audioContext.state === 'closed') {
      const Audio = window.AudioContext || (window as AudioWindow).webkitAudioContext;
      if (!Audio) return null;
      audioContext = new Audio();
    }
    if (audioContext.state === 'suspended') {
      void audioContext.resume().catch(() => {});
    }
    return audioContext;
  } catch {
    return null;
  }
}

export function prepareSound(): void {
  markCustomSound();
  getAudioContext();
}

interface Note {
  frequency: number;
  offset: number;
  duration: number;
  gain: number;
  type?: OscillatorType;
  attack?: number;
}

function playNotes(notes: Note[]): void {
  try {
    const context = getAudioContext();
    if (!context) return;

    const schedule = () => {
      try {
        if (isSoundMuted()) return;
        if (typeof document !== 'undefined' && document.hidden) return;
        const now = context.currentTime + 0.005;
        for (const note of notes) {
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          const start = now + note.offset;
          const end = start + note.duration;
          oscillator.type = note.type ?? 'sine';
          oscillator.frequency.setValueAtTime(note.frequency, start);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(note.gain, start + (note.attack ?? 0.012));
          gain.gain.exponentialRampToValueAtTime(0.0001, end);
          oscillator.connect(gain);
          gain.connect(context.destination);
          activeOscillators.add(oscillator);
          oscillator.onended = () => {
            activeOscillators.delete(oscillator);
            try {
              oscillator.disconnect();
              gain.disconnect();
            } catch {}
          };
          oscillator.start(start);
          oscillator.stop(end + 0.005);
        }
      } catch {}
    };

    if (context.state === 'suspended') {
      const requestedAt = Date.now();
      void context.resume().then(() => {
        if (Date.now() - requestedAt < 1000) schedule();
      }).catch(() => {});
    } else {
      schedule();
    }
  } catch {}
}

export function playUiClick(): void {
  playNotes([{ frequency: 720, offset: 0, duration: 0.04, gain: 0.11, type: 'triangle', attack: 0.003 }]);
}

export function playBellClick(): void {
  markCustomSound();
  playNotes([
    { frequency: 1046.5, offset: 0, duration: 0.13, gain: 0.18 },
    { frequency: 2093, offset: 0, duration: 0.09, gain: 0.045, attack: 0.006 }
  ]);
}

export function playOrderSuccess(): void {
  markCustomSound();
  playNotes([
    { frequency: 523.25, offset: 0, duration: 0.14, gain: 0.19 },
    { frequency: 659.25, offset: 0.1, duration: 0.14, gain: 0.19 },
    { frequency: 783.99, offset: 0.2, duration: 0.18, gain: 0.19 }
  ]);
}

const INTERACTIVE_CONTROLS = 'button, [role="button"], [role="switch"], a[href]';

export function installGlobalClickSound(): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return () => {};
  const timers = new Set<number>();

  const onClick = (event: MouseEvent) => {
    try {
      if (!event.isTrusted || event.button !== 0) return;
      const path = event.composedPath();
      let control: Element | null = null;
      for (const node of path) {
        if (node instanceof Element && node.matches(INTERACTIVE_CONTROLS)) {
          control = node;
          break;
        }
      }
      if (!control) {
        pendingClick = null;
        return;
      }
      if (control.matches(':disabled, [aria-disabled="true"]') || control.closest('[aria-disabled="true"], [inert]')) {
        pendingClick = { custom: true };
        return;
      }

      const click = { custom: Boolean(control.closest('[data-sound="custom"]')) || isSoundMuted() };
      pendingClick = click;
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        if (pendingClick === click) pendingClick = null;
        if (!click.custom && !isSoundMuted()) playUiClick();
      }, 0);
      timers.add(timer);
    } catch {}
  };

  document.addEventListener('click', onClick, true);
  return () => {
    document.removeEventListener('click', onClick, true);
    for (const timer of timers) window.clearTimeout(timer);
    timers.clear();
    pendingClick = null;
  };
}
