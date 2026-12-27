import { useEffect, useState, type CSSProperties } from 'react';

interface OpeningLogoSplashProps {
  onComplete: () => void;
}

const SPARKS = Array.from({ length: 14 }, (_, i) => {
  const angle = (i / 14) * Math.PI * 2;
  const dist = 56 + (i % 3) * 26;
  return {
    id: i,
    tx: Math.round(Math.cos(angle) * dist),
    ty: Math.round(Math.sin(angle) * dist),
    size: i % 2 === 0 ? 5 : 3.5,
    color: i % 3 === 0 ? '#F59E0B' : i % 3 === 1 ? '#10B981' : '#F8FAFC',
    delay: `${(i % 4) * 18}ms`,
  };
});

/**
 * Compact spinning stitched cricket ball emblem used in the brand mark.
 */
export function CricketBallMark({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      aria-hidden="true"
      className="shrink-0 drop-shadow-[0_2px_8px_rgba(220,38,38,0.45)]"
    >
      <defs>
        <radialGradient id="kb-mark-ball" cx="35%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#F87171" />
          <stop offset="45%" stopColor="#DC2626" />
          <stop offset="100%" stopColor="#7F1D1D" />
        </radialGradient>
        <clipPath id="kb-mark-clip">
          <circle cx="24" cy="24" r="20" />
        </clipPath>
      </defs>
      <circle cx="24" cy="24" r="20" fill="url(#kb-mark-ball)" />
      <g clipPath="url(#kb-mark-clip)">
        <g className="kb-seam-spin origin-center">
          <line x1="24" y1="2" x2="24" y2="46" stroke="#F8FAFC" strokeWidth="1.6" strokeDasharray="3.2 2.4" />
          <line x1="20" y1="2" x2="20" y2="46" stroke="#F8FAFC" strokeWidth="1.1" strokeDasharray="2.4 2.8" opacity="0.85" />
          <line x1="28" y1="2" x2="28" y2="46" stroke="#F8FAFC" strokeWidth="1.1" strokeDasharray="2.4 2.8" opacity="0.85" />
        </g>
      </g>
      <circle cx="24" cy="24" r="20" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" />
    </svg>
  );
}

/**
 * Opening broadcast logo sting:
 * 1) Stitched cricket ball streaks across into the sweet spot
 * 2) English willow bat swings down with shockwave & spark burst + flying bails
 * 3) Emblem locks cleanly with "Krikbuzz Live" shimmer wordmark, then parts away
 */
export function OpeningLogoSplash({ onComplete }: OpeningLogoSplashProps) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduced) {
      const fast = setTimeout(onComplete, 180);
      return () => clearTimeout(fast);
    }

    const exitTimer = setTimeout(() => setExiting(true), 2050);
    const doneTimer = setTimeout(onComplete, 2550);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        setExiting(true);
        setTimeout(onComplete, 240);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(exitTimer);
      clearTimeout(doneTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [onComplete]);

  const handleSkip = () => {
    if (exiting) return;
    setExiting(true);
    setTimeout(onComplete, 220);
  };

  return (
    <div
      role="dialog"
      aria-label="Krikbuzz Live opening animation"
      onClick={handleSkip}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#070B14] select-none cursor-pointer transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        exiting ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Floodlight atmospheric beams */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 20% 10%, rgba(16,185,129,0.18), transparent 44%), radial-gradient(circle at 80% 10%, rgba(245,158,11,0.14), transparent 44%), radial-gradient(circle at 50% 55%, rgba(220,38,38,0.12), transparent 48%)',
        }}
      />

      {/* Subtle stadium ring arc behind emblem */}
      <svg
        aria-hidden="true"
        viewBox="0 0 360 360"
        className="pointer-events-none absolute w-[320px] h-[320px] sm:w-[400px] sm:h-[400px] opacity-25"
      >
        <circle
          cx="180"
          cy="180"
          r="152"
          fill="none"
          stroke="url(#kb-ring-grad)"
          strokeWidth="1.2"
          strokeDasharray="6 10"
          className="kb-orbit-slow origin-center"
        />
        <circle cx="180" cy="180" r="118" fill="none" stroke="rgba(248,250,252,0.2)" strokeWidth="1" />
        <defs>
          <linearGradient id="kb-ring-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="50%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#EF4444" />
          </linearGradient>
        </defs>
      </svg>

      {/* Center hero animation stage */}
      <div className="relative flex flex-col items-center">
        <div className="relative w-52 h-52 flex items-center justify-center">
          {/* Shockwave impact rings */}
          <div className="kb-shockwave pointer-events-none absolute w-24 h-24 rounded-full border-2 border-amber-400/90" />
          <div className="kb-shockwave-2 pointer-events-none absolute w-24 h-24 rounded-full border border-emerald-400/80" />

          {/* Impact spark particles */}
          {SPARKS.map((s) => (
            <span
              key={s.id}
              aria-hidden="true"
              className="kb-spark pointer-events-none absolute rounded-full"
              style={
                {
                  width: `${s.size}px`,
                  height: `${s.size}px`,
                  backgroundColor: s.color,
                  animationDelay: s.delay,
                  '--kb-tx': `${s.tx}px`,
                  '--kb-ty': `${s.ty}px`,
                } as CSSProperties
              }
            />
          ))}

          {/* Crest SVG: Stumps + Willow Bat Swing + Incoming Spinning Ball */}
          <svg
            viewBox="0 0 220 220"
            className="relative w-52 h-52 overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id="kb-ball-grad" cx="35%" cy="30%" r="68%">
                <stop offset="0%" stopColor="#FCA5A5" />
                <stop offset="28%" stopColor="#EF4444" />
                <stop offset="68%" stopColor="#B91C1C" />
                <stop offset="100%" stopColor="#450A0A" />
              </radialGradient>
              <linearGradient id="kb-willow" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FDE68A" />
                <stop offset="48%" stopColor="#E4BE7B" />
                <stop offset="100%" stopColor="#A16207" />
              </linearGradient>
              <linearGradient id="kb-trail" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#EF4444" stopOpacity="0" />
                <stop offset="65%" stopColor="#F59E0B" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#F8FAFC" stopOpacity="0.95" />
              </linearGradient>
              <linearGradient id="kb-shield" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#10B981" stopOpacity="0.9" />
                <stop offset="50%" stopColor="#F59E0B" stopOpacity="0.7" />
                <stop offset="100%" stopColor="#EF4444" stopOpacity="0.9" />
              </linearGradient>
              <clipPath id="kb-ball-clip">
                <circle cx="110" cy="110" r="30" />
              </clipPath>
            </defs>

            {/* Outer glowing emblem frame drawn in on lockup */}
            <circle
              cx="110"
              cy="110"
              r="78"
              fill="rgba(11,18,32,0.72)"
              stroke="url(#kb-shield)"
              strokeWidth="2.8"
              className="kb-crest-draw"
            />

            {/* Stumps silhouette behind bat */}
            <g className="kb-stumps-enter">
              <line x1="94" y1="74" x2="94" y2="152" stroke="#E2E8F0" strokeWidth="4.2" strokeLinecap="round" opacity="0.9" />
              <line x1="110" y1="70" x2="110" y2="152" stroke="#F8FAFC" strokeWidth="4.4" strokeLinecap="round" />
              <line x1="126" y1="74" x2="126" y2="152" stroke="#E2E8F0" strokeWidth="4.2" strokeLinecap="round" opacity="0.9" />
              {/* Flying bails */}
              <line x1="93" y1="70" x2="108" y2="70" stroke="#F59E0B" strokeWidth="4" strokeLinecap="round" className="kb-bail-left" />
              <line x1="112" y1="70" x2="127" y2="70" stroke="#F59E0B" strokeWidth="4" strokeLinecap="round" className="kb-bail-right" />
            </g>

            {/* Crossed English willow bat that swings through impact */}
            <g className="kb-bat-swing" style={{ transformOrigin: '110px 44px' }}>
              <rect x="106" y="34" width="8" height="38" rx="3" fill="#0F172A" stroke="#94A3B8" strokeWidth="1" />
              <line x1="106" y1="44" x2="114" y2="44" stroke="#CBD5E1" strokeWidth="1" />
              <line x1="106" y1="52" x2="114" y2="52" stroke="#CBD5E1" strokeWidth="1" />
              <line x1="106" y1="60" x2="114" y2="60" stroke="#CBD5E1" strokeWidth="1" />
              <path
                d="M99 72 Q110 66 121 72 L123 142 Q123 150 110 152 Q97 150 97 142 Z"
                fill="url(#kb-willow)"
                stroke="#78350F"
                strokeWidth="1.5"
              />
              <rect x="101" y="88" width="18" height="12" rx="2" fill="#047857" />
              <rect x="101" y="100" width="18" height="4" rx="1" fill="#F59E0B" />
            </g>

            {/* Speed streak trail coming from left */}
            <path
              d="M-30 128 Q46 116 110 110"
              fill="none"
              stroke="url(#kb-trail)"
              strokeWidth="10"
              strokeLinecap="round"
              className="kb-trail-flash"
            />

            {/* Hero leather cricket ball flying in and locking centered */}
            <g className="kb-ball-hero">
              <circle cx="110" cy="110" r="30" fill="url(#kb-ball-grad)" />
              <g clipPath="url(#kb-ball-clip)">
                <g className="kb-seam-spin-fast" style={{ transformOrigin: '110px 110px' }}>
                  <line x1="110" y1="74" x2="110" y2="146" stroke="#F8FAFC" strokeWidth="2.8" strokeDasharray="5 4" />
                  <line x1="102" y1="74" x2="102" y2="146" stroke="#F8FAFC" strokeWidth="1.8" strokeDasharray="4 4.5" opacity="0.88" />
                  <line x1="118" y1="74" x2="118" y2="146" stroke="#F8FAFC" strokeWidth="1.8" strokeDasharray="4 4.5" opacity="0.88" />
                </g>
              </g>
              {/* Glossy floodlight rim highlight */}
              <ellipse cx="97" cy="96" rx="9" ry="5.5" fill="rgba(255,255,255,0.34)" transform="rotate(-32 97 96)" />
              <circle cx="110" cy="110" r="30" fill="none" stroke="rgba(254,202,202,0.5)" strokeWidth="1.2" />
            </g>
          </svg>
        </div>

        {/* Opening animated wordmark */}
        <div className="mt-2 text-center kb-title-rise">
          <div className="relative inline-block overflow-hidden">
            <span className="font-display text-5xl sm:text-6xl font-bold tracking-tight text-white leading-none block kb-shimmer-text">
              Krikbuzz Live
            </span>
          </div>
          <p className="mt-2 text-xs font-medium tracking-[0.18em] text-slate-400">
            Every ball · Every fan · Live
          </p>
        </div>
      </div>

      {/* Subtle skip hint */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleSkip();
        }}
        className="absolute bottom-7 right-6 px-3.5 py-1.5 rounded-lg text-xs font-medium text-slate-400 hover:text-white bg-white/5 hover:bg-white/10 transition-colors"
      >
        Skip intro
      </button>
    </div>
  );
}
