import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET() {
  try {
    const supabase = createAdminClient();
    const { error } = await supabase
      .from('cafe_settings')
      .select('id')
      .eq('id', 1)
      .single();
    if (error) {
      // Do not return database error text to unauthenticated callers.
      console.error('health check: database error', error.message);
      return NextResponse.json({ status: 'degraded', db: 'error' }, { status: 503 });
    }
    return NextResponse.json({ status: 'ok', db: 'ok' });
  } catch (err) {
    console.error(
      'health check: unexpected error',
      err instanceof Error ? err.message : 'unknown'
    );
    return NextResponse.json({ status: 'error' }, { status: 500 });
  }
}
