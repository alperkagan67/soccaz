import Link from "next/link";
import { Wischbereich } from "./Wischbereich";
import { ohneUmbruch } from "./text";

// Turnierbaum für 8 Teams, nur aus Formen (keine Namen, keine Zahlen, kein Foto): vier Spiele, zwei Halbfinals, ein Finale, am Ende der Pokal.
// Der orange Weg zeigt, wie ein Team Runde für Runde weiterkommt. Reine Zeichnung (aria-hidden), der Text darunter sagt dasselbe in Worten.
const HOEHE = 24;
const ABSTAND = 34;
const SPALTEN = [0, 175, 350] as const; // linke Kante der Runden 1 bis 3
const BREITE = 112;
const SIEGER = 2; // der orange Weg beginnt beim dritten Team

const mitte = (i: number) => 8 + i * ABSTAND + HOEHE / 2;

function rundenMitten(anzahl: number, runde: number): number[] {
  if (runde === 0) return Array.from({ length: anzahl }, (_, i) => mitte(i));
  const davor = rundenMitten(anzahl * 2, runde - 1);
  return Array.from({ length: anzahl }, (_, i) => (davor[2 * i] + davor[2 * i + 1]) / 2);
}

const RUNDEN = [rundenMitten(8, 0), rundenMitten(4, 1), rundenMitten(2, 2), rundenMitten(1, 3)];
const FINALE_X = 525;

export function LookTurnierbaum() {
  const linien: { d: string; sieger: boolean }[] = [];
  const felder: { x: number; y: number; sieger: boolean }[] = [];
  let weg = SIEGER; // Index des Siegerwegs in der aktuellen Runde
  for (let r = 0; r < 3; r++) {
    const x = SPALTEN[r];
    RUNDEN[r].forEach((cy, i) => felder.push({ x, y: cy - HOEHE / 2, sieger: i === weg }));
    const naechste = RUNDEN[r + 1];
    const xNaechst = r < 2 ? SPALTEN[r + 1] : FINALE_X;
    for (let i = 0; i < naechste.length; i++) {
      const a = RUNDEN[r][2 * i];
      const b = RUNDEN[r][2 * i + 1];
      const m = naechste[i];
      const rechts = x + BREITE;
      const knick = rechts + (xNaechst - rechts) / 2;
      const gewinner = Math.floor(weg / 2) === i;
      linien.push({ d: `M${rechts} ${a} H${knick} V${b} H${rechts}`, sieger: false });
      linien.push({ d: `M${knick} ${m} H${xNaechst}`, sieger: gewinner });
      if (gewinner) linien.push({ d: `M${rechts} ${RUNDEN[r][weg]} H${knick} V${m}`, sieger: true });
    }
    weg = Math.floor(weg / 2);
  }
  const finaleY = RUNDEN[3][0];
  return (
    <section className="space-y-3" aria-labelledby="baum-h" data-testid="start-turnierbaum">
      <div className="lk-abschnitt-kopf">
        <h2 id="baum-h" className="lk-abschnitt">So läuft ein Turnier</h2>
        <p className="lk-text">{ohneUmbruch("Gespielt wird im K.-o.-System nach Spielplan: Nach jedem Ergebnis rückt der Sieger eine Runde weiter, bis der Turniersieger feststeht.")}</p>
      </div>
      <div className="lk-karte lk-turnierbaum">
        <Wischbereich className="lk-baum-scroll" label="Turnierbaum, seitlich wischen">
        <svg viewBox="0 0 640 280" role="presentation" aria-hidden focusable={false} className="lk-baum lk-baum-breit">
          {linien.map((l, i) => (
            <path key={i} d={l.d} className={l.sieger ? "lk-baum-linie lk-baum-sieger" : "lk-baum-linie"} />
          ))}
          {felder.map((f, i) => (
            <rect key={i} x={f.x} y={f.y} width={BREITE} height={HOEHE} rx={6} className={f.sieger ? "lk-baum-feld lk-baum-sieger" : "lk-baum-feld"} />
          ))}
          <g className="lk-baum-sieger lk-baum-pokal" transform={`translate(${FINALE_X} ${finaleY - 34})`}>
            <rect x="0" y="0" width="115" height="68" rx="12" className="lk-baum-finale" />
            <g transform="translate(34 10) scale(0.95)" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 6h20v12a10 10 0 0 1-20 0V6Z" />
              <path d="M14 10H7v3a7 7 0 0 0 7 7M34 10h7v3a7 7 0 0 1-7 7" />
              <path d="M24 28v8M16 42h16" />
            </g>
          </g>
        </svg>
        </Wischbereich>
        <p className="lk-text lk-baum-hinweis">Wische zur Seite für den ganzen Baum.</p>
        <div className="lk-baum-text">
        <ol className="lk-weg lk-liste" aria-label="Der Weg zum Pokal">
          {["Viertelfinale", "Halbfinale", "Finale", "Pokal"].map((runde, i) => (
            <li key={runde} className={i === 3 ? "lk-weg-schritt lk-weg-pokal" : "lk-weg-schritt"}>
              <span className="lk-weg-punkt" aria-hidden />
              {runde}
            </li>
          ))}
        </ol>
        <p className="lk-baum-zeile">
          <span className="lk-baum-zahlen">8 Teams, 3 Runden, 7 Spiele.</span>
          <Link href="/turniere" className="lk-textlink">Turniere ansehen</Link>
        </p>
        </div>
      </div>
    </section>
  );
}
