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
      return NextResponse.json(
        { status: 'degraded', db: 'error', message: error.message },
        { status: 503 }
      );
    }
    return NextResponse.json({ status: 'ok', db: 'ok' });
  } catch (err) {
    return NextResponse.json(
      { status: 'error', message: err instanceof Error ? err.message : 'unknown' },
      { status: 500 }
    );
  }
}
