import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { DateField } from "@/components/ui/DateField";
import { CITIES } from "@/lib/validation";
import { formatEuro } from "@/lib/money";
import { addPriceRuleAction, createVenueAction, revokeVenueAccessEntryAction, setVenueCommissionAction, setVenueManagerAction, toggleVenueAction, verifyVenueAction } from "@/server/admin-finance-actions";
import { formatDateTime } from "@/lib/time";
import { listVenueAccess } from "@/server/venue-access";
import { INVITE_VALID_DAYS } from "@/server/venue-access-rules";
import { hallenMitOeffnungszeiten } from "@/server/venue-calendar";
import { canUser } from "@/lib/roles";
import { adminMetadata } from "@/server/admin-titel";
import { requirePermission } from "@/server/session";
import { countVenueRequests } from "@/server/venue-approval";
import { listPriceRules, listVenues } from "@/server/venues";

export const generateMetadata = adminMetadata("booking", "Admin: Hallen und Preise");

function PriceForm({ venueId, canEdit }: { venueId: string | null; canEdit: boolean }) {
  if (!canEdit) return null;
  const idSuffix = venueId ?? "default";
  return (
    <ActionForm action={addPriceRuleAction.bind(null, venueId)} submit="Preisregel hinzufügen" className="grid grid-cols-2 gap-2">
      <div>
        <label className="label" htmlFor={`dur-${idSuffix}`}>Dauer</label>
        <select id={`dur-${idSuffix}`} name="duration" className="field">
          <option value="60">60 Minuten</option>
          <option value="90">90 Minuten</option>
        </select>
      </div>
      <DateField name="validFrom" id={`from-${idSuffix}`} label="Gültig ab" />
      <div>
        <label className="label" htmlFor={`price-${idSuffix}`}>Spieler zahlen (Euro)</label>
        <input id={`price-${idSuffix}`} name="price" className="field" required placeholder="80,00" />
      </div>
      <div>
        <label className="label" htmlFor={`cost-${idSuffix}`}>Halle kostet uns (Euro)</label>
        <input id={`cost-${idSuffix}`} name="cost" className="field" required placeholder="80,00" />
      </div>
    </ActionForm>
  );
}

async function Rules({ venueId }: { venueId: string | null }) {
  const rules = await listPriceRules(venueId);
  if (rules.length === 0) return <p className="text-sm text-muted">Keine eigenen Preisregeln{venueId ? " (es gelten die Standardpreise)" : ""}.</p>;
  return (
    <ul className="space-y-1 text-sm">
      {rules.map((r) => (
        <li key={r.id} className="flex justify-between gap-2">
          <span>{r.durationMin} Min ab {r.validFrom}</span>
          <span>Spieler {formatEuro(r.priceCents)} · Kosten {formatEuro(r.costCents)} · Marge {formatEuro(r.priceCents - r.costCents)}</span>
        </li>
      ))}
    </ul>
  );
}

export default async function VenuesPage() {
  const user = await requirePermission("booking", "/admin/hallen");
  const canPrices = canUser(user, "finance");
  const canCommission = canUser(user, "owner"); // Provision je Halle: nur Admin 1 (Vertrag 009 M2); Admin 2 sieht sie nicht
  const canAssign = canUser(user, "owner"); // Betreiber zuordnen nur Admin 1 (Vertrag 011 AC-7); Admin 2 sieht nur, ob einer zugewiesen ist
  const venues = await listVenues();
  const openRequests = await countVenueRequests();
  const zeiten = await hallenMitOeffnungszeiten(); // Hallen ohne Öffnungszeiten: "Zeiten auf Anfrage" (Vertrag 011 AC-12)
  const ohneZeiten = venues.filter((v) => v.active && v.approvalStatus === "approved" && !zeiten.has(v.id)).length;
  const access = new Map<string, Awaited<ReturnType<typeof listVenueAccess>>>();
  for (const a of await listVenueAccess({ isOwner: canAssign })) access.set(a.venueId, [...(access.get(a.venueId) ?? []), a]); // E-Mail nur für Admin 1 (Entscheid P7), Admin 2 sieht Status und Datum

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Hallen und Preise</h1>
      <p>
        <Link href="/admin/hallen/anfragen" className="underline" data-testid="venue-requests-link">Hallen-Anfragen ({openRequests} offen)</Link>
      </p>

      <p className="text-sm" data-testid="hallen-ohne-zeiten">
        {ohneZeiten === 0 ? "Alle aktiven Hallen haben Öffnungszeiten eingetragen." : `${ohneZeiten} aktive ${ohneZeiten === 1 ? "Halle hat" : "Hallen haben"} keine Öffnungszeiten eingetragen (Zeiten auf Anfrage, keine wählbaren Zeiten).`}
      </p>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Standardpreise</h2>
        <p className="text-sm text-muted">Gelten, wenn für eine Halle keine eigene Regel hinterlegt ist. Die jüngste gültige Regel zählt.</p>
        <div className="card space-y-3">
          <Rules venueId={null} />
          <PriceForm venueId={null} canEdit={canPrices} />
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Neue Halle</h2>
        <ActionForm action={createVenueAction} submit="Halle anlegen">
          <div>
            <label className="label" htmlFor="name">Name</label>
            <input id="name" name="name" className="field" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="city">Stadt</label>
              <input id="city" name="city" className="field" list="city-list" defaultValue="Gelsenkirchen" required />
              <datalist id="city-list">{CITIES.map((c) => <option key={c} value={c} />)}</datalist>
            </div>
            <div>
              <label className="label" htmlFor="surface">Boden</label>
              <input id="surface" name="surface" className="field" placeholder="Kunstrasen, Parkett, …" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="address">Adresse</label>
            <input id="address" name="address" className="field" />
          </div>
          <div>
            <label className="label" htmlFor="contact">Kontakt (Telefon, Mail, Webseite)</label>
            <input id="contact" name="contact" className="field" />
          </div>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" name="hasShowers" className="size-5 accent-accent" /> Duschen</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="hasParking" className="size-5 accent-accent" /> Parkplätze</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="isPartner" className="size-5 accent-accent" /> Partnerhalle</label>
          </div>
        </ActionForm>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Alle Hallen</h2>
        {venues.length === 0 ? (
          <p className="card text-muted">Noch keine Hallen.</p>
        ) : (
          <ul className="space-y-3">
            {venues.map((v) => (
              <li key={v.id} className="card space-y-2" data-testid={`venue-${v.name}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold">{v.name} <span className="text-sm font-normal text-muted">{v.city}</span></span>
                  <span className={`text-xs ${v.active ? "text-accent-fg" : "text-muted"}`}>{v.active ? (v.isPartner ? "Partnerhalle" : "aktiv") : "inaktiv"}</span>
                </div>
                {!v.verified && (
                  <p className="text-xs text-ink">Ungeprüft: Angaben stammen aus OpenStreetMap. Buchbarkeit, Adresse und Preis bitte prüfen.{v.website ? " " : ""}{v.website && <a href={v.website} target="_blank" rel="noopener noreferrer nofollow" className="underline">Webseite</a>}</p>
                )}
                <p className="text-xs text-muted">{[v.address, v.surface, v.contact, v.hasShowers && "Duschen", v.hasParking && "Parkplätze"].filter(Boolean).join(" · ")}</p>
                <p className="text-xs text-muted" data-testid="venue-zeiten-status">{zeiten.has(v.id) ? `Öffnungszeiten an ${zeiten.get(v.id)} Tag${zeiten.get(v.id) === 1 ? "" : "en"} eingetragen` : "Keine Öffnungszeiten: Zeiten auf Anfrage"}</p>
                <Rules venueId={v.id} />
                <PriceForm venueId={v.id} canEdit={canPrices} />
                {canCommission && (
                  <ActionForm action={setVenueCommissionAction.bind(null, v.id)} submit="Provision übernehmen" className="space-y-2" keepOnSuccess>
                    <p className="text-sm font-semibold">Provision dieser Halle</p>
                    {v.isPartner && Number(v.commissionPercent) === 0 && (
                      <p className="text-xs text-muted" role="status" data-testid="commission-zero-warning">Satz 0: Für diese Partnerhalle fällt keine Provision an (auch nicht bei Turnieren im Kartenmodell). Bitte prüfen, ob das gewollt ist.</p>
                    )}
                    <div className="grid gap-2 sm:grid-cols-3">
                      <div>
                        <label className="label" htmlFor={`prov-${v.id}`}>Satz in Prozent der Hallenmiete</label>
                        <input id={`prov-${v.id}`} name="percent" inputMode="decimal" className="field" defaultValue={String(v.commissionPercent)} data-testid="commission-percent" />
                      </div>
                      <label className="flex items-center gap-2 text-sm sm:mt-6">
                        <input type="checkbox" name="bonus" defaultChecked={v.commissionBonusEnabled} /> 10er-Bonus
                      </label>
                      <div>
                        <label className="label" htmlFor={`provr-${v.id}`}>Grund der Änderung</label>
                        <input id={`provr-${v.id}`} name="reason" className="field" placeholder="Pflichtfeld" />
                      </div>
                    </div>
                    <div>
                      <label className="label" htmlFor={`provm-${v.id}`}>Rechnungsadresse (E-Mail der Halle)</label>
                      <input id={`provm-${v.id}`} name="invoiceEmail" type="email" className="field" defaultValue={v.invoiceEmail ?? ""} placeholder="rechnung@beispiel.de (leer = keine)" />
                    </div>
                    <p className="text-xs text-muted">Wirkt nur auf künftige Buchungen. 0 bis 100, höchstens zwei Nachkommastellen.</p>
                  </ActionForm>
                )}
                {(() => {
                  const zeilen = access.get(v.id) ?? [];
                  if (zeilen.length === 0) return <p className="text-xs text-muted" data-testid="venue-access-status">Kein Zugang für Betreiber{!canAssign ? " (Zuordnung nur Admin 1)" : ""}</p>;
                  return (
                    <ul className="space-y-2" data-testid="venue-access-liste">
                      {zeilen.map((acc) => (
                        <li key={acc.id} className="space-y-1" data-testid="venue-access-status">
                          <p className="text-xs text-muted">
                            {acc.status === "active"
                              ? `Zugang aktiv${acc.name ? ` (${acc.name})` : ""} seit ${formatDateTime(acc.assignedAt ?? acc.invitedAt)} Uhr`
                              : `Einladung offen seit ${formatDateTime(acc.invitedAt)} Uhr (gilt ${INVITE_VALID_DAYS} Tage)${acc.invitedEmail ? `: ${acc.invitedEmail}` : ""}`}
                            {!canAssign ? " (Zuordnung nur Admin 1)" : ""}
                          </p>
                          {canAssign && (
                            <ActionForm action={revokeVenueAccessEntryAction.bind(null, v.id, acc.id)} submit={acc.status === "invited" ? "Einladung zurückziehen" : "Zugang entziehen"} className="space-y-2" keepOnSuccess danger>
                              <div>
                                <label className="label" htmlFor={`rev-why-${acc.id}`}>Grund (wird protokolliert)</label>
                                <input id={`rev-why-${acc.id}`} name="reason" className="field" required minLength={3} maxLength={200} />
                              </div>
                            </ActionForm>
                          )}
                        </li>
                      ))}
                    </ul>
                  );
                })()}
                {canAssign && (
                  <ActionForm action={setVenueManagerAction.bind(null, v.id)} submit="Mitarbeiter einladen" className="space-y-2" keepOnSuccess>
                    <div>
                      <label className="label" htmlFor={`mgr-${v.id}`}>Mitarbeiter einladen (Google-E-Mail, die Person meldet sich selbst damit an; jeder Mitarbeiter hat einen eigenen Zugang)</label>
                      <input id={`mgr-${v.id}`} name="email" type="email" className="field" placeholder="halle@beispiel.de" required />
                    </div>
                    <div>
                      <label className="label" htmlFor={`mgr-why-${v.id}`}>Grund (wird protokolliert)</label>
                      <input id={`mgr-why-${v.id}`} name="reason" className="field" required minLength={3} maxLength={200} />
                    </div>
                  </ActionForm>
                )}
                {!v.verified && <ActionForm action={verifyVenueAction.bind(null, v.id, true)} submit="Als geprüft markieren" className="space-y-2" keepOnSuccess />}
                <ActionForm action={toggleVenueAction.bind(null, v.id, !v.active)} submit={v.active ? "Deaktivieren" : "Aktivieren"} className="space-y-2" keepOnSuccess danger={v.active} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
