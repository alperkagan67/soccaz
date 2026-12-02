"use client";

import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { setBannedAction, setProBadgeAction, setRoleAction } from "@/server/admin-actions";
import { ASSIGNABLE_ROLES, ROLE_LABEL, type Role } from "@/lib/roles";

type Result = { error?: string } | undefined;

export function UserActions({ userId, role, banned, pro, isSelf, canSetRole = false }: { userId: string; role: Role; banned: boolean; pro: boolean; isSelf: boolean; /** nur Admin 1 vergibt Rollen (Vertrag 009) */ canSetRole?: boolean }) {
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Result>) => {
    setError(undefined);
    start(async () => setError((await fn())?.error));
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <label className="sr-only" htmlFor={`role-${userId}`}>Rolle</label>
      <select
        id={`role-${userId}`}
        className="field !min-h-9 !w-auto"
        defaultValue={role}
        disabled={pending || isSelf || !canSetRole}
        onChange={(e) => run(() => setRoleAction(userId, e.target.value))}
      >
        {ASSIGNABLE_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
      </select>
      <button className="btn btn-ghost !min-h-9" disabled={pending} onClick={() => run(() => setProBadgeAction(userId, !pro))}>
        {pro ? "Profi-Badge entziehen" : "Profi-Badge geben"}
      </button>
      {!isSelf && (
        // Sperren und Aufheben mit Pflicht-Grund (Vertrag 009 AC-8); die Prüfung liegt im Server. Wortlaut ohne "gesperrt": das Wort ist das Kennzeichen der Karte
        <ConfirmDialog
          trigger={{ label: banned ? "Entsperren" : "Sperren", variant: banned ? "secondary" : "danger", size: "sm" }}
          title={banned ? "Sperre aufheben?" : "Nutzer sperren?"}
          body={banned ? "Die Person kann sich danach wieder anmelden und alles nutzen." : "Die Person kommt danach nicht mehr in angemeldete Bereiche."}
          confirmLabel={banned ? "Sperre aufheben" : "Nutzer jetzt sperren"}
          danger={!banned}
          field={{ label: "Grund (wird protokolliert)", minLength: 3, maxLength: 200 }}
          onConfirmAction={({ value }) => setBannedAction(userId, !banned, value)}
        />
      )}
      {error && <p className="error w-full" role="alert">{error}</p>}
    </div>
  );
}
