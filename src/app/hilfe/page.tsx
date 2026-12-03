import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/db";
import { formatEuro, shareFor } from "@/lib/money";
import { Q } from "./Q";
import { priceFor } from "@/server/pricing";
import { zahlungenAus } from "@/server/zahlungen-aus";
import { ZAHLUNGEN_AUS_HINWEIS } from "@/lib/zahlungen-aus";
import { GAST_SICHT_TEXT } from "@/lib/profil-gast";

export const metadata: Metadata = { title: "Hilfe und Fragen" };

export default async function HelpPage() {
  await connection();
  const aus = await zahlungenAus(); // Modus Zahlungen AUS (Go-live): kein Abschnitt zu Preis und Zahlung, nur der Hinweissatz
  const [p60, p90] = await Promise.all([priceFor(db, null, 60), priceFor(db, null, 90)]);
  const e = (c: number | undefined) => (c === undefined ? "–" : formatEuro(c));

  return (
    <div data-lesetext className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-3xl font-bold">Hilfe und Fragen</h1>
        <p className="text-muted">Alles in einfachen Worten. Fehlt etwas? Schreib uns über die <Link href="/kontakt" className="text-accent-fg underline">Kontaktseite</Link>.</p>
      </header>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Der Anfang</h2>
        <Q q="Was ist Socaz?" bereich="offen">
          <p>Eine Plattform für Hallenfußball unter Hobbyspielern in NRW. Du gründest ein Team, wir helfen dir, einen Gegner mit passender Stärke zu finden, und danach zählen wir Tore, Siege und Rangliste.</p>
        </Q>
        <Q q="Ich betreibe eine Halle. Wie melde ich sie an?" bereich="/halle/anfragen">
          <p>
            Unter <Link href="/halle/anfragen" className="text-accent-fg underline">Halle anmelden</Link> trägst du in wenigen Schritten deine Angaben, die Öffnungszeiten und die Preise ein. Wir prüfen die Anfrage und schalten die Halle frei; bis dahin ist sie nicht sichtbar und nicht buchbar.
          </p>
          <p>Danach pflegst du unter „Meine Halle“ die Öffnungszeiten und Sperrzeiten und beantwortest Anfragen.</p>
        </Q>
        <Q q="Wie fange ich an?" bereich="offen">
          <ol className="list-decimal space-y-1 pl-5">
            <li>Mit Google anmelden (kein Passwort).</li>
            <li>Stadt, Position und Geburtsdatum angeben. Du musst mindestens 16 sein.</li>
            <li>Ein Team gründen <strong>oder</strong> den Einladungslink eines Teams öffnen.</li>
          </ol>
        </Q>
        <Q q="Wie lade ich meine Mitspieler ein?" bereich="offen">
          <p>Auf eurer Teamseite erstellst du als Captain einen Einladungslink und schickst ihn per WhatsApp. Der Link gilt 7 Tage. Ist er in falsche Hände geraten, kannst du alle Links widerrufen.</p>
        </Q>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Ein Spiel ausmachen</h2>
        <Q q="Wie finde ich einen Gegner?" bereich="/matchmaking">
          <p><strong>Spiel anbieten:</strong> Der Captain gibt Stadt, Dauer sowie Tag und Zeitraum an. Das Spiel steht dann für alle sichtbar unter „Offene Spiele“. Ein anderes Team tritt an, danach einigen sich die Captains auf die Uhrzeit.</p>
          <p><strong>Spielsuche:</strong> Du legst selbst ein Spiel mit festem Termin an. Andere Teams sehen es und nehmen es an. Oder du forderst ein bestimmtes Team direkt heraus.</p>
        </Q>
        <Q q="Wo sehe ich, wer gerade einen Gegner sucht?" bereich="/suche">
          <p>Unter „Offene Spiele“ (oben) steht die Liste aller offenen Spiele: Team, Stadt, Dauer, Elo und Spielstärke, Kadergröße, gesuchte Stärke des Gegners, Zeitfenster und Hinweis. Passt eine Suche, nimmst du sie mit einem Klick an. Ihr legt euch dann auf die Zeitfenster dieser Suche fest, danach folgt die Hallenwahl.</p>
        </Q>
        <Q q="Wer legt Termin und Ort fest?" bereich="/lobby">
          <p><strong>1. Termin:</strong> Zuerst einigt ihr euch auf Tag und Uhrzeit. Wir machen Vorschläge aus euren Zeitfenstern, ihr könnt eigene hinzufügen. Stimmen beide Teams für denselben, steht der Termin. Einigt ihr euch nicht rechtzeitig, wird das Spiel abgesagt.</p>
          <p><strong>2. Hallen-Anfrage:</strong> Dann fragen wir bis zu 7 Hallen an (zuerst aus eurer Stadt, dann die nächstgelegenen in NRW). Partnerhallen bestätigen, ob sie zu diesem Termin frei sind. Ist eine Halle belegt, scheidet sie aus. Ist keine frei, wählt ihr einen neuen Termin.</p>
          <p><strong>3. Hallenwahl:</strong> Ein Münzwurf entscheidet, wer anfängt. Abwechselnd streicht jedes Team eine Halle, die es nicht spielen will. Die letzte übrige Halle wird gespielt. Pro Zug habt ihr 2 Stunden, danach streicht das System zufällig für euch.</p>
          <p className="text-xs">Die Hallenliste stammt zunächst aus OpenStreetMap und ist nicht geprüft: Ob eine Halle frei und buchbar ist und was sie kostet, bestätigt die Buchung. Fehlt eine Halle, schreib uns über die Kontaktseite.</p>
        </Q>
        <Q q="Was ist die Lobby?" bereich="/lobby">
          <p>Die Seite zu eurem Spiel. Dort trägt sich jeder Spieler ein und klickt „Bereit“. Fünf Spieler pro Team plus ein Ersatz. Sind in beiden Teams genug Spieler bereit, ist das Spiel angesetzt und die Halle wird gebucht. {aus ? "Klappt das nicht, sagen wir es rechtzeitig vor dem Anstoß automatisch ab." : "Der Preis steht fest, sobald beide Captains bestätigt haben. Klappt das nicht, sagen wir es rechtzeitig vor dem Anstoß automatisch ab und es wird nichts berechnet."}</p>
        </Q>
        <Q q="Was ist, wenn bei uns jemand fehlt?" bereich="/mitspieler">
          <p>Ist die Lobby öffentlich, können sich fremde Spieler als Einspringer eintragen. Sie werden Mitglied des Teams, in dem noch ein Platz frei ist. Geht das nicht (zum Beispiel weil das Spiel schon feststeht), kommen sie auf die Warteliste und ein Captain weist sie dem Team zu. Auf der Seite „Mitspieler gesucht“ tragen sich Spieler für einen Tag ein, die Lust auf ein Spiel haben.</p>
        </Q>
        <Q q="Ich springe für ein Team ein. Was passiert?" bereich="/lobby">
          <p>Du wirst Mitglied des Teams und siehst, was Mitglieder sehen. Die anderen Mitglieder sehen dich auch. Der Captain kann dich später wieder aus dem Team nehmen, du kannst auch selbst gehen. Ein Team hat höchstens 20 Mitglieder, und du kannst nicht beliebig oft einspringen.</p>
        </Q>
        <Q q="Wie funktioniert ein Privatspiel?" bereich="/lobby">
          <p>Ein Privatspiel läuft zwischen zwei Teams und ist nicht öffentlich. Der Captain legt es für sein vollständiges Team an (mindestens 4 Mitglieder, bei kleineren Formaten weniger) und schickt den Einladungslink an den Captain des anderen Teams. Der nimmt das Spiel mit seinem Team an. Danach tragen sich die Spieler beider Teams in der Lobby ein.</p>
        </Q>
        <Q q="Wie wird das Ergebnis eingetragen?" bereich="offen">
          <p>Ein Captain erfasst Tore und Karten direkt am Spielfeldrand auf dem Handy. Der Captain des Gegners bestätigt das Ergebnis. Widerspricht er, entscheidet die Plattform. Kommt keine Antwort, gilt das Ergebnis nach 48 Stunden.</p>
        </Q>
      </section>

      {aus ? (
        <section className="space-y-2" id="geld">
          <h2 className="text-lg font-semibold">Teilnahme und Gebühr</h2>
          <Q q="Was kostet die Teilnahme?" bereich="offen">
            <p>Die Anmeldung und alle Funktionen von Socaz sind kostenlos. {ZAHLUNGEN_AUS_HINWEIS}</p>
          </Q>
        </section>
      ) : (
        <section className="space-y-2" id="geld">
          <h2 className="text-lg font-semibold">Geld und Zahlung</h2>
          <Q q="Was kostet das?" bereich="offen">
            <p>Die Anmeldung und alle Funktionen sind kostenlos. Bezahlt wird nur die Halle: <strong>{e(p60?.priceCents)}</strong> für 60 Minuten, <strong>{e(p90?.priceCents)}</strong> für 90 Minuten. Der Preis wird durch alle zahlenden Spieler geteilt.</p>
          </Q>
          <Q q="Wie viel zahle ich genau?" bereich="offen">
            <p>Dein Anteil ist der Hallenpreis geteilt durch die Zahl der zahlenden Spieler. Du machst dich bereit; abgerechnet wird erst zur Frist. Je mehr mitspielen, desto weniger zahlt jeder. Bei 12 Spielern sind es {p60 ? e(shareFor(p60.priceCents, 12)) : "–"}.</p>
          </Q>
          <Q q="Wie bezahle ich?" bereich="offen">
            <p>Dein Anteil wird zur Frist abgerechnet, vorher wird nichts berechnet. Wie du bezahlst, siehst du in der Lobby. Einen Beleg als PDF bekommst du automatisch.</p>
          </Q>
          <Q q="Wann bekomme ich mein Geld zurück?" bereich="offen">
            <ul className="list-disc space-y-1 pl-5">
              <li>Bis 24 Stunden vor Anstoß abmelden: Es wird nichts berechnet.</li>
              <li>Spiel abgesagt oder zu wenige Spieler: Ein bereits gezahlter Betrag wird erstattet, auf dem Zahlungsweg, den du genutzt hast.</li>
            </ul>
          </Q>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Spielstärke und Ranglisten</h2>
        <Q q="Was ist Elo?" bereich="offen">
          <p>Eine Zahl für die Spielstärke. Gewinnst du gegen ein stärkeres Team, steigt sie stark, gegen ein schwächeres nur wenig. Neue Teams starten mit einem Wert aus ihrer Selbsteinschätzung (1 bis 5). Auch Spieler haben eine eigene Zahl.</p>
        </Q>
        <Q q="Was bedeuten die Abzeichen und „Spieler des Spiels“?" bereich="offen">
          <p>Abzeichen gibt es für Meilensteine wie das erste Tor oder einen Hattrick. Nach dem Spiel stimmen die Mitspieler 24 Stunden lang ab, wer Spieler des Spiels war.</p>
        </Q>
        <Q q="Was ist die Zuverlässigkeit?" bereich="offen">
          <p>Ein privater Wert aus Teilnahme, Nichterscheinen und späten Abmeldungen. Nur du, deine Captains und die Plattform sehen ihn.</p>
        </Q>
        <Q q="Wie laufen Turniere?" bereich="/turniere">
          <p>Turniere legen Veranstalter an. Sie laufen im K.-o.-System: Wer ein Spiel verliert, scheidet aus. Die Auslosung macht die Plattform.{aus ? <> {ZAHLUNGEN_AUS_HINWEIS}</> : null}</p>
        </Q>
        <Q q="Was sind Ligen, der Profi-Tag und die Stadt-Challenge?" bereich="/ligen">
          <p><strong>Ligen:</strong> Alle Spiele zwischen den Teams einer Liga zählen automatisch für die Tabelle. <strong>Profi-Tag:</strong> Ein Profi-Team spielt gegen ausgeloste Amateur-Teams. <strong>Stadt-Challenge:</strong> Welche Stadt gewinnt im Monat mehr Spiele gegen andere Städte?</p>
        </Q>
        <Q q="Wie komme ich in ein privates Turnier?" bereich="/turniere">
          <p>Ein privates Turnier erreichst du nur über den Einladungslink des Veranstalters; ohne gültigen Link siehst du nichts davon. Die Links zu einzelnen Spielen kannst du weitergeben.</p>
        </Q>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Konto und Daten</h2>
        <Q q="Wer sieht mein Profil?" bereich="offen">
          <p>Angemeldete Mitglieder sehen standardmäßig Name, Stadt, Position, Statistik, Abzeichen und Teams. In den Einstellungen kannst du das Profil auf privat stellen; dann sehen andere Spieler nur deinen Namen. Gäste, also Besucher ohne Anmeldung, sehen dein Profil nur, wenn du es dafür ausdrücklich erlaubst. Dann sehen sie: {GAST_SICHT_TEXT}. Auf deinem Profil sehen Gäste keine kommenden Spiele und keine Ergebnisse. Dein Geburtsdatum und deine E-Mail sehen andere Spieler nicht.</p>
        </Q>
        <Q q="Wie lösche ich mein Konto?" bereich="offen">
          <p>In den Einstellungen unter „Deine Daten“. {aus ? "Du darfst dafür in keinem kommenden Spiel stehen und kein Team allein verwalten." : "Vorher darf keine Zahlung offen sein und ein Restbetrag muss über den Support geklärt sein, du darfst in keinem kommenden Spiel stehen und kein Team allein verwalten."} Dort kannst du auch alle deine Daten herunterladen.</p>
        </Q>
        <Q q="Es funktioniert etwas nicht. Wen frage ich?" bereich="offen">
          <p>Schreib uns über die <Link href="/kontakt" className="text-accent-fg underline">Kontaktseite</Link>.</p>
        </Q>
      </section>
    </div>
  );
}
