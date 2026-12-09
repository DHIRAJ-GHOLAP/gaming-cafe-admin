"use client";

import { useActionState, useState } from "react";
import { Store } from "lucide-react";
import { saveCafeSettings, type ActionState } from "@/app/(dashboard)/settings/actions";
import { Field, Input, Textarea } from "@/components/ui/input";
import { FormMessage, SubmitButton } from "@/components/ui/form";
import { Switch } from "@/components/ui/badge";
import type { CafeSettings } from "@/types/database";

export function CafeSettingsForm({ settings }: { settings: CafeSettings }) {
  const [state, action] = useActionState<ActionState, FormData>(saveCafeSettings, {});
  const [waCloud, setWaCloud] = useState(settings.whatsapp_cloud_enabled);

  return (
    <section className="panel">
      <header className="flex items-center gap-2 border-b border-border px-5 py-3">
        <Store className="h-4 w-4 text-zinc-500" />
        <div>
          <h3 className="text-sm font-semibold tracking-tight">Cafe profile</h3>
          <p className="text-[11px] text-zinc-500">
            Shown in the sidebar, WhatsApp confirmations and printed bills.
          </p>
        </div>
      </header>

      <form action={action} className="space-y-4 px-5 py-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Cafe name">
            <Input name="cafe_name" defaultValue={settings.cafe_name} required maxLength={80} />
          </Field>
          <Field label="Currency symbol">
            <Input
              name="currency_symbol"
              defaultValue={settings.currency_symbol}
              required
              maxLength={4}
              className="w-24"
            />
          </Field>
        </div>

        <Field
          label="Google Maps location link"
          hint="Added to every WhatsApp booking confirmation so customers can find you."
        >
          <Input
            name="maps_url"
            defaultValue={settings.maps_url}
            placeholder="https://maps.app.goo.gl/…"
          />
        </Field>

        <Field
          label="Default booking reminder"
          hint="Appended to WhatsApp confirmations. Each booking can override it."
        >
          <Textarea
            name="default_booking_reminder"
            defaultValue={settings.default_booking_reminder}
            rows={2}
            maxLength={500}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Opening cash in drawer" hint="Used by the Phase 4 balance sheet.">
            <Input
              name="opening_cash_balance"
              type="number"
              min={0}
              step="0.01"
              defaultValue={settings.opening_cash_balance}
            />
          </Field>
          <Field label="Opening bank / UPI balance">
            <Input
              name="opening_bank_balance"
              type="number"
              min={0}
              step="0.01"
              defaultValue={settings.opening_bank_balance}
            />
          </Field>
        </div>

        <div className="flex items-center justify-between rounded-md border border-border bg-background/40 px-3 py-2.5">
          <div>
            <p className="text-xs font-medium text-zinc-200">WhatsApp Cloud API</p>
            <p className="text-[11px] text-zinc-500">
              Phase 3. Leave off to use free one-click wa.me links.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input type="hidden" name="whatsapp_cloud_enabled" value={waCloud ? "on" : ""} />
            <Switch checked={waCloud} onChange={setWaCloud} label="WhatsApp Cloud API" />
          </div>
        </div>

        <FormMessage error={state.error} ok={state.ok} />

        <div className="flex justify-end">
          <SubmitButton variant="primary">Save cafe profile</SubmitButton>
        </div>
      </form>
    </section>
  );
}
