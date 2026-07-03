"use client";

import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "sheetvision:install-dismissed";
const VISIT_KEY = "sheetvision:visit-count";

function isStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS Safari
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function isIos() {
  if (typeof window === "undefined") return false;
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

/**
 * Prompts the user to install the PWA. Uses the native `beforeinstallprompt`
 * flow on Chrome/Android/desktop, and shows manual instructions on iOS Safari.
 * Only appears from the second visit onward and can be dismissed permanently.
 */
export function InstallPromptBanner() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [iosHint, setIosHint] = useState(false);

  useEffect(() => {
    if (isStandalone()) return;
    let dismissed = false;
    let visits = 1;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === "1";
      visits = Number(localStorage.getItem(VISIT_KEY) ?? "0") + 1;
      localStorage.setItem(VISIT_KEY, String(visits));
    } catch {
      /* ignore */
    }
    if (dismissed) return;

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      if (visits >= 2) setVisible(true);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);

    // iOS never fires beforeinstallprompt — show manual hint instead.
    if (isIos() && visits >= 2) {
      setIosHint(true);
      setVisible(true);
    }

    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* ignore */
    }
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    setDeferred(null);
    dismiss();
  };

  if (!visible) return null;

  return (
    <div className="fixed inset-x-3 bottom-20 z-[130] mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl lg:inset-x-auto lg:right-4 lg:bottom-4 lg:w-80">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-sm font-bold text-white">
          SV
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">Pasang SheetVision</p>
          {iosHint ? (
            <p className="mt-1 flex flex-wrap items-center gap-1 text-xs leading-relaxed text-slate-500">
              Ketuk <Share className="inline h-3.5 w-3.5" /> lalu pilih
              &quot;Tambah ke Layar Utama&quot;.
            </p>
          ) : (
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Tambahkan ke layar utama untuk akses lebih cepat.
            </p>
          )}
          {!iosHint && (
            <button
              type="button"
              onClick={() => void install()}
              className="btn-primary mt-3 w-full py-2 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              Pasang
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Tutup"
          className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
