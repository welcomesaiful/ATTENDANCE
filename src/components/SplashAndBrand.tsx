import React, { useEffect, useState } from 'react';

export const SplashScreen: React.FC = () => {
  const [phase, setPhase] = useState<'visible' | 'fading' | 'gone'>('visible');

  useEffect(() => {
    const t1 = window.setTimeout(() => setPhase('fading'), 1400);
    const t2 = window.setTimeout(() => setPhase('gone'), 1900);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  if (phase === 'gone') return null;

  return (
    <div
      id="splashScreen"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center p-6 text-white transition-opacity duration-500 overflow-hidden ${
        phase === 'fading' ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{ background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 48%, #db2777 100%)' }}
    >
      <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-white/15 blur-3xl pointer-events-none splash-glow" />
      <div className="absolute -bottom-24 -left-24 w-80 h-80 rounded-full bg-sky-300/25 blur-3xl pointer-events-none splash-glow" />
      <div className="relative flex flex-col items-center text-center space-y-5 splash-pop">
        <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-[2rem] bg-white/15 backdrop-blur-xl border border-white/40 shadow-[0_24px_60px_rgba(30,18,75,0.45)] p-2 flex items-center justify-center">
          <svg
            className="w-full h-full drop-shadow-xl"
            viewBox="0 0 120 120"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-label="My Attendance App Icon"
          >
            <defs>
              <linearGradient id="spBg" x1="8" y1="8" x2="112" y2="112" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#5346C8" />
                <stop offset="45%" stopColor="#6036B8" />
                <stop offset="76%" stopColor="#7E2FA8" />
                <stop offset="100%" stopColor="#BE3496" />
              </linearGradient>
              <linearGradient id="spCal" x1="60" y1="30" x2="60" y2="82" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="70%" stopColor="#F3F4FC" />
                <stop offset="100%" stopColor="#DFE3F5" />
              </linearGradient>
              <linearGradient id="spClk" x1="64" y1="54" x2="88" y2="84" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#7E6EBC" />
                <stop offset="58%" stopColor="#52488E" />
                <stop offset="100%" stopColor="#6B569A" />
              </linearGradient>
              <linearGradient id="spPill" x1="60" y1="88" x2="60" y2="101" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FFFDF5" />
                <stop offset="100%" stopColor="#F5E4BC" />
              </linearGradient>
            </defs>
            <rect x="4" y="4" width="112" height="112" rx="28" fill="url(#spBg)" stroke="rgba(255,255,255,0.45)" strokeWidth="2" />
            <path d="M8 72 C28 60 52 68 64 96 L64 114 L30 114 C16 114 8 106 8 92 Z" fill="#3B82F6" fillOpacity="0.28" />
            <path d="M114 42 C88 50 74 72 70 114 L92 114 C106 114 114 106 114 92 Z" fill="#EC4899" fillOpacity="0.32" />
            <rect x="13" y="13" width="94" height="94" rx="21" fill="white" fillOpacity="0.12" stroke="rgba(255,255,255,0.34)" strokeWidth="1.4" />
            <circle cx="25" cy="25" r="3.4" fill="#FDE047" />
            <path d="M25 19.2V20.5M25 29.5V30.8M19.2 25H20.5M29.5 25H30.8M20.9 20.9L21.8 21.8M28.2 28.2L29.1 29.1M29.1 20.9L28.2 21.8M21.8 28.2L20.9 29.1" stroke="#FDE047" strokeWidth="1.3" strokeLinecap="round" />
            <path d="M95.5 21.2C93 21.6 91.3 24 91.8 26.5C92.3 29 94.7 30.6 97.2 30.1C98.2 29.9 99 29.3 99.6 28.5C98 28.9 96.2 28 95.3 26.3C94.5 24.6 94.9 22.6 96.2 21.3C96 21.2 95.8 21.2 95.5 21.2Z" fill="#F1F5F9" />
            <rect x="28" y="28" width="60" height="53" rx="10" fill="white" fillOpacity="0.22" stroke="rgba(255,255,255,0.48)" strokeWidth="1.2" />
            <rect x="32" y="32" width="52" height="45" rx="7" fill="url(#spCal)" />
            <path d="M32 39C32 35.13 35.13 32 39 32H77C80.87 32 84 35.13 84 39V42.5H32V39Z" fill="#DDD6FE" fillOpacity="0.4" />
            <line x1="33" y1="42.5" x2="83" y2="42.5" stroke="#D4AF37" strokeWidth="1.1" />
            <circle cx="44" cy="37.2" r="2.8" fill="#4C368A" />
            <circle cx="72" cy="37.2" r="2.8" fill="#4C368A" />
            <rect x="41.8" y="25.5" width="4.4" height="12.5" rx="2.2" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="0.9" />
            <rect x="69.8" y="25.5" width="4.4" height="12.5" rx="2.2" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="0.9" />
            <g stroke="#C7CCE2" strokeWidth="1" fill="none">
              <rect x="47" y="47" width="6.2" height="5.8" rx="1.2" />
              <rect x="56" y="47" width="6.2" height="5.8" rx="1.2" />
              <rect x="65" y="47" width="6.2" height="5.8" rx="1.2" />
              <rect x="74" y="47" width="6.2" height="5.8" rx="1.2" />
              <rect x="38" y="56" width="6.2" height="5.8" rx="1.2" />
              <rect x="47" y="56" width="6.2" height="5.8" rx="1.2" />
              <rect x="38" y="65" width="6.2" height="5.8" rx="1.2" />
              <rect x="47" y="65" width="6.2" height="5.8" rx="1.2" />
              <rect x="56" y="65" width="6.2" height="5.8" rx="1.2" />
            </g>
            <circle cx="58" cy="58" r="12.5" fill="#6EE7B7" fillOpacity="0.3" stroke="#E0F7FA" strokeWidth="1.6" />
            <circle cx="58" cy="58" r="9.6" fill="white" fillOpacity="0.22" />
            <path d="M51.5 58.2L56.2 63L66.8 51.2" stroke="#10B981" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M51.5 58.2L56.2 63L66.8 51.2" stroke="#6EE7B7" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="76.5" cy="70" r="15.2" fill="#E9D5FF" fillOpacity="0.38" stroke="rgba(255,255,255,0.8)" strokeWidth="1.2" />
            <circle cx="76.5" cy="70" r="12.6" fill="url(#spClk)" stroke="#FDE68A" strokeWidth="1.5" />
            <path d="M76.5 59.8V61.8M76.5 78.2V80.2M66.3 70H68.3M84.7 70H86.7" stroke="#FDE68A" strokeWidth="1.2" strokeLinecap="round" />
            <path d="M76.5 70L71 66.5" stroke="#FDE68A" strokeWidth="2.1" strokeLinecap="round" />
            <path d="M76.5 70L83.4 64.2" stroke="#FDE68A" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M76.5 70L83.2 76.5" stroke="#38BDF8" strokeWidth="1.3" strokeLinecap="round" />
            <circle cx="76.5" cy="70" r="1.9" fill="#38BDF8" stroke="#FDE68A" strokeWidth="0.9" />
            <circle cx="24" cy="86" r="2.2" fill="#FBBF24" />
            <circle cx="30.5" cy="86" r="2.2" fill="#38BDF8" />
            <circle cx="95" cy="86" r="2.2" fill="#E879F9" />
            <rect x="36" y="90" width="48" height="11.5" rx="5.75" fill="url(#spPill)" stroke="#FDE68A" strokeWidth="1.1" />
            <text x="60" y="98" textAnchor="middle" fill="#9A7B38" fontFamily="Inter, system-ui, sans-serif" fontSize="6.3" fontWeight="800" letterSpacing="0.45">
              ATTENDANCE
            </text>
          </svg>
        </div>
        <div className="space-y-1.5">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight drop-shadow">My Attendance</h1>
          <p className="text-xs sm:text-sm font-medium text-white/85">Smart Shift Tracking &amp; Salary Calculator</p>
        </div>
        <div className="w-44 h-1.5 rounded-full bg-white/25 overflow-hidden">
          <div className="w-full h-full rounded-full bg-white splash-progress" />
        </div>
      </div>
      <p
        className="absolute text-[11px] font-semibold tracking-wider uppercase text-white/75"
        style={{ bottom: 'calc(2rem + env(safe-area-inset-bottom, 0px))' }}
      >
        Loading workspace...
      </p>
    </div>
  );
};

export const HeaderLogoBadge: React.FC = () => (
  <div className="logo-badge relative w-9 h-9 rounded-xl flex items-center justify-center shrink-0 overflow-hidden ring-1 ring-white/75">
    <div className="absolute inset-0 bg-gradient-to-b from-white/30 via-transparent to-transparent pointer-events-none" />
    <svg className="w-6 h-6 relative drop-shadow-sm" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="My Attendance Logo">
      <rect x="8" y="10" width="28" height="27" rx="7" fill="white" fillOpacity="0.92" />
      <path d="M15.5 7.5V13.5M28.5 7.5V13.5" stroke="#FDE047" strokeWidth="2.8" strokeLinecap="round" />
      <path d="M9.5 17.5H34.5" stroke="#D4AF37" strokeWidth="1.6" />
      <circle cx="22" cy="26.5" r="7" fill="#6EE7B7" fillOpacity="0.32" stroke="#10B981" strokeWidth="1.2" />
      <path d="M18.2 26.6L21 29.4L26.5 23.4" stroke="#059669" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="34.5" cy="33.5" r="7.5" fill="#53498E" stroke="#FDE68A" strokeWidth="1.6" />
      <path d="M34.5 33.5L32 31.8M34.5 33.5L37.8 30.8" stroke="#FDE68A" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M34.5 33.5L37.5 36.5" stroke="#38BDF8" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  </div>
);
