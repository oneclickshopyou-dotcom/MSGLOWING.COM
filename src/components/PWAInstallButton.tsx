import { useState } from 'react';
import { Smartphone, X, Share, MoreVertical, Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar' | 'card';
  label?: string;
}

export function PWAInstallButton({
  variant = 'header',
  label = 'Install App',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  async function handleClick() {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  }

  const buttonClass =
    variant === 'sidebar'
      ? 'w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-amber-300 hover:text-amber-200 hover:bg-neutral-800 rounded-lg cursor-pointer'
      : variant === 'card'
        ? 'inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-800 cursor-pointer whitespace-nowrap'
        : 'inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 border border-neutral-300 bg-white text-neutral-800 text-xs font-medium rounded-lg hover:bg-neutral-50 cursor-pointer whitespace-nowrap shrink-0';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Install MS Glowing mobile app on your phone"
        className={buttonClass}
      >
        {isInstallable ? (
          <Download className="w-4 h-4 shrink-0" />
        ) : (
          <Smartphone className="w-4 h-4 shrink-0" />
        )}
        <span className={variant === 'header' ? 'hidden sm:inline' : ''}>{label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[150] bg-neutral-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowGuide(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl border border-neutral-200 p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="./pwa-192x192.png"
                  alt="MS Glowing app icon"
                  className="w-12 h-12 rounded-xl border border-neutral-200 shrink-0"
                />
                <div>
                  <h3 className="text-base font-semibold text-neutral-900">
                    Install MS Glowing App
                  </h3>
                  <p className="text-xs text-neutral-500">
                    Add to your home screen for one-tap access
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="p-1 text-neutral-400 hover:text-neutral-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-3 text-xs text-neutral-700 leading-relaxed bg-[#faf8f5] border border-neutral-200 rounded-xl p-4">
                <p className="font-semibold text-neutral-900">iPhone / iPad (Safari):</p>
                <p className="flex items-start gap-2">
                  <Share className="w-4 h-4 text-neutral-900 shrink-0 mt-0.5" />
                  <span>
                    1. Tap the <strong>Share</strong> icon at the bottom of Safari.
                  </span>
                </p>
                <p>
                  2. Scroll down and tap <strong>Add to Home Screen</strong>.
                </p>
                <p>
                  3. Tap <strong>Add</strong> — the MS Glowing app icon will appear on your phone.
                </p>
              </div>
            ) : (
              <div className="space-y-3 text-xs text-neutral-700 leading-relaxed bg-[#faf8f5] border border-neutral-200 rounded-xl p-4">
                <p className="font-semibold text-neutral-900">Android (Chrome) / Desktop:</p>
                <p className="flex items-start gap-2">
                  <MoreVertical className="w-4 h-4 text-neutral-900 shrink-0 mt-0.5" />
                  <span>
                    1. Open this site in Chrome and tap the <strong>⋮ menu</strong> at top-right.
                  </span>
                </p>
                <p>
                  2. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </p>
                <p>
                  3. Confirm <strong>Install</strong> to launch MS Glowing fullscreen like a mobile app.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-800 cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
