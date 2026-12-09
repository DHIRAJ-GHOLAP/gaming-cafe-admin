import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimit } from '@/lib/rate-limit';
import type { Profile } from '@/types/database';

const sendSchema = z.object({
  phone: z.string().min(10),
  message: z.string().min(1).max(4096),
});

async function requireOwner() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single<Profile>();
  if (!profile || !profile.is_active || profile.role !== 'owner') return null;
  return { profile, supabase };
}

export async function POST(request: Request) {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const ip =
    forwarded.split(',')[0].trim() ||
    request.headers.get('cf-connecting-ip') ||
    'unknown';
  const rl = checkRateLimit(`whatsapp:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Try again later.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const owner = await requireOwner();
  if (!owner) {
    return NextResponse.json({ error: 'Forbidden: Owner only' }, { status: 403 });
  }
  const { supabase } = owner;

  // Credentials saved in Settings win; env vars are the fallback.
  const { data: saved } = await supabase
    .from('whatsapp_credentials')
    .select('phone_number_id, access_token')
    .eq('id', 1)
    .maybeSingle<{ phone_number_id: string | null; access_token: string | null }>();

  const token = saved?.access_token?.trim() || process.env.WHATSAPP_TOKEN;
  const phoneId = saved?.phone_number_id?.trim() || process.env.WHATSAPP_PHONE_ID;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  const parsed = sendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid input' },
      { status: 400 }
    );
  }

  const { phone, message } = parsed.data;
  const to = phone.replace(/\D/g, '');
  const finalTo = to.length === 10 ? `91${to}` : to;

  // Fallback mode: no Meta credentials configured.
  if (!token || !phoneId) {
    return NextResponse.json({ sent: false, fallback: true });
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/v20.0/${phoneId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: finalTo,
          type: 'text',
          text: { body: message },
        }),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return NextResponse.json(
        { sent: false, error: data?.error?.message || 'Send failed' },
        { status: 502 }
      );
    }
    return NextResponse.json({ sent: true, messageId: data?.messages?.[0]?.id });
  } catch (err) {
    return NextResponse.json(
      { sent: false, error: err instanceof Error ? err.message : 'Send failed' },
      { status: 502 }
    );
  }
}
