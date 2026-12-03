"use client";

import "./admin-look.css";
import Link from "next/link";
import { usePathname } from "next/navigation";

// L9 Admin im neuen Look (Schalter look_start_enabled, Standard AUS): Navigation des Admin-Bereichs. Die Rechteprüfung passiert im Server-Layout (canUser): hierher kommen nur die erlaubten Punkte.
// Ab 1024 px steht sie als Seitenleiste (einfache Liste), darunter als umbrechende Leiste wie bisher (admin-look.css). Der aktive Punkt trägt aria-current="page".

export type AdminNavPunkt = { href: string; label: string; zaehler?: { n: number; testId: string; sr?: string } };

function aktiv(pfad: string, href: string): boolean {
  if (href === "/admin") return pfad === "/admin";
  return pfad === href || pfad.startsWith(`${href}/`);
}

export function AdminNav({ punkte }: { punkte: AdminNavPunkt[] }) {
  const pfad = usePathname() ?? "";
  return (
    <nav aria-label="Admin-Bereich" className="lk-admin-nav">
      {punkte.map((p) => (
        <Link key={p.href} href={p.href} className="lk-admin-link" aria-current={aktiv(pfad, p.href) ? "page" : undefined}>
          {p.label}
          {p.zaehler && p.zaehler.n > 0 ? (
            <span className="lk-admin-zaehler" data-testid={p.zaehler.testId}>
              {p.zaehler.n}
              {p.zaehler.sr ? <span className="sr-only"> {p.zaehler.sr}</span> : null}
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}
