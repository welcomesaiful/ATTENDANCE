import React, { useState } from 'react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallCard: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide((prev) => !prev);
  };

  return (
    <div className="rounded-2xl bg-gradient-to-r from-indigo-50/90 via-violet-50/90 to-fuchsia-50/90 border border-violet-200/80 p-4 shadow-sm space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-violet-700">
            Install as iOS App
          </h4>
          <p className="text-xs text-slate-600 mt-0.5">
            Add <strong>My Attendance</strong> to your iPhone or iPad Home Screen for fullscreen offline access.
          </p>
        </div>
        <button
          type="button"
          onClick={handleClick}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-600 hover:opacity-95 active:scale-95 text-white text-xs font-bold shadow-md transition shrink-0 cursor-pointer"
        >
          {isInstallable ? 'Install App' : isIOS ? 'How to Add on iPhone' : 'Install App'}
        </button>
      </div>
      {showGuide && (
        <div className="rounded-xl bg-white/85 border border-violet-200/70 p-3 text-xs text-slate-700 space-y-1">
          <p>
            <strong>1.</strong> Open this page in <strong>Safari</strong> and tap the <strong>Share</strong> button at the bottom.
          </p>
          <p>
            <strong>2.</strong> Scroll down, tap <strong>Add to Home Screen</strong>, and tap <strong>Add</strong>.
          </p>
        </div>
      )}
    </div>
  );
};

export const OfflineToast: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div className="fixed bottom-16 left-3 z-40 flex items-center gap-2 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-white shadow-lg">
      <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
      Offline Mode — Local data active
    </div>
  );
};
