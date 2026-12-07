"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ganzSichtbar, HAUPTKNOPF, istSichtbar, leeresPflichtfeld, leisteZeigen, scrollWeg, vonKopfzeileGeschnitten, type LobbyLeiste } from "@/lib/lobby-hauptaktion";

const FOKUSSIERBAR = "a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled])";

/** Oberkante der unteren Navigation samt herausragendem Mittelknopf; ohne Navigation das Fensterende. */
function untereGrenze(): number {
  const teile = [...document.querySelectorAll("nav")]
    .filter((n) => getComputedStyle(n).position === "fixed" && n.getClientRects().length > 0 && n.getBoundingClientRect().bottom >= window.innerHeight - 1 && !n.hasAttribute("data-lobby-leiste"))
    .flatMap((n) => [n, ...n.querySelectorAll("*")])
    .filter((e) => e.getClientRects().length > 0 && e.getBoundingClientRect().height > 1);
  return teile.length ? Math.min(...teile.map((e) => e.getBoundingClientRect().top)) : window.innerHeight;
}

const obereGrenze = (): number => document.querySelector("body header.sticky")?.getBoundingClientRect().bottom ?? 0;

/**
 * Nur am Handy: führt zum echten Hauptknopf, solange er nicht ganz zu sehen ist. Sendet selbst nichts ab. Ohne JavaScript gibt es keine Leiste (die Seite bleibt wie bisher).
 * Sie steht im DOM am Ende der Lobbyseite (per Tab erreichbar) und bleibt, solange sie selbst den Fokus hat; die Lobbyseite ist ihr Elternelement, darin werden Ziel und Knopf gesucht.
 */
export function LobbyAktionsleiste({ leiste }: { leiste: LobbyLeiste }) {
  const marke = useRef<HTMLSpanElement>(null);
  const [zeigen, setZeigen] = useState(false);
  const [href, setHref] = useState<string | null>(null);
  const { sichtbar, ziel } = leiste;

  useEffect(() => {
    const anker = marke.current;
    const wurzel = anker?.parentElement;
    if (!anker || !wurzel) return;
    document.body.dataset.lobbyleiste = ""; // Platz unten und Installationshinweis (globals.css); beim Verstecken der Seite räumt der Effekt wieder auf
    let bild = 0;
    const pruefe = () => {
      bild = 0;
      // Knöpfe in eingeklappten Blöcken (details) zählen nicht mit
      const da = (auswahl: string) => [...wurzel.querySelectorAll<HTMLElement>(auswahl)].filter((e) => !e.closest("[data-lobby-leiste]") && istSichtbar(e));
      const knoepfe = da(HAUPTKNOPF);
      // Wächter für die Tests (je Zustand genau 1); nur bei Änderung setzen, sonst löst das Attribut die Beobachtung endlos aus
      if (anker.dataset.hauptknoepfe !== String(knoepfe.length)) anker.dataset.hauptknoepfe = String(knoepfe.length);
      const ziele = da(sichtbar);
      const oben = obereGrenze();
      const unten = untereGrenze();
      setHref(knoepfe[0]?.getAttribute("href") ?? null);
      // nie unter dem Fokus wegnehmen: wer mit der Tastatur auf der Leiste steht, muss sie auslösen können
      const fokussiert = Boolean(document.activeElement?.closest("[data-lobby-leiste]"));
      // nie beides: auch ein von der Kopfzeile abgeschnittener echter Knopf (unten sichtbarer Teil) zählt als sichtbar; dann genügt Zurückscrollen
      const imBild = ziele.some((e) => ganzSichtbar(e.getBoundingClientRect(), oben, unten) || vonKopfzeileGeschnitten(e.getBoundingClientRect(), oben));
      setZeigen(leisteZeigen(knoepfe.length, imBild, fokussiert));
    };
    const spaeter = () => {
      if (!bild) bild = requestAnimationFrame(pruefe);
    };
    pruefe();
    window.addEventListener("scroll", spaeter, { passive: true });
    window.addEventListener("resize", spaeter);
    document.addEventListener("focusout", spaeter);
    const aenderung = new MutationObserver(spaeter); // die Lobby lädt live nach: Knöpfe kommen und gehen
    aenderung.observe(wurzel, { childList: true, subtree: true, attributes: true });
    return () => {
      delete document.body.dataset.lobbyleiste;
      cancelAnimationFrame(bild);
      window.removeEventListener("scroll", spaeter);
      window.removeEventListener("resize", spaeter);
      document.removeEventListener("focusout", spaeter);
      aenderung.disconnect();
    };
  }, [sichtbar]);

  const hinfuehren = () => {
    const wurzel = marke.current?.parentElement;
    const el = [...(wurzel?.querySelectorAll<HTMLElement>(ziel) ?? [])].find((e) => !e.closest("[data-lobby-leiste]") && istSichtbar(e));
    if (!el) return;
    // ein gesperrter Knopf (z. B. „Karte“ vor dem Häkchen) nimmt keinen Fokus an: dann das erste bedienbare Feld desselben Abschnitts
    const abschnitt = el.matches(FOKUSSIERBAR) ? null : (el.closest("form, section, .card") ?? el);
    // im Formular des Hauptknopfs zuerst zum leeren Pflichtfeld (z. B. „Anstoß“ vor „Vorschlag machen“)
    const leer = leeresPflichtfeld([...(el.closest("form")?.querySelectorAll<HTMLInputElement>(FOKUSSIERBAR) ?? [])]);
    const fokus = leer ?? (abschnitt ? (abschnitt.querySelector<HTMLElement>(FOKUSSIERBAR) ?? el) : el);
    if (!fokus.matches(FOKUSSIERBAR)) fokus.tabIndex = -1;
    fokus.focus({ preventScroll: true });
    // nicht scrollIntoView(el): bei langem Mandatstext landete das fokussierte Häkchen sonst unter der festen Kopfzeile
    const [a, b] = [fokus.getBoundingClientRect(), el.getBoundingClientRect()];
    const top = scrollWeg(Math.min(a.top, b.top), Math.max(a.bottom, b.bottom), obereGrenze(), untereGrenze());
    window.scrollBy({ top, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  return (
    <>
      <span ref={marke} hidden data-testid="lobby-leiste-marke" />
      {zeigen && (
        <nav aria-label="Nächster Schritt" data-lobby-leiste data-aktion={leiste.aktion} className="!m-0 fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-bg px-4 py-2 after:absolute after:inset-x-0 after:top-full after:h-6 after:bg-bg sm:hidden">
          {/* eigene Klasse statt btn-primary oder bg-accent: Look-Regeln und Tests zählen damit weiter genau den echten Hauptknopf */}
          {leiste.alsLink && href ? (
            <Link href={href} className="btn lobby-leiste-knopf w-full">
              {leiste.text}
            </Link>
          ) : (
            <button type="button" className="btn lobby-leiste-knopf w-full" onClick={hinfuehren}>
              {leiste.text}
            </button>
          )}
        </nav>
      )}
    </>
  );
}
