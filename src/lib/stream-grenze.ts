/**
 * Obergrenzen gleichzeitiger Live-Verbindungen (SSE, Backlog 457). Jede offene Verbindung hält Speicher (Datenstrom, Zeitgeber, Zuhörer; grob einige zehn KB):
 * `gesamt` 1000 Verbindungen sind damit einige zehn MB je Prozess. Gezählt wird nur im Speicher dieses Prozesses; zu Besuchern ohne Anmeldung wird nichts gespeichert.
 */
export const STREAM_GRENZEN = {
  gesamt: 1000,
  anonym: 800, // ohne Anmeldung: der Rest bleibt für Angemeldete frei
  jeKonto: 12, // mehrere Tabs und Geräte
  jeKanal: 300, // ein einzelnes Spiel füllt nicht den ganzen Prozess
  anonymJeKanal: 240, // ohne Anmeldung je Spiel: der Rest bleibt für Angemeldete frei
} as const;

export type Grenzen = { gesamt: number; anonym: number; jeKonto: number; jeKanal: number; anonymJeKanal: number };
export type Ablehnung = "gesamt" | "konto" | "kanal";

export function verbindungsZaehler(g: Grenzen = STREAM_GRENZEN) {
  let offen = 0;
  let anonym = 0;
  const konten = new Map<string, number>();
  const kanaele = new Map<string, number>();
  const anonymKanaele = new Map<string, number>();
  const plus = (m: Map<string, number>, k: string, d: number) => {
    const n = (m.get(k) ?? 0) + d;
    if (n > 0) m.set(k, n);
    else m.delete(k);
  };
  return {
    /** Belegt einen Platz und gibt die Freigabe zurück (mehrfach aufrufen ist harmlos), sonst den Grund der Ablehnung. `kanal` null: keine Grenze je Spiel. */
    belege(konto: string | null, kanal: string | null): (() => void) | Ablehnung {
      if (konto && (konten.get(konto) ?? 0) >= g.jeKonto) return "konto";
      if (kanal && ((kanaele.get(kanal) ?? 0) >= g.jeKanal || (!konto && (anonymKanaele.get(kanal) ?? 0) >= g.anonymJeKanal))) return "kanal";
      if (offen >= g.gesamt || (!konto && anonym >= g.anonym)) return "gesamt";
      const buche = (d: number) => {
        offen += d;
        if (konto) plus(konten, konto, d);
        else anonym += d;
        if (kanal) plus(kanaele, kanal, d);
        if (kanal && !konto) plus(anonymKanaele, kanal, d);
      };
      buche(1);
      let frei = false;
      return () => {
        if (frei) return;
        frei = true;
        buche(-1);
      };
    },
    offen: () => offen,
    schluessel: () => konten.size + kanaele.size + anonymKanaele.size,
  };
}
