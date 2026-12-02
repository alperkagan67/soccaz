import { connection } from "next/server";
import { pushEingerichtet } from "@/lib/push-eingerichtet";
import { InstallHint } from "./InstallHint";

/** Reicht zur Laufzeit durch, ob Web-Push eingerichtet ist (beim Build sind die Schlüssel nicht gesetzt). */
export async function InstallHintMitStand() {
  await connection();
  return <InstallHint push={pushEingerichtet()} />;
}
