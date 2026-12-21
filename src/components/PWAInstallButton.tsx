import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Hide when already launched as an installed standalone app
  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#4F46E5] font-semibold text-white shadow-sm transition hover:bg-[#4338CA] active:scale-95 ${
          compact ? 'h-9 px-2.5 text-[11px]' : 'min-h-[40px] px-3.5 text-xs'
        }`}
        aria-label="Install SmartAttend App"
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>Install App</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4 backdrop-blur-sm">
          <div className="surface-card w-full max-w-sm rounded-3xl p-6 text-[#0F172A] dark:text-white">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Smartphone className="h-5 w-5 text-[#4F46E5]" />
                <h3 className="font-display text-base font-semibold">
                  Install SmartAttend
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
                <p>
                  1. Open this link in <strong>Safari</strong> on iPhone/iPad.
                </p>
                <p>
                  2. Tap the <strong>Share</strong> icon in the bottom toolbar.
                </p>
                <p>
                  3. Select <strong>Add to Home Screen</strong> → <strong>Add</strong>.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                <p>
                  <strong>On Android (Chrome):</strong> Tap the <strong>⋮ menu</strong> at top-right → <strong>Install app</strong> (or <em>Add to Home screen</em>).
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  It installs like a native app with the SmartAttend icon, full-screen layout, and offline scan queue—ideal for sharing with friends and teachers for a live presentation.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 min-h-[42px] w-full rounded-xl bg-[#0F172A] text-xs font-semibold text-white dark:bg-[#4F46E5]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
