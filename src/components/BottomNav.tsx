"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef } from "react";

export type NavLabels = { teamGame: string; privateGame: string; tournaments: string; profile: string; findGame: string; main: string; teams: string; help: string };

type Label = Exclude<keyof NavLabels, "main">;
type Item = { href: string; label: Label; icon: string };

// TURNIER_ONLY: nur Turniere, Teams, Profil, Hilfe (vier Einträge, kein Mittelknopf "Spiel suchen")
const TURNIER_NAV: Item[] = [
  { href: "/turniere", label: "tournaments", icon: "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" },
  { href: "/teams", label: "teams", icon: "M16 11a4 4 0 1 0-8 0 4 4 0 0 0 8 0zM4 21a8 8 0 0 1 16 0" },
  { href: "/app", label: "profile", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" },
  { href: "/hilfe", label: "help", icon: "M12 17h.01M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2-3 4M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" },
];

// Richtung E: vier Bereiche und "Spiel suchen" als Mittelknopf (Vertrag 007, AC-1).
const LEFT: Item[] = [
  { href: "/matchmaking", label: "teamGame", icon: "M3 7h18v10H3zM12 7v10M12 12m-2.5 0a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0" },
  { href: "/app/privatspiel/neu", label: "privateGame", icon: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z" },
];
const RIGHT: Item[] = [
  { href: "/turniere", label: "tournaments", icon: "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" },
  { href: "/app", label: "profile", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 9a8 8 0 0 1 16 0" },
];

const unter = (p: string, prefix: string) => p === prefix || p.startsWith(`${prefix}/`);

/**
 * Welcher Eintrag ist für diesen Pfad markiert? Genau EINER (oder keiner), reihenfolgeabhängig: der speziellere Pfad zuerst (Backlog 409). Rein, damit sie ohne Browser prüfbar ist.
 * Volles Menü: Spiel suchen (Mittelknopf), Privatspiel, Turniere, Teamspiel (Teams, Spielsuche-Lobby, Matchmaking), Profil (/app, /spieler). Turnier-Menü: Turniere, Teams, Profil, Hilfe.
 */
export function aktiverEintrag(pathname: string, nurTurnier = false): Label | null {
  const p = pathname;
  if (nurTurnier) {
    if (unter(p, "/turniere") || unter(p, "/app/turniere") || unter(p, "/spiele")) return "tournaments";
    if (unter(p, "/teams") || unter(p, "/app/teams")) return "teams";
    if (unter(p, "/hilfe")) return "help";
    if (unter(p, "/app") || unter(p, "/spieler")) return "profile";
    return null;
  }
  if (unter(p, "/suche") || unter(p, "/app/suche")) return "findGame";
  if (unter(p, "/app/privatspiel") || unter(p, "/einladung")) return "privateGame";
  if (unter(p, "/turniere") || unter(p, "/app/turniere")) return "tournaments";
  if (unter(p, "/matchmaking") || unter(p, "/lobby") || unter(p, "/teams") || unter(p, "/app/teams")) return "teamGame";
  if (unter(p, "/app") || unter(p, "/spieler")) return "profile";
  return null;
}

/** Untere Navigationsleiste für das Handy (ab sm ausgeblendet, dort gibt es die Kopfleiste). */
export function BottomNav({ signedIn, labels, nurTurnier = false, findHref = "/suche" }: { signedIn: boolean; labels: NavLabels; nurTurnier?: boolean; findHref?: string }) {
  const pathname = usePathname();
  const aktiv = aktiverEintrag(pathname, nurTurnier);
  const leiste = useRef<HTMLElement>(null);
  // Die Höhe der Navigation schwankt (56 bis 86 px, je nach Umbruch der Beschriftungen): sie misst sich selbst und gibt sie als --bottomnav-h weiter; die feste Aktionsleiste (PageHeader) sitzt darüber.
  useLayoutEffect(() => {
    const el = leiste.current;
    if (!el) return;
    const wurzel = document.documentElement;
    // --bottomnav-over: um wie viel der Mittelknopf über die Oberkante der Navigation ragt (16 px; im Turnier-Menü ohne Mittelknopf 0).
    // Der Mittelknopf wird bei jeder Messung neu gesucht und nur gewertet, wenn er im Dokument hängt: BottomNav sitzt im Root-Layout, nurTurnier kann ohne Neuaufbau wechseln.
    const setze = () => {
      wurzel.style.setProperty("--bottomnav-h", `${el.offsetHeight}px`);
      const mitte = el.querySelector("[data-nav-mitte]");
      const ueber = mitte && mitte.isConnected ? Math.max(0, Math.round(el.getBoundingClientRect().top - mitte.getBoundingClientRect().top)) : 0;
      wurzel.style.setProperty("--bottomnav-over", `${ueber}px`);
    };
    setze();
    const beobachter = new ResizeObserver(setze);
    beobachter.observe(el);
    const mitte = el.querySelector("[data-nav-mitte]");
    if (mitte) beobachter.observe(mitte);
    return () => {
      beobachter.disconnect();
      wurzel.style.removeProperty("--bottomnav-h");
      wurzel.style.removeProperty("--bottomnav-over");
    };
  }, [nurTurnier]);
  const entry = (item: Item) => {
    const active = item.label === aktiv;
    const needsLogin = item.href.startsWith("/app");
    const href = needsLogin && !signedIn ? `/anmelden?next=${item.href}` : item.href;
    return (
      <li key={item.href}>
        <Link
          href={href}
          aria-current={active ? "page" : undefined}
          className={`relative flex min-h-14 flex-col items-center justify-start gap-0.5 pt-1.5 text-sm px-1 text-center ${active ? "font-semibold text-ink" : "text-muted"}`}
        >
          {active && <span className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-accent" aria-hidden />}
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={item.icon} />
          </svg>
          {labels[item.label]}
        </Link>
      </li>
    );
  };
  if (nurTurnier) {
    return (
      <nav ref={leiste} aria-label={labels.main} className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 backdrop-blur sm:hidden" style={{ paddingBottom: "env(safe-area-inset-bottom)" }} data-testid="bottom-nav-turnier">
        <ul className="mx-auto grid max-w-3xl grid-cols-4">{TURNIER_NAV.map(entry)}</ul>
      </nav>
    );
  }
  const searchActive = aktiv === "findGame";
  return (
    <nav
      ref={leiste}
      aria-label={labels.main}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 backdrop-blur sm:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="mx-auto grid max-w-3xl grid-cols-5">
        {LEFT.map(entry)}
        <li className="flex justify-center">
          <Link
            href={findHref}
            data-nav-mitte=""
            aria-current={searchActive ? "page" : undefined}
            className="-mt-4 flex min-h-14 min-w-14 flex-col items-center justify-center gap-0.5 rounded-2xl border-2 border-bg bg-accent px-2 text-center text-sm font-bold leading-tight text-accent-ink"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4-4" />
            </svg>
            {labels.findGame}
          </Link>
        </li>
        {RIGHT.map(entry)}
      </ul>
    </nav>
  );
}
