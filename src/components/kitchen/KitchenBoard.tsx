'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, ChefHat, RefreshCw, UtensilsCrossed } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import type { FoodOrderStatus, StaffRole } from '@/types/database';

export interface KitchenOrder {
  id: string;
  sessionId: string;
  tableLabel: string;
  customerName: string | null;
  customerPhone: string;
  itemName: string;
  qty: number;
  status: 'pending' | 'ready';
  createdAt: string;
  readyAt: string | null;
}

interface KitchenBoardProps {
  orders: KitchenOrder[];
  role: StaffRole;
  profileId: string;
  staffName: string;
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function minutesSince(iso: string, nowMs: number) {
  return Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 60_000));
}

export function KitchenBoard({
  orders,
  role,
  profileId,
  staffName,
}: KitchenBoardProps) {
  const router = useRouter();
  const supabase = createClient();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const canCook = role === 'owner' || role === 'admin' || role === 'kitchen';
  const canServe = role !== 'kitchen';

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const channel = supabase
      .channel('kitchen-orders')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'session_food_orders' },
        () => router.refresh()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, router]);

  async function mark(order: KitchenOrder, next: FoodOrderStatus) {
    setBusyId(order.id);
    setError(null);
    const now = new Date().toISOString();
    const patch =
      next === 'ready'
        ? { status: 'ready', ready_at: now, ready_by: profileId }
        : { status: 'delivered', delivered_at: now, delivered_by: profileId };

    const { error: updateError } = await supabase
      .from('session_food_orders')
      .update(patch)
      .eq('id', order.id);

    if (updateError) {
      setError(
        /column|schema/i.test(updateError.message)
          ? 'Run migration 013_kitchen_role_and_order_status.sql first.'
          : updateError.message
      );
      setBusyId(null);
      return;
    }

    await supabase.from('audit_logs').insert({
      actor_id: profileId,
      action: next === 'ready' ? 'food_order.ready' : 'food_order.delivered',
      entity_table: 'session_food_orders',
      entity_id: order.id,
      old_value: { status: order.status },
      new_value: { status: next, by: staffName },
    });

    setBusyId(null);
    router.refresh();
  }

  const pending = orders.filter((o) => o.status === 'pending');
  const ready = orders.filter((o) => o.status === 'ready');

  // Group pending orders by table, so the chef sees one ticket per session.
  const pendingBySession = new Map<string, KitchenOrder[]>();
  for (const order of pending) {
    const list = pendingBySession.get(order.sessionId) ?? [];
    list.push(order);
    pendingBySession.set(order.sessionId, list);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">Kitchen</h1>
          <p className="text-sm text-zinc-400">
            {canCook
              ? 'Orders from the tables. Tick each item when it is ready.'
              : 'Orders the kitchen has finished. Give them to the table.'}
          </p>
        </div>
        <Button type="button" variant="outline" onClick={() => router.refresh()}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {error && (
        <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </p>
      )}

      {canCook && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm uppercase tracking-wider text-zinc-300">
              <ChefHat className="h-4 w-4 text-amber-400" /> To cook ({pending.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {pendingBySession.size === 0 && (
              <p className="text-sm text-zinc-500">No new orders right now.</p>
            )}
            {[...pendingBySession.entries()].map(([sessionId, items]) => {
              const first = items[0];
              return (
                <div
                  key={sessionId}
                  className="rounded-lg border border-zinc-800 bg-[#09090B] p-3"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-zinc-800 pb-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-zinc-100">
                        {first.tableLabel}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {first.customerName || 'Guest'} · {first.customerPhone}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-500">
                      {formatTime(first.createdAt)} ·{' '}
                      {minutesSince(first.createdAt, nowMs)}m
                    </span>
                  </div>
                  <ul className="mt-2 space-y-2">
                    {items.map((order) => (
                      <li
                        key={order.id}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="text-sm text-zinc-200">
                          {order.itemName}
                          {order.qty > 1 && (
                            <span className="ml-1 font-mono text-[11px] tabular-nums text-zinc-400">
                              ×{order.qty}
                            </span>
                          )}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyId === order.id}
                          onClick={() => mark(order, 'ready')}
                        >
                          <Check className="h-3.5 w-3.5" />{' '}
                          {busyId === order.id ? 'Saving...' : 'Done'}
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {canServe && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm uppercase tracking-wider text-zinc-300">
              <UtensilsCrossed className="h-4 w-4 text-emerald-400" /> Ready to serve
              ({ready.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {ready.length === 0 && (
              <p className="text-sm text-zinc-500">No order is waiting to be served.</p>
            )}
            {ready.map((order) => (
              <div
                key={order.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-[#09090B] p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm text-zinc-100">
                    {order.itemName}
                    {order.qty > 1 && (
                      <span className="ml-1 font-mono text-[11px] tabular-nums text-zinc-400">
                        ×{order.qty}
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {order.tableLabel} · {order.customerName || 'Guest'}
                    {order.readyAt ? ` · ready ${formatTime(order.readyAt)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="emerald">Ready</Badge>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyId === order.id}
                    onClick={() => mark(order, 'delivered')}
                  >
                    {busyId === order.id ? 'Saving...' : 'Delivered'}
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {!canCook && !canServe && (
        <p className="text-sm text-zinc-500">
          Your account has no kitchen or serving access.
        </p>
      )}
    </div>
  );
}
