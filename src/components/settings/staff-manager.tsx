"use client";

import { useActionState, useEffect, useState } from "react";
import { Pencil, Plus, ShieldCheck, UserCog } from "lucide-react";
import {
  inviteStaff,
  updateStaff,
  type ActionState,
} from "@/app/(dashboard)/settings/actions";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { FormMessage, SubmitButton } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Badge, Switch } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Profile } from "@/types/database";

export function StaffManager({ staff, mode }: { staff: Profile[]; mode: "demo" | "supabase" }) {
  const [editing, setEditing] = useState<Profile | "new" | null>(null);

  return (
    <section className="panel">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3">
        <div className="flex items-center gap-2">
          <UserCog className="h-4 w-4 text-zinc-500" />
          <div>
            <h3 className="text-sm font-semibold tracking-tight">Staff &amp; discount caps</h3>
            <p className="text-[11px] text-zinc-500">
              Sub-Admins are capped here and blocked by RLS from finance, settings and audit.
            </p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setEditing("new")}>
          <Plus /> Add staff
        </Button>
      </header>

      <ul className="divide-y divide-border">
        {staff.map((member) => (
          <li key={member.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 truncate text-sm text-zinc-200">
                {member.full_name}
                {member.role === "owner" ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                ) : null}
              </p>
              <p className="truncate text-[11px] text-zinc-500">
                {member.email ?? member.id.slice(0, 8)}
              </p>
            </div>
            <Badge
              className={cn(
                member.role === "owner"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-zinc-700 text-zinc-400",
              )}
            >
              {member.role === "owner" ? "Owner" : "Sub-admin"}
            </Badge>
            <span className="num w-24 text-right text-xs text-zinc-400">
              {member.role === "owner"
                ? "unlimited"
                : member.can_apply_discount
                  ? `cap ${member.max_discount_percent}%`
                  : "no discounts"}
            </span>
            {!member.is_active ? (
              <Badge className="border-rose-500/40 text-rose-300">Inactive</Badge>
            ) : null}
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Edit ${member.full_name}`}
              onClick={() => setEditing(member)}
            >
              <Pencil />
            </Button>
          </li>
        ))}
        {staff.length === 0 ? (
          <li className="px-5 py-5 text-sm text-zinc-500">No staff accounts.</li>
        ) : null}
      </ul>

      {editing === "new" ? (
        <InviteDialog mode={mode} onClose={() => setEditing(null)} />
      ) : editing ? (
        <StaffDialog key={editing.id} member={editing} onClose={() => setEditing(null)} />
      ) : null}
    </section>
  );
}

function StaffDialog({ member, onClose }: { member: Profile; onClose: () => void }) {
  const [state, action] = useActionState<ActionState, FormData>(updateStaff, {});
  const [canDiscount, setCanDiscount] = useState(member.can_apply_discount);
  const [active, setActive] = useState(member.is_active);

  useEffect(() => {
    if (state.ok) onClose();
  }, [state.ok, onClose]);

  return (
    <Modal open onClose={onClose} title={`Edit ${member.full_name}`} description="Role, discount cap and access.">
      <form action={action} className="space-y-4">
        <input type="hidden" name="id" value={member.id} />
        <Field label="Full name">
          <Input name="full_name" required maxLength={60} defaultValue={member.full_name} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Role">
            <Select name="role" defaultValue={member.role}>
              <option value="sub_admin">Sub-Admin</option>
              <option value="owner">Owner</option>
            </Select>
          </Field>
          <Field label="Max discount %" hint="Owner-only field; ignored for owners.">
            <Input
              name="max_discount_percent"
              type="number"
              min={0}
              max={100}
              step="0.5"
              defaultValue={member.max_discount_percent}
            />
          </Field>
        <Field label="New password" hint="Leave blank to keep current. Minimum 8 characters.">
          <Input name="new_password" type="password" minLength={8} placeholder="••••••••" />
        </Field>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between rounded-md border border-border bg-background/40 px-3 py-2">
            <span className="text-xs text-zinc-300">Can apply discounts</span>
            <div>
              <input type="hidden" name="can_apply_discount" value={canDiscount ? "on" : ""} />
              <Switch checked={canDiscount} onChange={setCanDiscount} label="Can apply discounts" />
            </div>
          </div>
          <div className="flex items-center justify-between rounded-md border border-border bg-background/40 px-3 py-2">
            <span className="text-xs text-zinc-300">Active account</span>
            <div>
              <input type="hidden" name="is_active" value={active ? "on" : ""} />
              <Switch checked={active} onChange={setActive} label="Active account" />
            </div>
          </div>
        </div>

        <FormMessage error={state.error} />

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <SubmitButton variant="primary">Save staff</SubmitButton>
        </div>
      </form>
    </Modal>
  );
}

function InviteDialog({ mode, onClose }: { mode: "demo" | "supabase"; onClose: () => void }) {
  const [state, action] = useActionState<ActionState, FormData>(inviteStaff, {});

  useEffect(() => {
    if (state.ok) onClose();
  }, [state.ok, onClose]);

  return (
    <Modal
      open
      onClose={onClose}
      title="Add staff account"
      description={
        mode === "demo"
          ? "Demo mode: the account is added to this local session only."
          : "Creates a confirmed Supabase auth user with the password you set. Share it privately."
      }
    >
      <form action={action} className="space-y-4">
        <Field label="Full name">
          <Input name="full_name" required maxLength={60} placeholder="Rahul Sharma" />
        </Field>
        <Field label="Login email">
          <Input name="email" type="email" required placeholder="rahul@cafe.com" />
        </Field>
        <Field label="Temporary password" hint="Minimum 8 characters.">
          <Input name="password" type="text" minLength={8} required placeholder="change-me-123" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Role">
            <Select name="role" defaultValue="sub_admin">
              <option value="sub_admin">Sub-Admin</option>
              <option value="owner">Owner</option>
            </Select>
          </Field>
          <Field label="Max discount %">
            <Input name="max_discount_percent" type="number" min={0} max={100} step="0.5" defaultValue={10} />
          </Field>
        </div>

        <FormMessage error={state.error} ok={state.ok} />

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <SubmitButton variant="primary">Create account</SubmitButton>
        </div>
      </form>
    </Modal>
  );
}
