import React, { useEffect, useState } from 'react';

export const ORDER_CELEBRATION_MS = 1100;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

function getMotionPreference(): MediaQueryList | null {
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia(REDUCED_MOTION);
    }
  } catch {}
  return null;
}

export const OrderReceiptReveal: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [phase, setPhase] = useState<'celebrating' | 'revealed' | 'direct'>(() => {
    const preference = getMotionPreference();
    return preference && !preference.matches ? 'celebrating' : 'direct';
  });

  useEffect(() => {
    const preference = getMotionPreference();
    if (!preference) return;
    if (preference.matches) {
      setPhase('direct');
      return;
    }
    const change = () => {
      if (preference.matches) {
        window.clearTimeout(timer);
        setPhase('direct');
      }
    };
    const timer = phase === 'celebrating'
      ? window.setTimeout(() => setPhase('revealed'), ORDER_CELEBRATION_MS)
      : undefined;
    if (typeof preference.addEventListener === 'function') {
      preference.addEventListener('change', change);
    } else if (typeof preference.addListener === 'function') {
      preference.addListener(change);
    }
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      if (typeof preference.removeEventListener === 'function') {
        preference.removeEventListener('change', change);
      } else if (typeof preference.removeListener === 'function') {
        preference.removeListener(change);
      }
    };
  }, [phase]);

  if (phase === 'celebrating') {
    return (
      <div className="order-celebration" role="status" aria-live="polite">
        <div className="order-celebration-icon" aria-hidden="true">
          {Array.from({ length: 10 }, (_, index) => {
            const angle = (index / 10) * Math.PI * 2;
            const distance = index % 2 === 0 ? 88 : 72;
            return (
              <span
                key={index}
                className={'order-celebration-particle' + (index % 3 === 0 ? ' order-celebration-sparkle' : '')}
                style={{
                  '--particle-x': Math.cos(angle) * distance + 'px',
                  '--particle-y': Math.sin(angle) * distance + 'px'
                } as React.CSSProperties}
              />
            );
          })}
          <svg viewBox="0 0 80 80" className="order-celebration-check">
            <circle className="order-celebration-circle" cx="40" cy="40" r="35" />
            <path className="order-celebration-tick" d="M24 41l11 11 22-25" />
          </svg>
        </div>
        <p className="order-celebration-text">Pedido confirmado!</p>
      </div>
    );
  }

  return (
    <div className={phase === 'revealed' ? 'order-receipt-reveal' : undefined}>
      {children}
    </div>
  );
};
