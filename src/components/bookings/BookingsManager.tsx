'use client';

import { useMemo, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { cn, formatCurrency, parseLocalDateTime } from '@/lib/utils';
import { buildWhatsAppLink, formatSlotDate, formatSlotTime } from '@/lib/whatsapp';
import { matchCustomerByPhone } from '@/lib/customers';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import type { Booking, Customer, PaymentSplit, Station } from '@/types/database';

const DURATIONS = [30, 60, 90, 120];

const STATUS_STYLES: Record<
  Booking['status'],
  { label: string; className: string }
> = {
  confirmed: { label: 'Confirmed', className: 'text-sky-300' },
  checked_in: { label: 'Checked in', className: 'text-emerald-300' },
  completed: { label: 'Completed', className: 'text-zinc-400' },
  cancelled: { label: 'Cancelled', className: 'text-rose-300' },
  no_show: { label: 'No show', className: 'text-amber-300' },
};

interface BookingsManagerProps {
  initialBookings: Booking[];
  stations: Pick<Station, 'id' | 'name' | 'slot_number' | 'is_active'>[];
  customers: Pick<Customer, 'phone' | 'name'>[];
  defaultReminder: string;
  cafeName: string;
  currencySymbol?: string;
  todayDate: string;
  whatsappCloudEnabled?: boolean;
}

export function BookingsManager({
  initialBookings,
  stations,
  customers,
  defaultReminder,
  cafeName,
  currencySymbol = '₹',
  todayDate,
  whatsappCloudEnabled = false,
}: BookingsManagerProps) {
  const supabase = useMemo(() => createClient(), []);
  const [bookings, setBookings] = useState<Booking[]>(initialBookings);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [stationId, setStationId] = useState(
    stations.find((s) => s.is_active)?.id ?? ''
  );
  const [date, setDate] = useState(todayDate);
  const [time, setTime] = useState('');
  const [duration, setDuration] = useState(60);
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [reminder, setReminder] = useState(defaultReminder);
  const [notes, setNotes] = useState('');
  const [advanceAmount, setAdvanceAmount] = useState('');
  const [advanceMode, setAdvanceMode] = useState<PaymentSplit['mode']>('cash');
  const [advanceEdit, setAdvanceEdit] = useState<{
    id: string;
    amount: string;
    mode: PaymentSplit['mode'];
  } | null>(null);

  const stationNames = useMemo(
    () => new Map(stations.map((s) => [s.id, s.name])),
    [stations]
  );
  const [customerNames, setCustomerNames] = useState(
    () => new Map(customers.map((c) => [c.phone, c.name]))
  );
  // Name filled by the phone lookup, so typing a new phone can replace it.
  const autoNameRef = useRef('');

  const active = useMemo(
    () =>
      bookings
        .filter((b) => b.status === 'confirmed' || b.status === 'checked_in')
        .sort(
          (a, b) =>
            new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
        ),
    [bookings]
  );

  const past = useMemo(
    () =>
      bookings
        .filter((b) => b.status !== 'confirmed' && b.status !== 'checked_in')
        .sort(
          (a, b) =>
            new Date(b.start_time).getTime() - new Date(a.start_time).getTime()
        )
        .slice(0, 20),
    [bookings]
  );

  function reminderMessage(booking: Booking): string {
    const stationName = stationNames.get(booking.station_id) ?? 'Station';
    return [
      booking.custom_reminder || defaultReminder,
      '',
      `${stationName} · ${formatSlotDate(booking.start_time)} ${formatSlotTime(
        booking.start_time
      )}`,
      `— ${cafeName}`,
    ].join('\n');
  }

  function reminderLink(booking: Booking): string {
    return buildWhatsAppLink(booking.customer_phone, reminderMessage(booking));
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      setError('Enter a 10-digit phone number.');
      return;
    }
    if (!stationId) {
      setError('Pick a station.');
      return;
    }
    if (!time) {
      setError('Pick a start time.');
      return;
    }

    // Safari cannot parse "YYYY-MM-DDTHH:MM", so read the parts by hand.
    const startDate = parseLocalDateTime(date, time);
    if (!startDate) {
      setError('That date and time could not be read.');
      return;
    }
    const startMs = startDate.getTime();
    const endMs = startMs + duration * 60_000;
    if (startMs < Date.now() - 60_000) {
      setError('Pick a start time in the future.');
      return;
    }

    setBusy(true);
    try {
      const { data: conflicts, error: conflictError } = await supabase
        .from('bookings')
        .select('id, start_time, end_time, customer_phone')
        .eq('station_id', stationId)
        .in('status', ['confirmed', 'checked_in'])
        .lt('start_time', new Date(endMs).toISOString())
        .gt('end_time', new Date(startMs).toISOString());
      if (conflictError) throw new Error(conflictError.message);
      if (conflicts && conflicts.length > 0) {
        throw new Error(
          `That slot overlaps a booking at ${formatSlotTime(
            conflicts[0].start_time
          )}.`
        );
      }

      const { error: customerError } = await supabase
        .from('customers')
        .upsert(
          { phone: cleanPhone, ...(name.trim() ? { name: name.trim() } : {}) },
          { onConflict: 'phone' }
        );
      if (customerError) throw new Error(customerError.message);

      const advance = Math.max(0, Math.round(Number(advanceAmount) || 0));
      const { data: created, error: insertError } = await supabase
        .from('bookings')
        .insert({
          station_id: stationId,
          customer_phone: cleanPhone,
          start_time: new Date(startMs).toISOString(),
          end_time: new Date(endMs).toISOString(),
          custom_reminder: reminder.trim() || null,
          notes: notes.trim() || null,
          status: 'confirmed',
          // Only send these columns once an advance is taken, so a database
          // without migration 019 still saves normal bookings.
          ...(advance > 0
            ? {
                advance_amount: advance,
                advance_mode: advanceMode,
                advance_paid_at: new Date().toISOString(),
              }
            : {}),
        })
        .select('*')
        .single();
      if (insertError) throw new Error(insertError.message);

      const { data: userData } = await supabase.auth.getUser();

      if (created) {
        setBookings((prev) => [...prev, created as Booking]);
      }
      await supabase.from('audit_logs').insert({
        actor_id: userData.user?.id ?? null,
        action: 'booking.create',
        entity_table: 'bookings',
        entity_id: (created as Booking).id,
        old_value: null,
        new_value: {
          station_id: stationId,
          start_time: new Date(startMs).toISOString(),
          end_time: new Date(endMs).toISOString(),
          customer_phone: cleanPhone,
        },
      });

      setCustomerNames((prev) =>
        new Map(prev).set(cleanPhone, name.trim() || prev.get(cleanPhone) || null)
      );
      setNotice('Booking saved.');
      setTime('');
      setNotes('');
      setPhone('');
      setName('');
      setAdvanceAmount('');
      setAdvanceMode('cash');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the booking.');
    } finally {
      setBusy(false);
    }
  }

  async function updateBooking(
    booking: Booking,
    patch: Partial<Booking>,
    action: string
  ) {
    setBusy(true);
    setError(null);
    try {
      const { data, error: updateError } = await supabase
        .from('bookings')
        .update(patch)
        .eq('id', booking.id)
        .select('*')
        .single();
      if (updateError) throw new Error(updateError.message);
      if (data) {
        setBookings((prev) =>
          prev.map((b) => (b.id === booking.id ? (data as Booking) : b))
        );
      }
      const { data: userData } = await supabase.auth.getUser();
      await supabase.from('audit_logs').insert({
        actor_id: userData.user?.id ?? null,
        action,
        entity_table: 'bookings',
        entity_id: booking.id,
        old_value: { status: booking.status },
        new_value: { status: patch.status ?? booking.status },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the booking.');
    } finally {
      setBusy(false);
    }
  }

  async function saveAdvance(
    booking: Booking,
    amount: number,
    mode: PaymentSplit['mode']
  ) {
    await updateBooking(
      booking,
      {
        advance_amount: amount,
        advance_mode: amount > 0 ? mode : null,
        advance_paid_at: amount > 0 ? new Date().toISOString() : null,
      },
      'booking.advance'
    );
    setAdvanceEdit(null);
  }

  function renderRow(booking: Booking) {
    const style = STATUS_STYLES[booking.status];
    const isOpen =
      booking.status === 'confirmed' || booking.status === 'checked_in';
    const advance = Math.max(0, Number(booking.advance_amount ?? 0));
    const editingAdvance = advanceEdit?.id === booking.id;

    return (
      <div
        key={booking.id}
        className="border-b border-[#1e1e22] last:border-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm text-zinc-100 truncate">
            {customerNames.get(booking.customer_phone) || 'Guest'}
            <span className="ml-2 font-mono text-[11px] tabular-nums text-zinc-500">
              {booking.customer_phone}
            </span>
          </p>
          <p className="text-[11px] text-zinc-500">
            {stationNames.get(booking.station_id) ?? 'Station'} ·{' '}
            {formatSlotDate(booking.start_time)}{' '}
            {formatSlotTime(booking.start_time)}–
            {formatSlotTime(booking.end_time)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'text-[10px] uppercase tracking-[0.14em]',
              style.className
            )}
          >
            {style.label}
          </span>

          {isOpen && (
            <a
              href={reminderLink(booking)}
              target="_blank"
              rel="noreferrer"
              onClick={async (e) => {
                if (!whatsappCloudEnabled) {
                  if (!booking.whatsapp_sent) {
                    void updateBooking(
                      booking,
                      { whatsapp_sent: true },
                      'booking.whatsapp_sent'
                    );
                  }
                  return;
                }
                e.preventDefault();
                try {
                  const res = await fetch('/api/whatsapp/send', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      phone: booking.customer_phone,
                      message: reminderMessage(booking),
                    }),
                  });
                  const data = (await res.json().catch(() => ({}))) as {
                    sent?: boolean;
                    fallback?: boolean;
                    error?: string;
                  };
                  if (data.sent) {
                    if (!booking.whatsapp_sent) {
                      void updateBooking(
                        booking,
                        { whatsapp_sent: true },
                        'booking.whatsapp_sent'
                      );
                    }
                    setNotice('WhatsApp reminder sent.');
                  } else if (data.fallback) {
                    window.open(
                      reminderLink(booking),
                      '_blank',
                      'noopener,noreferrer'
                    );
                    if (!booking.whatsapp_sent) {
                      void updateBooking(
                        booking,
                        { whatsapp_sent: true },
                        'booking.whatsapp_sent'
                      );
                    }
                  } else {
                    setError(data.error || 'WhatsApp send failed.');
                    window.open(
                      reminderLink(booking),
                      '_blank',
                      'noopener,noreferrer'
                    );
                  }
                } catch {
                  window.open(
                    reminderLink(booking),
                    '_blank',
                    'noopener,noreferrer'
                  );
                }
              }}
              className="text-[11px] text-zinc-500 hover:text-emerald-300"
            >
              {booking.whatsapp_sent ? 'Reminder sent' : 'WhatsApp'}
            </a>
          )}

          {booking.status === 'confirmed' && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                updateBooking(booking, { status: 'checked_in' }, 'booking.check_in')
              }
              className="text-[11px] text-zinc-500 hover:text-zinc-100 cursor-pointer disabled:opacity-50"
            >
              Check in
            </button>
          )}
          {booking.status === 'checked_in' && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  updateBooking(
                    booking,
                    { status: 'completed' },
                    'booking.complete'
                  )
                }
                className="text-[11px] text-zinc-500 hover:text-zinc-100 cursor-pointer disabled:opacity-50"
              >
                Complete
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  updateBooking(
                    booking,
                    { status: 'no_show' },
                    'booking.no_show'
                  )
                }
                className="text-[11px] text-amber-300/70 hover:text-amber-200 cursor-pointer disabled:opacity-50"
              >
                No show
              </button>
            </>
          )}
          {isOpen && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                updateBooking(booking, { status: 'cancelled' }, 'booking.cancel')
              }
              className="text-[11px] text-zinc-600 hover:text-rose-300 cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() =>
              setAdvanceEdit(
                editingAdvance
                  ? null
                  : {
                      id: booking.id,
                      amount: advance > 0 ? String(advance) : '',
                      mode:
                        (booking.advance_mode as PaymentSplit['mode']) ?? 'cash',
                    }
              )
            }
            className={cn(
              'text-[11px] cursor-pointer hover:text-zinc-100 disabled:opacity-50',
              advance > 0 ? 'text-emerald-300' : 'text-zinc-500'
            )}
          >
            {advance > 0
              ? `Advance ${formatCurrency(advance, currencySymbol)}`
              : '+ Advance'}
          </button>
        </div>
        </div>

        {editingAdvance && advanceEdit && (
          <div className="flex flex-wrap items-end gap-2 border-t border-[#1e1e22] bg-[#0e0e10] px-4 py-2">
            <div className="space-y-1">
              <Label htmlFor={`adv-${booking.id}`}>Advance paid</Label>
              <Input
                id={`adv-${booking.id}`}
                inputMode="decimal"
                placeholder="0"
                value={advanceEdit.amount}
                onChange={(e) =>
                  setAdvanceEdit({ ...advanceEdit, amount: e.target.value })
                }
                className="w-24 font-mono tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`adv-mode-${booking.id}`}>Mode</Label>
              <Select
                id={`adv-mode-${booking.id}`}
                value={advanceEdit.mode}
                onChange={(e) =>
                  setAdvanceEdit({
                    ...advanceEdit,
                    mode: e.target.value as PaymentSplit['mode'],
                  })
                }
                className="w-24"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
              </Select>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() =>
                saveAdvance(
                  booking,
                  Math.max(0, Math.round(Number(advanceEdit.amount) || 0)),
                  advanceEdit.mode
                )
              }
            >
              Save advance
            </Button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setAdvanceEdit(null)}
              className="pb-1 text-[11px] text-zinc-500 hover:text-zinc-200 cursor-pointer"
            >
              Close
            </button>
            <p className="w-full text-[10px] text-zinc-600">
              The advance is deducted when this booking&apos;s session is
              checked out.
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
        <h1 className="text-lg font-medium tracking-tight text-zinc-100">
          Bookings
        </h1>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-500">
          <span>
            <span className="tabular-nums text-zinc-300">{active.length}</span> upcoming
          </span>
          <span className="text-zinc-600">
            Cards turn sky-blue 30 minutes before a booking
          </span>
        </div>
      </div>

      <form
        onSubmit={handleCreate}
        className="space-y-3 rounded-xl border border-[#1e1e22] bg-[#0b0b0d] p-4"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="b-station">Station</Label>
            <Select
              id="b-station"
              value={stationId}
              onChange={(e) => setStationId(e.target.value)}
            >
              {stations
                .filter((s) => s.is_active)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    #{s.slot_number} {s.name}
                  </option>
                ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-date">Date</Label>
            <Input
              id="b-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-time">Start</Label>
            <Input
              id="b-time"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-duration">Length</Label>
            <Select
              id="b-duration"
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
            >
              {DURATIONS.map((mins) => (
                <option key={mins} value={mins}>
                  {mins} min
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-advance">Advance paid</Label>
            <Input
              id="b-advance"
              inputMode="decimal"
              placeholder="0"
              value={advanceAmount}
              onChange={(e) => setAdvanceAmount(e.target.value)}
              className="font-mono tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-advance-mode">Advance mode</Label>
            <Select
              id="b-advance-mode"
              value={advanceMode}
              onChange={(e) =>
                setAdvanceMode(e.target.value as PaymentSplit['mode'])
              }
            >
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-phone">Phone</Label>
            <Input
              id="b-phone"
              inputMode="numeric"
              placeholder="10 digits"
              value={phone}
              onChange={(e) => {
                const next = e.target.value;
                setPhone(next);
                const known = matchCustomerByPhone(customers, next);
                if (
                  known?.name &&
                  (name.trim() === '' || name === autoNameRef.current)
                ) {
                  setName(known.name);
                  autoNameRef.current = known.name;
                }
              }}
              className="font-mono tabular-nums"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-name">Name</Label>
            <Input
              id="b-name"
              placeholder="Optional"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="b-notes">Notes</Label>
            <Input
              id="b-notes"
              placeholder="Optional"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="b-reminder">WhatsApp reminder</Label>
          <Textarea
            id="b-reminder"
            value={reminder}
            onChange={(e) => setReminder(e.target.value)}
            className="min-h-[64px]"
          />
        </div>

        {error && (
          <p className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
            {error}
          </p>
        )}
        {notice && (
          <p className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-300">
            {notice}
          </p>
        )}

        <Button type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Create booking'}
        </Button>
      </form>

      <div className="rounded-xl border border-[#1e1e22] bg-[#0b0b0d]">
        <div className="border-b border-[#1e1e22] px-4 py-2 text-[10px] uppercase tracking-[0.14em] text-zinc-600">
          Upcoming
        </div>
        {active.length === 0 ? (
          <p className="px-4 py-6 text-[12px] text-zinc-600">
            No upcoming bookings.
          </p>
        ) : (
          active.map(renderRow)
        )}
      </div>

      {past.length > 0 && (
        <div className="rounded-xl border border-[#1e1e22] bg-[#0b0b0d]">
          <div className="border-b border-[#1e1e22] px-4 py-2 text-[10px] uppercase tracking-[0.14em] text-zinc-600">
            Recent
          </div>
          {past.map(renderRow)}
        </div>
      )}
    </div>
  );
}
