import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { isSoundMuted, playBellClick, subscribeSoundMuted, toggleSoundMuted } from '../lib/soundEffects';

export const SoundToggle: React.FC = () => {
  const [muted, setMuted] = useState(() => isSoundMuted());

  useEffect(() => {
    setMuted(isSoundMuted());
    return subscribeSoundMuted(() => setMuted(isSoundMuted()));
  }, []);

  const label = muted ? 'Ativar sons' : 'Desativar sons';
  return (
    <button
      type="button"
      id="btn-nav-sound"
      data-sound="custom"
      onClick={() => {
        if (!toggleSoundMuted()) playBellClick();
      }}
      aria-label={label}
      aria-pressed={muted}
      title={label}
      className="inline-flex h-9 w-8 shrink-0 items-center justify-center rounded-xl border border-violet-200/80 bg-white/80 text-pink-700 transition-colors hover:bg-pink-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink-700 sm:w-9"
    >
      {muted ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
    </button>
  );
};
