'use client';

import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { Input, Select } from '@/components/ui/input';
import type { AuditLog } from '@/types/database';

interface AuditLogViewerProps {
  logs: AuditLog[];
  actors: { id: string; full_name: string }[];
}

export function AuditLogViewer({ logs, actors }: AuditLogViewerProps) {
  const [query, setQuery] = useState('');
  const [tableFilter, setTableFilter] = useState('all');
  const [expanded, setExpanded] = useState<string | null>(null);

  const actorNames = useMemo(
    () => new Map(actors.map((actor) => [actor.id, actor.full_name])),
    [actors]
  );

  const tables = useMemo(
    () => Array.from(new Set(logs.map((log) => log.entity_table))).sort(),
    [logs]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((log) => {
      if (tableFilter !== 'all' && log.entity_table !== tableFilter) return false;
      if (!q) return true;
      const actor = actorNames.get(log.actor_id ?? '') ?? '';
      return (
        log.action.toLowerCase().includes(q) ||
        log.entity_id.toLowerCase().includes(q) ||
        actor.toLowerCase().includes(q) ||
        JSON.stringify(log.new_value ?? {})
          .toLowerCase()
          .includes(q)
      );
    });
  }, [logs, query, tableFilter, actorNames]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
          <h1 className="text-lg font-medium tracking-tight text-zinc-100">
            Audit log
          </h1>
          <p className="text-[11px] text-zinc-500">
            <span className="tabular-nums text-zinc-300">{logs.length}</span>{' '}
            entries · immutable
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={tableFilter}
            onChange={(e) => setTableFilter(e.target.value)}
            className="w-40"
          >
            <option value="all">All tables</option>
            {tables.map((table) => (
              <option key={table} value={table}>
                {table}
              </option>
            ))}
          </Select>
          <Input
            placeholder="Filter action, actor, id"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full sm:w-56"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#1e1e22] p-12 text-center text-sm text-zinc-500">
          {logs.length === 0
            ? 'No audit entries yet. Discounts, checkouts and booking changes land here.'
            : 'No entry matches that filter.'}
        </div>
      ) : (
        <div className="rounded-xl border border-[#1e1e22] bg-[#0b0b0d]">
          {filtered.map((log) => {
            const isOpen = expanded === log.id;
            return (
              <div
                key={log.id}
                className="border-b border-[#1e1e22] last:border-0"
              >
                <button
                  type="button"
                  onClick={() => setExpanded(isOpen ? null : log.id)}
                  className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors hover:bg-[#101013] cursor-pointer"
                >
                  <span className="min-w-0">
                    <span className="block font-mono text-[12px] text-zinc-200">
                      {log.action}
                    </span>
                    <span className="block text-[10px] text-zinc-600">
                      by {actorNames.get(log.actor_id ?? '') ?? 'system'} ·{' '}
                      {log.entity_table} · {log.entity_id.slice(0, 8)}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'font-mono text-[10px] tabular-nums',
                      'text-zinc-600'
                    )}
                  >
                    {new Date(log.created_at).toLocaleString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </button>

                {isOpen && (
                  <div className="grid gap-2 border-t border-[#1e1e22] px-4 py-3 sm:grid-cols-2">
                    <div>
                      <p className="mb-1 text-[10px] uppercase tracking-[0.14em] text-zinc-600">
                        Before
                      </p>
                      <pre className="overflow-x-auto rounded-md border border-[#1e1e22] bg-[#09090b] p-2 text-[10px] leading-relaxed text-zinc-400">
{JSON.stringify(log.old_value ?? null, null, 2)}
                      </pre>
                    </div>
                    <div>
                      <p className="mb-1 text-[10px] uppercase tracking-[0.14em] text-zinc-600">
                        After
                      </p>
                      <pre className="overflow-x-auto rounded-md border border-[#1e1e22] bg-[#09090b] p-2 text-[10px] leading-relaxed text-zinc-400">
{JSON.stringify(log.new_value ?? null, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
