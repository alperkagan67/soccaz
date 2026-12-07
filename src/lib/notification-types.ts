export type NotificationType =
  | "request.accepted"
  | "request.challenge"
  | "match.found"
  | "veto.turn"
  | "hall.request"
  | "match.scheduled"
  | "player.request"
  | "team.joined"
  | "team.complete"
  | "lobby.joined"
  | "lobby.substitute"
  | "lobby.field"
  | "match.confirmed"
  | "match.cancelled"
  | "match.reminder"
  | "result.confirm"
  | "result.reminder"
  | "result.disputed"
  | "result.final"
  | "admin.task"
  | "payment"
  | "system"
  | "system.critical";

/** Beschreibung jeder Benachrichtigungsart: Anzeigename, ob zusätzlich eine E-Mail rausgeht, ob sie abschaltbar ist. */
export const NOTIFICATION_TYPES: Record<NotificationType, { label: string; email: boolean; optional: boolean }> = {
  "request.accepted": { label: "Deine Spielsuche wurde angenommen", email: true, optional: true },
  "player.request": { label: "Ein Team fragt dich als Mitspieler an", email: true, optional: true },
  "hall.request": { label: "Neue Spielanfrage für deine Halle", email: true, optional: false },
  "veto.turn": { label: "Du bist bei der Hallenwahl dran", email: true, optional: false },
  "match.found": { label: "Ein Team ist deiner Lobby beigetreten", email: true, optional: false },
  "match.scheduled": { label: "Termin und Ort stehen fest", email: true, optional: false },
  "request.challenge": { label: "Dein Team wurde herausgefordert", email: true, optional: true },
  "team.joined": { label: "Neuer Spieler in deinem Team", email: false, optional: true },
  "team.complete": { label: "Dein Team ist vollständig", email: false, optional: true },
  "lobby.joined": { label: "Spieler tritt der Lobby bei", email: false, optional: true },
  "lobby.substitute": { label: "Einspringer tritt deinem Team bei", email: false, optional: true },
  "lobby.field": { label: "Das Feld steht fest (du standest auf der Warteliste)", email: false, optional: true },
  "match.confirmed": { label: "Spiel ist angesetzt", email: true, optional: true },
  "match.cancelled": { label: "Spiel abgesagt", email: true, optional: false },
  "match.reminder": { label: "Erinnerung vor dem Anstoß", email: false, optional: true },
  "result.confirm": { label: "Ergebnis zur Bestätigung", email: true, optional: false },
  "result.reminder": { label: "Erinnerung: Ergebnis bestätigen", email: true, optional: false },
  "result.disputed": { label: "Ergebnis strittig", email: true, optional: false },
  "result.final": { label: "Endergebnis", email: false, optional: true },
  "admin.task": { label: "Neue Aufgabe für Admins", email: false, optional: true },
  payment: { label: "Zahlungen", email: true, optional: false },
  system: { label: "Wichtige Hinweise", email: true, optional: false },
  // Sicherheitsrelevante Hinweise an Admins (z. B. Notschalter Kartenzahlung): NICHT abschaltbar, nur In-App (E-Mail erst mit dem Mail-Dienst, FEHLT-NOCH)
  // NUR an Admins versenden: die Zustellung (notifyUsers) prueft den Empfaenger nicht, und der Typ umgeht die Praeferenzen. Empfaengerliste immer aus bookingStaffIds/platformAdminIds bilden.
  "system.critical": { label: "Kritische Hinweise für Admins", email: false, optional: false },
};

export function isOptionalType(type: string): boolean {
  return NOTIFICATION_TYPES[type as NotificationType]?.optional ?? true;
}

export function emailsFor(type: string): boolean {
  return NOTIFICATION_TYPES[type as NotificationType]?.email ?? false;
}
