"use client";

import { useActionState } from "react";
import { Gamepad2, Plus } from "lucide-react";
import {
  createGame,
  setGameActive,
  type ActionState,
} from "@/app/(dashboard)/settings/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormMessage, SubmitButton } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Game } from "@/types/database";

export function GameManager({ games }: { games: Game[] }) {
  const [state, action] = useActionState<ActionState, FormData>(createGame, {});

  return (
    <section className="panel">
      <header className="flex items-center gap-2 border-b border-border px-5 py-3">
        <Gamepad2 className="h-4 w-4 text-zinc-500" />
        <div>
          <h3 className="text-sm font-semibold tracking-tight">Games catalog</h3>
          <p className="text-[11px] text-zinc-500">
            Tagged on sessions at the counter to track top-earning titles.
          </p>
        </div>
      </header>

      <form action={action} className="flex flex-wrap items-end gap-2 border-b border-border px-5 py-3">
        <div className="min-w-[180px] flex-1">
          <label className="sr-only" htmlFor="game-title">
            Game title
          </label>
          <Input id="game-title" name="title" placeholder="Add a game title…" maxLength={80} required />
        </div>
        <div className="w-36">
          <label className="sr-only" htmlFor="game-platform">
            Platform
          </label>
          <Input id="game-platform" name="platform" defaultValue="PS5" maxLength={30} />
        </div>
        <SubmitButton variant="secondary">
          <Plus /> Add
        </SubmitButton>
      </form>

      {state.error || state.ok ? (
        <div className="px-5 pt-3">
          <FormMessage error={state.error} ok={state.ok} />
        </div>
      ) : null}

      <ul className="divide-y divide-border">
        {games.map((game) => (
          <li
            key={game.id}
            className={cn(
              "flex items-center gap-3 px-5 py-2.5",
              !game.is_active && "opacity-50",
            )}
          >
            <span className="flex-1 truncate text-sm text-zinc-200">{game.title}</span>
            <Badge className="border-zinc-700 text-zinc-400">{game.platform}</Badge>
            <form action={setGameActive}>
              <input type="hidden" name="id" value={game.id} />
              <input type="hidden" name="active" value={game.is_active ? "false" : "true"} />
              <Button type="submit" variant="ghost" size="sm">
                {game.is_active ? "Archive" : "Restore"}
              </Button>
            </form>
          </li>
        ))}
        {games.length === 0 ? (
          <li className="px-5 py-5 text-sm text-zinc-500">Catalog is empty.</li>
        ) : null}
      </ul>
    </section>
  );
}
