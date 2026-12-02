"use client";

import { joinTeamAction } from "@/server/actions";
import { SubmitButton } from "@/components/FormBits";
import { useFormAction } from "@/components/useFormAction";

export function JoinForm({ token, knopfClassName, fehlerClassName = "error" }: { token: string; knopfClassName?: string; fehlerClassName?: string }) {
  const { state, pending, onSubmit, formAction } = useFormAction(joinTeamAction.bind(null, token));
  return (
    <form action={formAction} onSubmit={onSubmit} className="space-y-3">
      <SubmitButton pending={pending} className={knopfClassName}>Team beitreten</SubmitButton>
      {state?.error && <p className={fehlerClassName} role="alert">{state.error}</p>}
    </form>
  );
}
