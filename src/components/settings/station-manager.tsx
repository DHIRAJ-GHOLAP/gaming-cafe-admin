"use client";

import { useActionState, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, LayoutGrid, Pencil, Plus } from "lucide-react";
import {
  moveStation,
  saveStation,
  setStationActive,
  type ActionState,
} from "@/app/(dashboard)/settings/actions";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { FormMessage, SubmitButton } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  FLOOR_ZONE_LABEL,
  STATION_CATEGORY_LABEL,
  type FloorZone,
  type Station,
  type StationCategory,
} from "@/types/database";

const CATEGORIES = Object.keys(STATION_CATEGORY_LABEL) as StationCategory[];
const ZONES = Object.keys(FLOOR_ZONE_LABEL) as FloorZone[];

export function StationManager({ stations }: { stations: Station[] }) {
  const [editing, setEditing] = useState<Station | "new" | null>(null);
  const nextSlot = Math.max(0, ...stations.map((s) => s.slot_number)) + 1;

  return (
    <section className="panel">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3">
        <div className="flex items-center gap-2">
          <LayoutGrid className="h-4 w-4 text-zinc-500" />
          <div>
            <h3 className="text-sm font-semibold tracking-tight">Stations &amp; slots</h3>
            <p className="text-[11px] text-zinc-500">
              {stations.filter((s) => s.is_active).length} active · add a 6th slot anytime, no
              code change.
            </p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setEditing("new")}>
          <Plus /> Add slot
        </Button>
      </header>

      <div className="divide-y divide-border">
        <div className="hidden grid-cols-[52px_1.6fr_1fr_0.8fr_0.8fr_0.9fr_auto] gap-2 px-5 py-2 text-[10px] uppercase tracking-[0.14em] text-zinc-600 md:grid">
          <span>Slot</span>
          <span>Name</span>
          <span>Category</span>
          <span>Zone</span>
          <span className="text-right">Rate / hr</span>
          <span className="text-right">Extra pad</span>
          <span className="text-right">Actions</span>
        </div>

        {stations.length === 0 ? (
          <p className="px-5 py-6 text-sm text-zinc-500">No stations yet. Add the first slot.</p>
        ) : null}

        {stations.map((station) => (
          <div
            key={station.id}
            className={cn(
              "grid grid-cols-1 items-center gap-2 px-5 py-3 md:grid-cols-[52px_1.6fr_1fr_0.8fr_0.8fr_0.9fr_auto]",
              !station.is_active && "opacity-50",
            )}
          >
            <div className="flex items-center gap-2">
              <span className="num text-lg font-semibold text-zinc-300">
                #{station.slot_number}
              </span>
              {!station.is_active ? (
                <Badge className="border-zinc-700 text-zinc-500">Off</Badge>
              ) : null}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm text-zinc-200">{station.name}</p>
              <p className="text-[10px] uppercase tracking-[0.14em] text-zinc-600 md:hidden">
                {STATION_CATEGORY_LABEL[station.category]} · {FLOOR_ZONE_LABEL[station.floor_zone]}
              </p>
            </div>
            <p className="hidden text-xs text-zinc-400 md:block">
              {STATION_CATEGORY_LABEL[station.category]}
            </p>
            <p className="hidden text-xs text-zinc-400 md:block">
              {FLOOR_ZONE_LABEL[station.floor_zone]}
            </p>
            <p className="num hidden text-right text-xs text-zinc-300 md:block">
              ₹{station.hourly_rate}
            </p>
            <p className="num hidden text-right text-xs text-zinc-400 md:block">
              ₹{station.extra_controller_rate}
            </p>
            <div className="flex items-center justify-start gap-1 md:justify-end">
              <form action={moveStation}>
                <input type="hidden" name="id" value={station.id} />
                <input type="hidden" name="direction" value="up" />
                <Button type="submit" variant="ghost" size="icon" aria-label="Move up">
                  <ArrowUp />
                </Button>
              </form>
              <form action={moveStation}>
                <input type="hidden" name="id" value={station.id} />
                <input type="hidden" name="direction" value="down" />
                <Button type="submit" variant="ghost" size="icon" aria-label="Move down">
                  <ArrowDown />
                </Button>
              </form>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Edit station"
                onClick={() => setEditing(station)}
              >
                <Pencil />
              </Button>
              <form action={setStationActive}>
                <input type="hidden" name="id" value={station.id} />
                <input type="hidden" name="active" value={station.is_active ? "false" : "true"} />
                <Button type="submit" variant="subtle" size="sm">
                  {station.is_active ? "Archive" : "Restore"}
                </Button>
              </form>
            </div>
          </div>
        ))}
      </div>

      {editing ? (
        <StationDialog
          key={editing === "new" ? "new" : editing.id}
          station={editing === "new" ? null : editing}
          defaultSlot={nextSlot}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </section>
  );
}

function StationDialog({
  station,
  defaultSlot,
  onClose,
}: {
  station: Station | null;
  defaultSlot: number;
  onClose: () => void;
}) {
  const [state, action] = useActionState<ActionState, FormData>(saveStation, {});

  useEffect(() => {
    if (state.ok) onClose();
  }, [state.ok, onClose]);

  return (
    <Modal
      open
      onClose={onClose}
      title={station ? `Edit slot #${station.slot_number}` : "Add a slot"}
      description="Slot numbers, zones and rates are all configurable."
    >
      <form action={action} className="space-y-4">
        {station ? <input type="hidden" name="id" value={station.id} /> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Slot number">
            <Input
              name="slot_number"
              type="number"
              min={1}
              max={99}
              required
              defaultValue={station?.slot_number ?? defaultSlot}
            />
          </Field>
          <Field label="Station name">
            <Input
              name="name"
              required
              maxLength={60}
              defaultValue={station?.name ?? ""}
              placeholder="PS5 Station 3"
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" hint="Drives revenue split in Finance.">
            <Select name="category" defaultValue={station?.category ?? "ps5"}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {STATION_CATEGORY_LABEL[c]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Floor zone">
            <Select name="floor_zone" defaultValue={station?.floor_zone ?? "center"}>
              {ZONES.map((z) => (
                <option key={z} value={z}>
                  {FLOOR_ZONE_LABEL[z]}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Single-player rate / hr">
            <Input
              name="hourly_rate"
              type="number"
              min={0}
              step="1"
              required
              defaultValue={station?.hourly_rate ?? 200}
            />
          </Field>
          <Field label="Multiplayer rate / hr" hint="Used when 2+ players.">
            <Input
              name="multiplayer_rate"
              type="number"
              min={0}
              step="1"
              required
              defaultValue={station?.multiplayer_rate ?? station?.hourly_rate ?? 200}
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Extra controller / hr" hint="Per additional pad, charged per hour.">
            <Input
              name="extra_controller_rate"
              type="number"
              min={0}
              step="1"
              required
              defaultValue={station?.extra_controller_rate ?? 0}
            />
          </Field>
        </div>

        <FormMessage error={state.error} />

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <SubmitButton variant="primary">{station ? "Save slot" : "Add slot"}</SubmitButton>
        </div>
      </form>
    </Modal>
  );
}
