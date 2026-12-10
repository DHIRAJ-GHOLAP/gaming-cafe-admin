'use client';

import { useEffect, useState } from 'react';
import { Save, UserPlus } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { CafeSettings, Profile, StaffRole } from '@/types/database';

/** Parse a rate input. 0 is a valid rate; only empty or invalid input falls back. */
function toRate(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

interface StaffTabProps {
  profiles: Profile[];
  currentUserId: string;
  onChange: (next: Profile[]) => void;
  onNotice: (msg: string, isError?: boolean) => void;
  canResetPasswords: boolean;
  canManageStaff: boolean;
}

export function StaffTab({
  profiles,
  currentUserId,
  onChange,
  onNotice,
  canResetPasswords,
  canManageStaff,
}: StaffTabProps) {
  const supabase = createClient();
  const [form, setForm] = useState({
    full_name: '',
    username: '',
    email: '',
    password: '',
    role: 'sub_admin' as StaffRole,
    max_discount_percent: '10',
    can_apply_discount: true,
  });
  const [creating, setCreating] = useState(false);
  const [passwordDrafts, setPasswordDrafts] = useState<Record<string, string>>({});
  const [passwordOpenId, setPasswordOpenId] = useState<string | null>(null);
  const [savingPasswordId, setSavingPasswordId] = useState<string | null>(null);

  async function handleCreateStaff(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch('/api/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: form.full_name.trim(),
          username: form.username.trim() || undefined,
          email: form.email.trim(),
          password: form.password,
          role: form.role,
          max_discount_percent: Number(form.max_discount_percent) || 0,
          can_apply_discount: form.can_apply_discount,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onNotice(json.error || 'Failed to create staff user.', true);
        setCreating(false);
        return;
      }

      onChange([...profiles, json.profile]);
      setForm({
        full_name: '',
        username: '',
        email: '',
        password: '',
        role: 'sub_admin',
        max_discount_percent: '10',
        can_apply_discount: true,
      });
      onNotice(`Staff account created for ${json.profile.full_name}.`);
    } catch {
      onNotice('Network error while creating staff account.', true);
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveProfile(profile: Profile) {
    const { data, error } = await supabase
      .from('profiles')
      .update({
        full_name: profile.full_name.trim(),
        username: profile.username ? profile.username.trim().toLowerCase() : null,
        role: profile.role,
        max_discount_percent: Number(profile.max_discount_percent) || 0,
        can_apply_discount: profile.can_apply_discount,
        is_active: profile.is_active,
      })
      .eq('id', profile.id)
      .select()
      .single<Profile>();

    if (error || !data) {
      onNotice(error?.message || 'Failed to update staff profile.', true);
      return;
    }

    onChange(profiles.map((p) => (p.id === data.id ? data : p)));
    onNotice(`Updated permissions for ${data.full_name}.`);
  }

  async function handlePasswordReset(profileId: string) {
    const password = (passwordDrafts[profileId] ?? '').trim();
    if (password.length < 8) {
      onNotice('New password must be at least 8 characters.', true);
      return;
    }

    setSavingPasswordId(profileId);
    try {
      const res = await fetch('/api/staff/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile_id: profileId, password }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        onNotice(json?.error || 'Could not change the password.', true);
        return;
      }
      setPasswordDrafts((drafts) => ({ ...drafts, [profileId]: '' }));
      setPasswordOpenId(null);
      onNotice('Password updated. Share the new password with the staff member.');
    } catch {
      onNotice('Network error while changing the password.', true);
    } finally {
      setSavingPasswordId(null);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm uppercase tracking-wider text-zinc-300">
            <UserPlus className="h-4 w-4 text-emerald-400" /> Create Staff Login (Requires SUPABASE_SERVICE_ROLE_KEY)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateStaff} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <div className="space-y-1">
              <Label>Full Name</Label>
              <Input
                required
                placeholder="Counter Staff"
                value={form.full_name}
                onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Username (login)</Label>
              <Input
                placeholder="counter-staff"
                value={form.username}
                onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Email</Label>
              <Input
                type="email"
                required
                placeholder="staff@cafe.in"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Password</Label>
              <Input
                type="password"
                minLength={6}
                required
                placeholder="Min 6 chars"
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Role</Label>
              <Select
                value={form.role}
                onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as StaffRole }))}
              >
                <option value="sub_admin">Sub-Admin</option>
                <option value="admin">Admin</option>
                <option value="manager">Manager</option>
                <option value="staff">Staff</option>
                <option value="kitchen">Kitchen</option>
                <option value="owner">Owner</option>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Max Discount %</Label>
              <Input
                type="number"
                min={0}
                max={100}
                value={form.max_discount_percent}
                onChange={(e) => setForm((f) => ({ ...f, max_discount_percent: e.target.value }))}
              />
            </div>
            <Button type="submit" disabled={creating}> {creating ? 'Creating...' : 'Create Staff'} </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm uppercase tracking-wider text-zinc-300">Staff & Discount Caps ({profiles.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {profiles.map((p) => {
            const isSelf = p.id === currentUserId;
            return (
              <div
                key={p.id}
                className="rounded-lg border border-zinc-800 bg-[#09090B] p-3 grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
              >
                <div className="md:col-span-3 space-y-1">
                  <Label>Name {isSelf ? '(You)' : ''}</Label>
                  <Input
                    value={p.full_name}
                    onChange={(e) =>
                      onChange(
                        profiles.map((item) =>
                          item.id === p.id ? { ...item, full_name: e.target.value } : item
                        )
                      )
                    }
                  />
                </div>
                <div className="md:col-span-2 space-y-1">
                  <Label>Username</Label>
                  <Input
                    value={p.username ?? ''}
                    onChange={(e) =>
                      onChange(
                        profiles.map((item) =>
                          item.id === p.id
                            ? { ...item, username: e.target.value }
                            : item
                        )
                      )
                    }
                  />
                </div>
                <div className="md:col-span-2 space-y-1">
                  <Label>Role</Label>
                  <Select
                    disabled={isSelf || !canManageStaff}
                    value={p.role}
                    onChange={(e) =>
                      onChange(
                        profiles.map((item) =>
                          item.id === p.id ? { ...item, role: e.target.value as StaffRole } : item
                        )
                      )
                    }
                  >
                    <option value="owner">Owner</option>
                    <option value="admin">Admin</option>
                    <option value="sub_admin">Sub-Admin</option>
                    <option value="manager">Manager</option>
                    <option value="staff">Staff</option>
                    <option value="kitchen">Kitchen</option>
                  </Select>
                </div>
                <div className="md:col-span-2 space-y-1">
                  <Label>Max Discount %</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={p.max_discount_percent}
                    onChange={(e) =>
                      onChange(
                        profiles.map((item) =>
                          item.id === p.id ? { ...item, max_discount_percent: Number(e.target.value) } : item
                        )
                      )
                    }
                  />
                </div>
                <div className="md:col-span-3 flex items-center gap-2 pt-4">
                  <button
                    type="button"
                    onClick={() =>
                      onChange(
                        profiles.map((item) =>
                          item.id === p.id
                            ? { ...item, can_apply_discount: !item.can_apply_discount }
                            : item
                        )
                      )
                    }
                    className="cursor-pointer"
                  >
                    <Badge variant={p.can_apply_discount ? 'sky' : 'default'}>
                      {p.can_apply_discount ? 'Discounts On' : 'Discounts Off'}
                    </Badge>
                  </button>
                </div>
                <div className="md:col-span-3 flex items-center justify-end gap-2 pt-4">
                  <button
                    type="button"
                    disabled={isSelf || !canManageStaff}
                    onClick={() =>
                      onChange(
                        profiles.map((item) =>
                          item.id === p.id ? { ...item, is_active: !item.is_active } : item
                        )
                      )
                    }
                    className="cursor-pointer disabled:opacity-50"
                  >
                    <Badge variant={p.is_active ? 'emerald' : 'rose'}>
                      {p.is_active ? 'Active' : 'Suspended'}
                    </Badge>
                  </button>
                  {canResetPasswords && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setPasswordOpenId(passwordOpenId === p.id ? null : p.id)
                      }
                    >
                      Password
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!canManageStaff}
                    onClick={() => handleSaveProfile(p)}
                  >
                    <Save className="h-3.5 w-3.5 text-emerald-400" /> Save
                  </Button>
                </div>

                {passwordOpenId === p.id && (
                  <div className="md:col-span-12 flex flex-wrap items-end gap-2 border-t border-zinc-800 pt-3">
                    <div className="space-y-1 flex-1 min-w-[12rem]">
                      <Label>New password for {p.full_name || 'this staff member'}</Label>
                      <Input
                        type="password"
                        minLength={8}
                        placeholder="At least 8 characters"
                        value={passwordDrafts[p.id] ?? ''}
                        onChange={(e) =>
                          setPasswordDrafts((drafts) => ({
                            ...drafts,
                            [p.id]: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={savingPasswordId === p.id}
                      onClick={() => handlePasswordReset(p.id)}
                    >
                      {savingPasswordId === p.id ? 'Saving...' : 'Set password'}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}

interface CafeDefaultsTabProps {
  settings: CafeSettings;
  onChange: (next: CafeSettings) => void;
  onNotice: (msg: string, isError?: boolean) => void;
  canEditPricing: boolean;
  canManageHappyHour?: boolean;
  canBackup?: boolean;
}

export function CafeDefaultsTab({
  settings,
  onChange,
  onNotice,
  canEditPricing,
  canManageHappyHour = false,
  canBackup = false,
}: CafeDefaultsTabProps) {
  const supabase = createClient();
  const [saving, setSaving] = useState(false);

  const [hhEnabled, setHhEnabled] = useState<boolean>(settings.happy_hour_enabled ?? false);
  const [hhStart, setHhStart] = useState<string>(settings.happy_hour_start ?? '14:00');
  const [hhEnd, setHhEnd] = useState<string>(settings.happy_hour_end ?? '17:00');
  const [hhPercent, setHhPercent] = useState<string>(
    String(settings.happy_hour_discount_percent ?? 50)
  );
  const [hhSaving, setHhSaving] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  useEffect(() => {
    setHhEnabled(settings.happy_hour_enabled ?? false);
    setHhStart(settings.happy_hour_start ?? '14:00');
    setHhEnd(settings.happy_hour_end ?? '17:00');
    setHhPercent(String(settings.happy_hour_discount_percent ?? 50));
  }, [
    settings.happy_hour_enabled,
    settings.happy_hour_start,
    settings.happy_hour_end,
    settings.happy_hour_discount_percent,
  ]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const { data, error } = await supabase
      .from('cafe_settings')
      .upsert({
        id: 1,
        cafe_name: settings.cafe_name.trim() || 'Multiverse',
        maps_url: settings.maps_url?.trim() || '',
        default_booking_reminder: settings.default_booking_reminder.trim(),
        currency_symbol: settings.currency_symbol.trim() || '₹',
        opening_cash_balance: Number(settings.opening_cash_balance) || 0,
        opening_bank_balance: Number(settings.opening_bank_balance) || 0,
        whatsapp_cloud_enabled: settings.whatsapp_cloud_enabled,
        gst_number: settings.gst_number?.trim() || null,
        gst_rate: Number(settings.gst_rate) || 0,
        // Only the owner changes the hourly rates.
        ...(canEditPricing
          ? {
              single_player_hourly_rate: toRate(settings.single_player_hourly_rate, 99),
              multiplayer_hourly_rate: toRate(settings.multiplayer_hourly_rate, 90),
              extra_controller_hourly_rate: toRate(
                settings.extra_controller_hourly_rate,
                90
              ),
              special_game_hourly_rate: toRate(settings.special_game_hourly_rate, 149),
              simulator_hourly_rate: toRate(settings.simulator_hourly_rate, 149),
            }
          : {}),
        updated_at: new Date().toISOString(),
      })
      .select()
      .single<CafeSettings>();

    setSaving(false);
    if (error || !data) {
      onNotice(error?.message || 'Could not save cafe defaults.', true);
      return;
    }

    onChange(data);
    onNotice('Cafe & WhatsApp defaults saved.');
  }

  async function handleSaveHappyHour() {
    setHhSaving(true);
    try {
      const res = await fetch('/api/happy-hour', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          happy_hour_enabled: hhEnabled,
          happy_hour_start: hhStart,
          happy_hour_end: hhEnd,
          happy_hour_discount_percent: Number(hhPercent) || 0,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        onNotice(json?.error || 'Could not save happy hour.', true);
        setHhSaving(false);
        return;
      }
      onChange({
        ...settings,
        happy_hour_enabled: json.happy_hour_enabled ?? hhEnabled,
        happy_hour_start: json.happy_hour_start ?? hhStart,
        happy_hour_end: json.happy_hour_end ?? hhEnd,
        happy_hour_discount_percent:
          json.happy_hour_discount_percent ?? (Number(hhPercent) || 0),
      });
      onNotice('Happy hour settings saved.');
    } catch {
      onNotice('Network error while saving happy hour.', true);
    } finally {
      setHhSaving(false);
    }
  }

  async function handleBackup() {
    setBackupBusy(true);
    setBackupMsg(null);
    try {
      const res = await fetch('/api/backup', { method: 'POST' });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setBackupMsg(json?.error || 'Backup failed.');
      } else {
        setBackupMsg(`Backup saved: ${json.filename}`);
      }
    } catch {
      setBackupMsg('Network error during backup.');
    } finally {
      setBackupBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm uppercase tracking-wider text-zinc-300">
          Cafe Identity, Opening Balances & WhatsApp Defaults
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSave} className="space-y-4 max-w-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2 space-y-1">
              <Label>Cafe Name</Label>
              <Input
                required
                value={settings.cafe_name}
                onChange={(e) => onChange({ ...settings, cafe_name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Currency Symbol</Label>
              <Input
                required
                value={settings.currency_symbol}
                onChange={(e) => onChange({ ...settings, currency_symbol: e.target.value })}
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label>Google Maps Location Link</Label>
            <Input
              type="url"
              placeholder="https://maps.google.com/?q=..."
              value={settings.maps_url || ''}
              onChange={(e) => onChange({ ...settings, maps_url: e.target.value })}
            />
          </div>

          <div className="space-y-1">
            <Label>Default WhatsApp Booking Reminder</Label>
            <Textarea
              value={settings.default_booking_reminder}
              onChange={(e) =>
                onChange({ ...settings, default_booking_reminder: e.target.value })
              }
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label>Opening Cash Drawer Balance</Label>
              <Input
                type="number"
                className="tabular-nums"
                value={settings.opening_cash_balance}
                onChange={(e) =>
                  onChange({ ...settings, opening_cash_balance: Number(e.target.value) })
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Opening Bank / UPI Balance</Label>
              <Input
                type="number"
                className="tabular-nums"
                value={settings.opening_bank_balance}
                onChange={(e) =>
                  onChange({ ...settings, opening_bank_balance: Number(e.target.value) })
                }
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#09090B] p-3">
            <div>
              <p className="text-sm font-medium text-zinc-200">
                Meta WhatsApp Business Cloud API Mode
              </p>
              <p className="text-xs text-zinc-500">
                When off (or API keys missing), confirmations open one-click wa.me links.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...settings,
                  whatsapp_cloud_enabled: !settings.whatsapp_cloud_enabled,
                })
              }
              className="cursor-pointer"
            >
              <Badge
                variant={settings.whatsapp_cloud_enabled ? 'emerald' : 'default'}
              >
                {settings.whatsapp_cloud_enabled ? 'Cloud Enabled' : 'wa.me Fallback'}
              </Badge>
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>GST number (GSTIN)</Label>
              <Input
                value={settings.gst_number ?? ''}
                onChange={(e) => onChange({ ...settings, gst_number: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>GST rate (%</Label>
              <Input
                type="number"
                min={0}
                value={settings.gst_rate}
                onChange={(e) => onChange({ ...settings, gst_rate: Number(e.target.value) })}
              />
            </div>
          </div>

          {canManageHappyHour && (
            <div className="mt-4 p-4 border rounded border-zinc-800 bg-[#070709] space-y-3">
              <h3 className="text-sm font-medium tracking-wider text-zinc-300">
                Happy Hour
              </h3>
              <p className="text-xs text-zinc-500">
                When enabled and the current time is inside the window, the happy
                hour discount is applied automatically at checkout.
              </p>
              <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#09090B] p-3">
                <div>
                  <p className="text-sm font-medium text-zinc-200">Happy hour mode</p>
                  <p className="text-xs text-zinc-500">
                    {hhEnabled ? 'On' : 'Off'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setHhEnabled((v) => !v)}
                  className="cursor-pointer"
                >
                  <Badge variant={hhEnabled ? 'emerald' : 'default'}>
                    {hhEnabled ? 'Enabled' : 'Disabled'}
                  </Badge>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label>Start time</Label>
                  <Input
                    type="time"
                    value={hhStart}
                    onChange={(e) => setHhStart(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>End time</Label>
                  <Input
                    type="time"
                    value={hhEnd}
                    onChange={(e) => setHhEnd(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Discount %</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={hhPercent}
                    onChange={(e) => setHhPercent(e.target.value)}
                  />
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={hhSaving}
                onClick={handleSaveHappyHour}
              >
                {hhSaving ? 'Saving...' : 'Save Happy Hour'}
              </Button>
            </div>
          )}

          {canBackup && (
            <div className="mt-4 p-4 border rounded border-zinc-800 bg-[#070709] space-y-3">
              <h3 className="text-sm font-medium tracking-wider text-zinc-300">
                Data Backup
              </h3>
              <p className="text-xs text-zinc-500">
                Export all data to a private storage bucket. You can also call
                /api/backup with a token for automation.
              </p>
              <Button type="button" size="sm" disabled={backupBusy} onClick={handleBackup}>
                {backupBusy ? 'Backing up...' : 'Run Backup Now'}
              </Button>
              {backupMsg && (
                <p className="text-[11px] text-zinc-400">{backupMsg}</p>
              )}
            </div>
          )}

          {canEditPricing && (
          <div className="mt-4 p-4 border rounded border-zinc-800 bg-[#070709]">
            <h3 className="text-sm font-medium tracking-wider text-zinc-300 mb-3">Hourly Rates Configuration</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Single Player Rate ({settings.currency_symbol}/hr)</Label>
                <Input
                  type="number"
                  min={0}
                  value={String(settings.single_player_hourly_rate ?? 99)}
                  onChange={(e) =>
                    onChange({
                      ...settings,
                      single_player_hourly_rate: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Multiplayer Rate ({settings.currency_symbol}/hr)</Label>
                <Input
                  type="number"
                  min={0}
                  value={String(settings.multiplayer_hourly_rate ?? 90)}
                  onChange={(e) =>
                    onChange({ ...settings, multiplayer_hourly_rate: Number(e.target.value) })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Extra Controller Rate ({settings.currency_symbol}/hr)</Label>
                <Input
                  type="number"
                  min={0}
                  value={String(settings.extra_controller_hourly_rate ?? 90)}
                  onChange={(e) =>
                    onChange({
                      ...settings,
                      extra_controller_hourly_rate: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Special Game Rate (GTA 6, God of War) ({settings.currency_symbol}/hr)</Label>
                <Input
                  type="number"
                  min={0}
                  value={String(settings.special_game_hourly_rate ?? 149)}
                  onChange={(e) =>
                    onChange({
                      ...settings,
                      special_game_hourly_rate: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Simulator Rate ({settings.currency_symbol}/hr)</Label>
                <Input
                  type="number"
                  min={0}
                  value={String(settings.simulator_hourly_rate ?? 149)}
                  onChange={(e) =>
                    onChange({ ...settings, simulator_hourly_rate: Number(e.target.value) })
                  }
                />
              </div>
            </div>
          </div>
          )}

          <Button type="submit" disabled={saving}>
            <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Cafe Settings'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}