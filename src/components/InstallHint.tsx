"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { darfZeigen, imAblauf } from "@/lib/install-hinweis";

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type Env = "server" | "hidden" | "ios" | "other";

const KEY = "socaz.installHint.dismissed";

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function detect(): Env {
  if (readDismissed()) return "hidden";
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  if (standalone) return "hidden";
  if (!darfZeigen(window.localStorage, window.sessionStorage)) return "hidden"; // erst beim zweiten Besuch oder nach einer sinnvollen Aktion (Backlog 378)
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) && !/CriOS|FxiOS/.test(ua) ? "ios" : "other";
}

const subscribe = () => () => {};

/** Der Hinweis verschwindet samt seinem Knopf: der Fokus geht auf das letzte sichtbare Bedienelement davor (sonst auf main), ohne zu scrollen. */
function fokusWeitergeben(karte: HTMLElement | null) {
  const main = karte?.closest("main");
  if (!karte || !main) return;
  const davor = [...main.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled])')].filter(
    (el) => !karte.contains(el) && el.getClientRects().length > 0 && Boolean(el.compareDocumentPosition(karte) & Node.DOCUMENT_POSITION_FOLLOWING),
  );
  const ziel = davor.at(-1) ?? main;
  if (ziel === main) main.setAttribute("tabindex", "-1");
  ziel.focus({ preventScroll: true });
}

/** Zeigt auf dem Handy einen Hinweis zum Installieren: Android per Knopf, iPhone mit Anleitung (Push geht dort nur installiert). push = Web-Push ist eingerichtet; ohne wird nichts versprochen. */
export function InstallHint({ push }: { push: boolean }) {
  const env = useSyncExternalStore(subscribe, detect, (): Env => "server");
  const pfad = usePathname();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [closed, setClosed] = useState(false);
  const karte = useRef<HTMLElement>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  const visible = !closed && !imAblauf(pfad ?? "") && (env === "ios" || (env === "other" && deferred !== null)); // nie während Anmelden, Willkommen oder in einem Assistenten
  if (!visible) return null;

  const dismiss = () => {
    try {
      window.localStorage.setItem(KEY, "1");
    } catch {
      /* ohne Speicher bleibt der Hinweis nur für diese Sitzung geschlossen */
    }
    fokusWeitergeben(karte.current);
    setClosed(true);
  };

  return (
    <aside ref={karte} className="print-hide card flex items-start gap-3 border-accent" data-install-hinweis="" aria-label="App installieren">
      <div className="flex-1 space-y-1 text-sm">
        <p className="font-semibold">Socaz als App nutzen</p>
        {env === "ios" ? (
          <p className="text-muted">Tippe in Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“. {push ? "Nur so bekommst du auf dem iPhone Push-Nachrichten." : "So startest du Socaz wie eine App."}</p>
        ) : (
          <>
            {/* ruhiger Knopf: Installieren ist nie die Hauptaktion einer Seite (Backlog 582) */}
            <p className="text-muted">Installiere Socaz auf deinem Startbildschirm für schnellen Zugriff{push ? " und Push-Nachrichten" : ""}.</p>
            <button
              className="btn btn-ghost"
              onClick={async () => {
                await deferred?.prompt();
                await deferred?.userChoice;
                dismiss();
              }}
            >
              Installieren
            </button>
          </>
        )}
      </div>
      <button className="inline-flex size-11 shrink-0 items-center justify-center text-muted hover:text-ink" onClick={dismiss} aria-label="Hinweis schließen">×</button>
    </aside>
  );
}
