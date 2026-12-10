'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Gamepad2, Lock, Mail, AlertCircle, Terminal } from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export function LoginForm({ denied }: { denied: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const configured = isSupabaseConfigured();

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!configured) {
      setError(
        'Supabase environment variables are not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local.'
      );
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const identifier = email.trim();
      let loginEmail = identifier;

      if (!identifier.includes('@')) {
        // Resolve username -> email via server.
        const res = await fetch('/api/auth/resolve-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.email) {
          setError(json?.error || 'Unknown username');
          setLoading(false);
          return;
        }
        loginEmail = json.email;
      }

      const { error: authError } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password,
      });

      if (authError) {
        setError(authError.message);
        setLoading(false);
        return;
      }

      router.push('/');
      router.refresh();
    } catch {
      setError('Unexpected error signing in. Please try again.');
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#09090B] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="h-12 w-12 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
            <Gamepad2 className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            MULTIVERSE
          </h1>
          <p className="text-xs uppercase tracking-[0.2em] text-zinc-400">
            Floor Operations &amp; Admin Terminal
          </p>
        </div>

        {!configured && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
            <Terminal className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-300">Setup Required</p>
              <p className="mt-0.5 text-amber-200/80">
                Copy <code className="text-amber-100">.env.example</code> to{' '}
                <code className="text-amber-100">.env.local</code>, add your Supabase
                keys, and run{' '}
                <code className="text-amber-100">supabase/migrations/001_initial_schema.sql</code>.
              </p>
            </div>
          </div>
        )}

        {denied && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200">
            <p className="font-semibold text-rose-300">No floor access</p>
            <p className="mt-0.5 text-rose-200/80">
              This account has no active staff profile. Ask the owner to re-enable
              it, or sign in with another account.
            </p>
          </div>
        )}

        <Card className="border-zinc-800 bg-[#111114]">
          <CardHeader className="border-b border-zinc-800/80 pb-4">
            <CardTitle className="text-sm uppercase tracking-wider text-zinc-300">
              Staff Sign In
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-5">
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="email">Email or Username</Label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-zinc-500 absolute left-3 top-2.5" />
                  <Input
                    id="email"
                    type="text"
                    required
                    placeholder="owner@gamingcafe.in or vidhi"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-9"
                    autoComplete="username"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-zinc-500 absolute left-3 top-2.5" />
                  <Input
                    id="password"
                    type="password"
                    required
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-9"
                    autoComplete="current-password"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300 flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <Button type="submit" className="w-full h-10" disabled={loading}>
                {loading ? 'Authenticating...' : 'Access Floor Command'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-zinc-500">
          Role-gated access enforced via Supabase Auth &amp; Row Level Security
        </p>
      </div>
    </div>
  );
}
