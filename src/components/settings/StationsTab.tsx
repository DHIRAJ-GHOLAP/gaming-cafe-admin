'use client';

import { useState } from 'react';
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Save,
  Monitor,
  Car,
  Gamepad2,
  Cpu,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { FloorZone, Station, StationCategory } from '@/types/database';

interface StationsTabProps {
  stations: Station[];
  currencySymbol: string;
  canEditPricing: boolean;
  onChange: (next: Station[]) => void;
  onNotice: (msg: string, isError?: boolean) => void;
}

const CATEGORY_LABELS: Record<StationCategory, string> = {
  driving_sim: 'Driving Sim',
  ps5: 'PS5',
  rc_zone: 'RC Zone',
  other: 'Other',
};

const ZONE_LABELS: Record<FloorZone, string> = {
  left: 'Left wall',
  right: 'Right wall',
  center: 'Center',
  front: 'Front',
};

export function StationsTab({
  stations,
  currencySymbol,
  canEditPricing,
  onChange,
  onNotice,
}: StationsTabProps) {
  const supabase = createClient();
  const sorted = [...stations].sort(
    (a, b) => a.grid_order - b.grid_order || a.slot_number - b.slot_number
  );

  const nextSlot =
    sorted.reduce((max, s) => Math.max(max, s.slot_number), 0) + 1;

  const [newForm, setNewForm] = useState({
    slot_number: String(nextSlot),
    name: '',
    category: 'ps5' as StationCategory,
    floor_zone: 'center' as FloorZone,
    hourly_rate: '200',
    extra_controller_rate: '50',
  });
  const [savingId, setSavingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!canEditPricing) {
      onNotice('Only the owner can add a station because a rate is required.', true);
      return;
    }
    setCreating(true);
    const slotNum = Number(newForm.slot_number);
    const { data, error } = await supabase
      .from('stations')
      .insert({
        slot_number: slotNum,
        name: newForm.name.trim(),
        category: newForm.category,
        floor_zone: newForm.floor_zone,
        grid_order: sorted.length + 1,
        hourly_rate: Number(newForm.hourly_rate) || 0,
        extra_controller_rate: Number(newForm.extra_controller_rate) || 0,
        is_active: true,
        is_maintenance: false,
      })
      .select()
      .single<Station>();

    setCreating(false);
    if (error || !data) {
      onNotice(error?.message || 'Could not add station.', true);
      return;
    }

    onChange([...stations, data]);
    setNewForm({
      slot_number: String(slotNum + 1),
      name: '',
      category: 'ps5',
      floor_zone: 'center',
      hourly_rate: '200',
      extra_controller_rate: '50',
    });
    onNotice(`Station #${data.slot_number} (${data.name}) added.`);
  }

  async function handleUpdate(station: Station) {
    setSavingId(station.id);
    const { data, error } = await supabase
      .from('stations')
      .update({
        slot_number: Number(station.slot_number),
        name: station.name.trim(),
        category: station.category,
        floor_zone: station.floor_zone,
        grid_order: station.grid_order,
        ...(canEditPricing
          ? {
              hourly_rate: Number(station.hourly_rate) || 0,
              extra_controller_rate: Number(station.extra_controller_rate) || 0,
            }
          : {}),
        is_active: station.is_active,
        is_maintenance: station.is_maintenance,
      })
      .eq('id', station.id)
      .select()
      .single<Station>();

    setSavingId(null);
    if (error || !data) {
      onNotice(error?.message || 'Failed to update station.', true);
      return;
    }

    onChange(stations.map((s) => (s.id === data.id ? data : s)));
    onNotice(`Saved #${data.slot_number} ${data.name}.`);
  }

  async function handleReorder(index: number, direction: -1 | 1) {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= sorted.length) return;

    const reordered = [...sorted];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);

    const updatedList = reordered.map((item, idx) => ({
      ...item,
      grid_order: idx + 1,
    }));
    onChange(updatedList);

    const results = await Promise.all(
      updatedList.map((item) =>
        supabase
          .from('stations')
          .update({ grid_order: item.grid_order })
          .eq('id', item.id)
      )
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      onNotice(failed.error.message, true);
    } else {
      onNotice('Floor display order updated.');
    }
  }

  async function handleDelete(station: Station) {
    const { error } = await supabase
      .from('stations')
      .delete()
      .eq('id', station.id);

    if (error) {
      onNotice(
        error.message.includes('foreign key')
          ? `Cannot delete #${station.slot_number} because it has past sessions. Set it Inactive instead.`
          : error.message,
        true
      );
      return;
    }

    onChange(stations.filter((s) => s.id !== station.id));
    onNotice(`Removed #${station.slot_number} ${station.name}.`);
  }

  function updateLocal(id: string, patch: Partial<Station>) {
    onChange(stations.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm uppercase tracking-wider text-zinc-300">
            <Plus className="h-4 w-4 text-emerald-400" />
            Add New Floor Station / Slot
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!canEditPricing && (
            <p className="mb-3 text-xs text-amber-300/80">
              Only the owner can set station rates. You can still edit names,
              categories and status.
            </p>
          )}
          <form
            onSubmit={handleCreate}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end"
          >
            <div className="space-y-1">
              <Label>Slot #</Label>
              <Input
                type="number"
                min={1}
                required
                value={newForm.slot_number}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, slot_number: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1 lg:col-span-2">
              <Label>Station Name</Label>
              <Input
                required
                placeholder="e.g. PS5 Station 3"
                value={newForm.name}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, name: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Category</Label>
              <Select
                value={newForm.category}
                onChange={(e) =>
                  setNewForm((f) => ({
                    ...f,
                    category: e.target.value as StationCategory,
                  }))
                }
              >
                {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Floor Zone</Label>
              <Select
                value={newForm.floor_zone}
                onChange={(e) =>
                  setNewForm((f) => ({
                    ...f,
                    floor_zone: e.target.value as FloorZone,
                  }))
                }
              >
                {Object.entries(ZONE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Rate/Hr ({currencySymbol})</Label>
              <Input
                type="number"
                min={0}
                required
                disabled={!canEditPricing}
                value={newForm.hourly_rate}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, hourly_rate: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1 flex gap-2 items-end">
              <div className="flex-1 space-y-1">
                <Label>Extra Pad ({currencySymbol})</Label>
                <Input
                  type="number"
                  min={0}
                  disabled={!canEditPricing}
                  value={newForm.extra_controller_rate}
                  onChange={(e) =>
                    setNewForm((f) => ({
                      ...f,
                      extra_controller_rate: e.target.value,
                    }))
                  }
                />
              </div>
              <Button
                type="submit"
                disabled={creating || !canEditPricing}
                className="shrink-0"
              >
                {creating ? 'Adding...' : canEditPricing ? 'Add' : 'Owner only'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm uppercase tracking-wider text-zinc-300">
            Configured Stations ({sorted.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {sorted.map((station, idx) => {
            const Icon =
              station.category === 'driving_sim'
                ? Car
                : station.category === 'ps5'
                  ? Gamepad2
                  : station.category === 'rc_zone'
                    ? Cpu
                    : Monitor;

            return (
              <div
                key={station.id}
                className="rounded-lg border border-zinc-800 bg-[#09090B] p-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
              >
                <div className="md:col-span-2 flex items-center gap-2">
                  <div className="flex flex-col gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-6 w-6"
                      disabled={idx === 0}
                      onClick={() => handleReorder(idx, -1)}
                      title="Move up"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-6 w-6"
                      disabled={idx === sorted.length - 1}
                      onClick={() => handleReorder(idx, 1)}
                      title="Move down"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </Button>
                  </div>
                  <div className="flex-1 space-y-1">
                    <Label className="flex items-center gap-1">
                      <Icon className="h-3 w-3 text-emerald-400" /> Slot #
                    </Label>
                    <Input
                      type="number"
                      min={1}
                      className="tabular-nums font-mono"
                      value={station.slot_number}
                      onChange={(e) =>
                        updateLocal(station.id, {
                          slot_number: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </div>

                <div className="md:col-span-3 space-y-1">
                  <Label>Name</Label>
                  <Input
                    value={station.name}
                    onChange={(e) =>
                      updateLocal(station.id, { name: e.target.value })
                    }
                  />
                </div>

                <div className="md:col-span-2 space-y-1">
                  <Label>Category</Label>
                  <Select
                    value={station.category}
                    onChange={(e) =>
                      updateLocal(station.id, {
                        category: e.target.value as StationCategory,
                      })
                    }
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="md:col-span-2 space-y-1">
                  <Label>Zone</Label>
                  <Select
                    value={station.floor_zone}
                    onChange={(e) =>
                      updateLocal(station.id, {
                        floor_zone: e.target.value as FloorZone,
                      })
                    }
                  >
                    {Object.entries(ZONE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="md:col-span-1 space-y-1">
                  <Label>Rate</Label>
                  <Input
                    type="number"
                    min={0}
                    disabled={!canEditPricing}
                    className="tabular-nums"
                    value={station.hourly_rate}
                    onChange={(e) =>
                      updateLocal(station.id, {
                        hourly_rate: Number(e.target.value),
                      })
                    }
                  />
                </div>

                <div className="md:col-span-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateLocal(station.id, { is_active: !station.is_active })
                    }
                    className="cursor-pointer"
                    title="Toggle active status"
                  >
                    <Badge variant={station.is_active ? 'emerald' : 'default'}>
                      {station.is_active ? 'Active' : 'Off'}
                    </Badge>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateLocal(station.id, {
                        is_maintenance: !station.is_maintenance,
                      })
                    }
                    className="cursor-pointer"
                    title="Toggle maintenance"
                  >
                    <Badge variant={station.is_maintenance ? 'amber' : 'default'}>
                      {station.is_maintenance ? 'Maint.' : 'OK'}
                    </Badge>
                  </button>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    disabled={savingId === station.id}
                    onClick={() => handleUpdate(station)}
                    title="Save station"
                  >
                    <Save className="h-4 w-4 text-emerald-400" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    onClick={() => handleDelete(station)}
                    title="Delete station"
                  >
                    <Trash2 className="h-4 w-4 text-rose-400" />
                  </Button>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
