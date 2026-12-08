'use client';

import { useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';
import { buildWhatsAppLink } from '@/lib/whatsapp';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import type { Announcement, Customer, Session } from '@/types/database';

type Audience = 'all' | 'active_30d' | 'high_spenders';

const AUDIENCES: { value: Audience; label: string; hint: string }[] = [
  {
    value: 'all',
    label: 'All customers',
    hint: 'Every phone number on file',
  },
  {
    value: 'active_30d',
    label: 'Active last 30 days',
    hint: 'Played a session in the last month',
  },
  {
    value: 'high_spenders',
    label: 'High spenders',
    hint: '₹500 or more of completed sessions',
  },
];

const HIGH_SPENDER_THRESHOLD = 500;

interface AnnouncementComposerProps {
  initialAnnouncements: Announcement[];
  customers: Pick<Customer, 'phone' | 'name'>[];
  sessions: Pick<Session, 'customer_phone' | 'started_at' | 'status' | 'final_total'>[];
  cafeName: string;
}

export function AnnouncementComposer({
  initialAnnouncements,
  customers,
  sessions,
  cafeName,
}: AnnouncementComposerProps) {
  const supabase = useMemo(() => createClient(), []);
  const [announcements, setAnnouncements] =
    useState<Announcement[]>(initialAnnouncements);
  const [audience, setAudience] = useState<Audience>('all');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<Set<string>>(new Set());
  // Captured once so the 30-day window is stable across renders.
  const [nowMs] = useState(() => Date.now());
  const [queue, setQueue] = useState<{
    title: string;
    message: string;
    recipients: { phone: string; name: string | null }[];
  } | null>(null);

  const spendByPhone = useMemo(() => {
    const map = new Map<string, number>();
    for (const session of sessions) {
      if (session.status !== 'completed') continue;
      map.set(
        session.customer_phone,
        (map.get(session.customer_phone) ?? 0) + Number(session.final_total || 0)
      );
    }
    return map;
  }, [sessions]);

  const recipients = useMemo(() => {
    if (audience === 'all') return customers;
    if (audience === 'active_30d') {
      const cutoff = nowMs - 30 * 24 * 60 * 60 * 1000;
      const recent = new Set(
        sessions
          .filter((s) => new Date(s.started_at).getTime() >= cutoff)
          .map((s) => s.customer_phone)
      );
      return customers.filter((c) => recent.has(c.phone));
    }
    return customers.filter(
      (c) => (spendByPhone.get(c.phone) ?? 0) >= HIGH_SPENDER_THRESHOLD
    );
  }, [audience, customers, sessions, spendByPhone, nowMs]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!title.trim() || !message.trim()) {
      setError('Add a title and a message.');
      return;
    }

    setBusy(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const { data: created, error: insertError } = await supabase
        .from('announcements')
        .insert({
          title: title.trim(),
          message_body: message.trim(),
          audience_filter: audience,
          recipient_count: recipients.length,
          created_by: userData.user?.id ?? null,
        })
        .select('*')
        .single();
      if (insertError) throw new Error(insertError.message);

      if (created) {
        setAnnouncements((prev) => [created as Announcement, ...prev]);
        // Freeze the audience and wording at save time, so editing the form
        // afterwards cannot send a different message to a different list.
        setQueue({
          title: title.trim(),
          message: message.trim(),
          recipients: recipients.map((c) => ({ phone: c.phone, name: c.name })),
        });
      }
      setSentTo(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the announcement.');
    } finally {
      setBusy(false);
    }
  }

  function renderMessage(template: string, name: string | null): string {
    const personal = template.replace(/\{name\}/gi, name || 'there');
    return `${personal}\n\n— ${cafeName}`;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
        <h1 className="text-lg font-medium tracking-tight text-zinc-100">
          Announcements
        </h1>
        <p className="text-[11px] text-zinc-500">
          Compose once, then send from your own WhatsApp — no API key needed
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-3 rounded-xl border border-[#1e1e22] bg-[#0b0b0d] p-4"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="a-title">Title</Label>
            <Input
              id="a-title"
              placeholder="Weekend tournament"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="a-audience">Audience</Label>
            <Select
              id="a-audience"
              value={audience}
              onChange={(e) => setAudience(e.target.value as Audience)}
            >
              {AUDIENCES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label} · {option.hint}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="a-message">Message</Label>
          <Textarea
            id="a-message"
            placeholder="Hey {name}, GTA 6 night this Saturday — 2 hours for ₹299."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="min-h-[96px]"
          />
          <p className="text-[10px] text-zinc-600">
            Use <code className="text-zinc-400">{'{name}'}</code> and it is replaced
            per customer. Signed off as {cafeName}.
          </p>
        </div>

        {error && (
          <p className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] text-zinc-500">
            <span className="tabular-nums text-zinc-300">{recipients.length}</span>{' '}
            recipient{recipients.length === 1 ? '' : 's'}
          </span>
          <Button type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save & build send queue'}
          </Button>
        </div>
      </form>

      {queue && (
        <div className="rounded-xl border border-[#1e1e22] bg-[#0b0b0d]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1e1e22] px-4 py-2">
            <span className="text-[10px] uppercase tracking-[0.14em] text-zinc-600">
              Send queue · {queue.title}
            </span>
            <span className="text-[11px] text-zinc-500 tabular-nums">
              {sentTo.size}/{queue.recipients.length} sent
            </span>
          </div>
          {queue.recipients.length === 0 ? (
            <p className="px-4 py-6 text-[12px] text-zinc-600">
              Nobody matches this audience yet.
            </p>
          ) : (
            <div className="max-h-96 overflow-y-auto">
              {queue.recipients.map((customer) => {
                const done = sentTo.has(customer.phone);
                return (
                  <div
                    key={customer.phone}
                    className="flex items-center justify-between gap-3 border-b border-[#1e1e22] px-4 py-2 last:border-0"
                  >
                    <span className="min-w-0">
                      <span className="block text-[12px] text-zinc-200 truncate">
                        {customer.name || 'Guest'}
                      </span>
                      <span className="block font-mono text-[10px] tabular-nums text-zinc-600">
                        {customer.phone}
                      </span>
                    </span>
                    <a
                      href={buildWhatsAppLink(
                        customer.phone,
                        renderMessage(queue.message, customer.name)
                      )}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() =>
                        setSentTo((prev) => new Set(prev).add(customer.phone))
                      }
                      className={cn(
                        'text-[11px]',
                        done
                          ? 'text-emerald-300'
                          : 'text-zinc-500 hover:text-emerald-300'
                      )}
                    >
                      {done ? 'Sent' : 'Send'}
                    </a>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="rounded-xl border border-[#1e1e22] bg-[#0b0b0d]">
        <div className="border-b border-[#1e1e22] px-4 py-2 text-[10px] uppercase tracking-[0.14em] text-zinc-600">
          History
        </div>
        {announcements.length === 0 ? (
          <p className="px-4 py-6 text-[12px] text-zinc-600">
            Nothing sent yet.
          </p>
        ) : (
          announcements.slice(0, 10).map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1e1e22] px-4 py-2 last:border-0"
            >
              <span className="min-w-0">
                <span className="block text-[12px] text-zinc-200 truncate">
                  {item.title}
                </span>
                <span className="block text-[10px] text-zinc-600">
                  {new Date(item.sent_at).toLocaleString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  · {item.audience_filter}
                </span>
              </span>
              <span className="text-[11px] tabular-nums text-zinc-500">
                {item.recipient_count} recipients
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
