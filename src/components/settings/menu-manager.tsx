"use client";

import { useActionState, useEffect, useState } from "react";
import { Coffee, Pencil, Plus } from "lucide-react";
import {
  saveMenuItem,
  setMenuItemActive,
  type ActionState,
} from "@/app/(dashboard)/settings/actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { FormMessage, SubmitButton } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/utils";
import type { MenuItem } from "@/types/database";

export function MenuManager({ menu }: { menu: MenuItem[] }) {
  const [editing, setEditing] = useState<MenuItem | "new" | null>(null);

  return (
    <section className="panel">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3">
        <div className="flex items-center gap-2">
          <Coffee className="h-4 w-4 text-zinc-500" />
          <div>
            <h3 className="text-sm font-semibold tracking-tight">Food &amp; snacks menu</h3>
            <p className="text-[11px] text-zinc-500">
              {menu.filter((m) => m.is_active).length} live items · added straight to seat tabs.
            </p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setEditing("new")}>
          <Plus /> Add item
        </Button>
      </header>

      <ul className="divide-y divide-border">
        <li className="hidden grid-cols-[1.6fr_0.9fr_0.6fr_0.6fr_auto] gap-2 px-5 py-2 text-[10px] uppercase tracking-[0.14em] text-zinc-600 sm:grid">
          <span>Item</span>
          <span>Category</span>
          <span className="text-right">Price</span>
          <span className="text-right">Stock</span>
          <span className="text-right">Actions</span>
        </li>
        {menu.map((item) => (
          <li
            key={item.id}
            className={cn(
              "grid grid-cols-1 items-center gap-2 px-5 py-2.5 sm:grid-cols-[1.6fr_0.9fr_0.6fr_0.6fr_auto]",
              !item.is_active && "opacity-50",
            )}
          >
            <span className="truncate text-sm text-zinc-200">{item.name}</span>
            <span className="text-xs text-zinc-400">{item.category}</span>
            <span className="num text-xs text-zinc-300 sm:text-right">₹{item.price}</span>
            <span className="num text-xs text-zinc-500 sm:text-right">
              {item.stock_qty === null ? "—" : item.stock_qty}
            </span>
            <div className="flex items-center gap-1 sm:justify-end">
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Edit ${item.name}`}
                onClick={() => setEditing(item)}
              >
                <Pencil />
              </Button>
              <form action={setMenuItemActive}>
                <input type="hidden" name="id" value={item.id} />
                <input type="hidden" name="active" value={item.is_active ? "false" : "true"} />
                <Button type="submit" variant="ghost" size="sm">
                  {item.is_active ? "Archive" : "Restore"}
                </Button>
              </form>
            </div>
          </li>
        ))}
        {menu.length === 0 ? (
          <li className="px-5 py-5 text-sm text-zinc-500">No menu items yet.</li>
        ) : null}
      </ul>

      {editing ? (
        <MenuDialog
          key={editing === "new" ? "new" : editing.id}
          item={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </section>
  );
}

function MenuDialog({ item, onClose }: { item: MenuItem | null; onClose: () => void }) {
  const [state, action] = useActionState<ActionState, FormData>(saveMenuItem, {});

  useEffect(() => {
    if (state.ok) onClose();
  }, [state.ok, onClose]);

  return (
    <Modal
      open
      onClose={onClose}
      title={item ? `Edit ${item.name}` : "Add menu item"}
      description="Prices are snapshotted onto orders, so edits never change past bills."
    >
      <form action={action} className="space-y-4">
        {item ? <input type="hidden" name="id" value={item.id} /> : null}
        <Field label="Item name">
          <Input name="name" required maxLength={60} defaultValue={item?.name ?? ""} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Category">
            <Input
              name="category"
              defaultValue={item?.category ?? "Snacks"}
              maxLength={30}
              required
            />
          </Field>
          <Field label="Price">
            <Input
              name="price"
              type="number"
              min={0}
              step="1"
              required
              defaultValue={item?.price ?? 0}
            />
          </Field>
          <Field label="Stock" hint="Blank = untracked">
            <Input
              name="stock_qty"
              type="number"
              min={0}
              step="1"
              defaultValue={item?.stock_qty ?? ""}
            />
          </Field>
        </div>

        <FormMessage error={state.error} />

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <SubmitButton variant="primary">{item ? "Save item" : "Add item"}</SubmitButton>
        </div>
      </form>
    </Modal>
  );
}
