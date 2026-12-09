import { Gamepad2 } from "lucide-react";
import { isDemoMode } from "@/lib/data";
import { APP_NAME } from "@/lib/constants";
import { LoginForm } from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const demo = isDemoMode();

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div className="grid-floor pointer-events-none absolute inset-0 opacity-40" />
      <div className="pointer-events-none absolute -top-40 left-1/2 h-80 w-[42rem] -translate-x-1/2 rounded-full bg-emerald-500/10 blur-3xl" />

      <div className="relative z-10 w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10">
            <Gamepad2 className="h-6 w-6 text-emerald-400" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {APP_NAME}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Counter operations &amp; owner control room
          </p>
        </div>

        <div className="panel p-6 shadow-2xl">
          <LoginForm demo={demo} next={next ?? "/"} />
        </div>

        <p className="mt-6 text-center text-[11px] leading-relaxed text-zinc-600">
          {demo
            ? "Demo mode — no Supabase credentials found, so data is held in memory on this machine."
            : "Access is restricted to active staff accounts. Sessions are audited."}
        </p>
      </div>
    </main>
  );
}
