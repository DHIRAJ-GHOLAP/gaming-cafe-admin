import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimit } from '@/lib/rate-limit';

const schema = z.object({
  token: z.string().min(8),
  sessionId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(500).nullable().optional(),
});

export async function POST(request: Request) {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const ip = forwarded.split(',')[0].trim() || request.headers.get('cf-connecting-ip') || 'unknown';
  const rl = checkRateLimit(`custfb:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input' }, { status: 400 });
  }
  const { token, sessionId, rating, comment } = parsed.data;

  const admin = createAdminClient();

  const { data: customer } = await admin
    .from('customers')
    .select('phone')
    .eq('public_token', token)
    .maybeSingle<{ phone: string }>();
  if (!customer) {
    return NextResponse.json({ error: 'Invalid link.' }, { status: 404 });
  }

  const { data: session } = await admin
    .from('sessions')
    .select('id, customer_phone')
    .eq('id', sessionId)
    .maybeSingle<{ id: string; customer_phone: string }>();
  if (!session || session.customer_phone !== customer.phone) {
    return NextResponse.json({ error: 'Receipt not found.' }, { status: 404 });
  }

  // Update an existing rating if present, otherwise insert.
  const { data: existing } = await admin
    .from('feedback')
    .select('id')
    .eq('session_id', sessionId)
    .maybeSingle<{ id: string }>();

  if (existing) {
    const { error } = await admin
      .from('feedback')
      .update({ rating, comment: comment ?? null })
      .eq('id', existing.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  } else {
    const { error } = await admin
      .from('feedback')
      .insert({ session_id: sessionId, customer_phone: customer.phone, rating, comment: comment ?? null });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}