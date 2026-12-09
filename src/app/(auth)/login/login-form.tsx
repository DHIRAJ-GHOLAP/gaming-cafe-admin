"use client";

import { useActionState } from "react";
import { KeyRound, Loader2, ShieldCheck, UserCog } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { signIn, type AuthState } from "./actions";

export function LoginForm({ demo, next }: { demo: boolean; next: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(signIn, {});

  if (demo) {
    return (
      <div className="space-y-4">
        <div className="rounded-md border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
          Local demo mode. Sign in as either role to review role gating — the
          same actions are RLS-locked once Supabase keys are added.
        </div>

        <form action={action} className="space-y-2">
          <input type="hidden" name="demo_role" value="owner" />
          <input type="hidden" name="next" value={next} />
          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
            Sign in as Owner
          </Button>
        </form>

        <form action={action} className="space-y-2">
          <input type="hidden" name="demo_role" value="sub_admin" />
          <input type="hidden" name="next" value={next} />
          <Button type="submit" variant="secondary" size="lg" className="w-full" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <UserCog />}
            Sign in as Sub-Admin
          </Button>
        </form>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <Field label="Email">
        <Input name="email" type="email" autoComplete="email" required placeholder="you@cafe.com" />
      </Field>
      <Field label="Password">
        <Input name="password" type="password" autoComplete="current-password" required placeholder="••••••••" />
      </Field>

      {state.error ? (
        <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {state.error}
        </p>
      ) : null}

      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : <KeyRound />}
        Sign in
      </Button>
    </form>
  );
}
