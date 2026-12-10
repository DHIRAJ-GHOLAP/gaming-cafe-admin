'use client';

import { useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { GameCatalogItem, MenuItem } from '@/types/database';

interface GamesTabProps {
  games: GameCatalogItem[];
  currencySymbol: string;
  canEditPricing: boolean;
  onChange: (next: GameCatalogItem[]) => void;
  onNotice: (msg: string, isError?: boolean) => void;
}

export function GamesTab({
  games,
  currencySymbol,
  canEditPricing,
  onChange,
  onNotice,
}: GamesTabProps) {
  const supabase = createClient();
  const [title, setTitle] = useState('');
  const [platform, setPlatform] = useState('PS5');
  const [rate, setRate] = useState('99');
  const [creating, setCreating] = useState(false);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!canEditPricing) {
      onNotice('Only the owner can add a game because a rate is required.', true);
      return;
    }
    setCreating(true);
    const { data, error } = await supabase
      .from('games_catalog')
      .insert({
        title: title.trim(),
        platform: platform.trim() || 'PS5',
        hourly_rate: Number(rate) || 0,
        is_active: true,
      })
      .select()
      .single<GameCatalogItem>();

    setCreating(false);
    if (error || !data) {
      onNotice(error?.message || 'Failed to add game.', true);
      return;
    }

    onChange([...games, data]);
    setTitle('');
    setRate('99');
    onNotice(`Added "${data.title}" to Games Catalog.`);
  }

  async function handleSave(game: GameCatalogItem) {
    const { data, error } = await supabase
      .from('games_catalog')
      .update({
        title: game.title.trim(),
        platform: game.platform.trim(),
        ...(canEditPricing
          ? { hourly_rate: Number(game.hourly_rate) || 0 }
          : {}),
        is_active: game.is_active,
      })
      .eq('id', game.id)
      .select()
      .single<GameCatalogItem>();

    if (error || !data) {
      onNotice(error?.message || 'Failed to save game.', true);
      return;
    }
    onChange(games.map((g) => (g.id === data.id ? data : g)));
    onNotice(`Saved "${data.title}".`);
  }

  async function handleDelete(id: string) {
    const { error } = await supabase.from('games_catalog').delete().eq('id', id);
    if (error) {
      onNotice(error.message, true);
      return;
    }
    onChange(games.filter((g) => g.id !== id));
    onNotice('Game removed from catalog.');
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm uppercase tracking-wider text-zinc-300">
            <Plus className="h-4 w-4 text-emerald-400" />
            Add Game Title
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!canEditPricing && (
            <p className="mb-3 text-xs text-amber-300/80">
              Only the owner can set game rates. You can still edit titles,
              platforms and visibility.
            </p>
          )}
          <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
            <div className="sm:col-span-2 space-y-1">
              <Label>Game Title</Label>
              <Input
                required
                placeholder="e.g. GTA 6, God of War"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Platform</Label>
              <Input
                required
                placeholder="PS5 / Sim"
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Rate ({currencySymbol}/hr)</Label>
              <Input
                type="number"
                min={0}
                required
                disabled={!canEditPricing}
                value={rate}
                onChange={(e) => setRate(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={creating || !canEditPricing}>
              {creating ? 'Adding...' : canEditPricing ? 'Add Game' : 'Owner only'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm uppercase tracking-wider text-zinc-300">
            Catalog Titles ({games.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {games.length === 0 && (
            <p className="text-sm text-zinc-500">
              No games added yet. Add PS5 or Simulator titles above.
            </p>
          )}
          {games.map((game) => (
            <div
              key={game.id}
              className="rounded-lg border border-zinc-800 bg-[#09090B] p-3 flex flex-wrap sm:flex-nowrap items-center gap-3"
            >
              <Input
                className="flex-1 min-w-[180px]"
                value={game.title}
                onChange={(e) =>
                  onChange(
                    games.map((g) =>
                      g.id === game.id ? { ...g, title: e.target.value } : g
                    )
                  )
                }
              />
              <Input
                className="w-28"
                value={game.platform}
                onChange={(e) =>
                  onChange(
                    games.map((g) =>
                      g.id === game.id ? { ...g, platform: e.target.value } : g
                    )
                  )
                }
              />
              <div className="flex items-center gap-1">
                <span className="text-xs text-zinc-500">{currencySymbol}</span>
                <Input
                  className="w-20"
                  type="number"
                  min={0}
                  disabled={!canEditPricing}
                  value={game.hourly_rate}
                  onChange={(e) =>
                    onChange(
                      games.map((g) =>
                        g.id === game.id
                          ? { ...g, hourly_rate: Number(e.target.value) }
                          : g
                      )
                    )
                  }
                />
                <span className="text-xs text-zinc-500">/hr</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChange(
                    games.map((g) =>
                      g.id === game.id ? { ...g, is_active: !g.is_active } : g
                    )
                  )
                }
                className="cursor-pointer"
              >
                <Badge variant={game.is_active ? 'emerald' : 'default'}>
                  {game.is_active ? 'Active' : 'Hidden'}
                </Badge>
              </button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                onClick={() => handleSave(game)}
              >
                <Save className="h-4 w-4 text-emerald-400" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                onClick={() => handleDelete(game.id)}
              >
                <Trash2 className="h-4 w-4 text-rose-400" />
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

interface MenuTabProps {
  items: MenuItem[];
  currencySymbol: string;
  onChange: (next: MenuItem[]) => void;
  onNotice: (msg: string, isError?: boolean) => void;
}

export function MenuTab({
  items,
  currencySymbol,
  onChange,
  onNotice,
}: MenuTabProps) {
  const supabase = createClient();
  const [form, setForm] = useState({
    name: '',
    category: 'Snacks',
    price: '',
    stock_qty: '',
  });
  const [creating, setCreating] = useState(false);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    const { data, error } = await supabase
      .from('menu_items')
      .insert({
        name: form.name.trim(),
        category: form.category.trim() || 'Snacks',
        price: Number(form.price) || 0,
        stock_qty: form.stock_qty === '' ? null : Number(form.stock_qty),
        is_active: true,
      })
      .select()
      .single<MenuItem>();

    setCreating(false);
    if (error || !data) {
      onNotice(error?.message || 'Could not add menu item.', true);
      return;
    }

    onChange([...items, data]);
    setForm({
      name: '',
      category: 'Snacks',
      price: '',
      stock_qty: '',
    });
    onNotice(`Added "${data.name}" to cafe menu.`);
  }

  async function handleSave(item: MenuItem) {
    const { data, error } = await supabase
      .from('menu_items')
      .update({
        name: item.name.trim(),
        category: item.category.trim(),
        price: Number(item.price) || 0,
        stock_qty: item.stock_qty,
        is_active: item.is_active,
      })
      .eq('id', item.id)
      .select()
      .single<MenuItem>();

    if (error || !data) {
      onNotice(error?.message || 'Failed to update menu item.', true);
      return;
    }
    onChange(items.map((m) => (m.id === data.id ? data : m)));
    onNotice(`Saved "${data.name}".`);
  }

  async function handleDelete(id: string) {
    const { error } = await supabase.from('menu_items').delete().eq('id', id);
    if (error) {
      onNotice(error.message, true);
      return;
    }
    onChange(items.filter((m) => m.id !== id));
    onNotice('Menu item removed.');
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm uppercase tracking-wider text-zinc-300">
            <Plus className="h-4 w-4 text-emerald-400" />
            Add Cafe Snack / Beverage
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleAdd}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
          >
            <div className="lg:col-span-2 space-y-1">
              <Label>Item Name</Label>
              <Input
                required
                placeholder="e.g. Red Bull, Masala Maggi, Cold Coffee"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Category</Label>
              <Input
                required
                placeholder="Drinks / Snacks"
                value={form.category}
                onChange={(e) =>
                  setForm((f) => ({ ...f, category: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Price ({currencySymbol})</Label>
              <Input
                type="number"
                min={0}
                required
                value={form.price}
                onChange={(e) =>
                  setForm((f) => ({ ...f, price: e.target.value }))
                }
              />
            </div>
            <div className="flex gap-2 items-end">
              <div className="flex-1 space-y-1">
                <Label>Stock (Opt)</Label>
                <Input
                  type="number"
                  min={0}
                  placeholder="∞"
                  value={form.stock_qty}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, stock_qty: e.target.value }))
                  }
                />
              </div>
              <Button type="submit" disabled={creating}>
                {creating ? 'Adding...' : 'Add'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm uppercase tracking-wider text-zinc-300">
            Menu Items ({items.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {items.length === 0 && (
            <p className="text-sm text-zinc-500">
              No snacks or beverages configured yet.
            </p>
          )}
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-zinc-800 bg-[#09090B] p-3 grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
            >
              <Input
                className="md:col-span-4"
                value={item.name}
                onChange={(e) =>
                  onChange(
                    items.map((m) =>
                      m.id === item.id ? { ...m, name: e.target.value } : m
                    )
                  )
                }
              />
              <Input
                className="md:col-span-3"
                value={item.category}
                onChange={(e) =>
                  onChange(
                    items.map((m) =>
                      m.id === item.id ? { ...m, category: e.target.value } : m
                    )
                  )
                }
              />
              <Input
                type="number"
                min={0}
                className="md:col-span-2 tabular-nums"
                value={item.price}
                onChange={(e) =>
                  onChange(
                    items.map((m) =>
                      m.id === item.id
                        ? { ...m, price: Number(e.target.value) }
                        : m
                    )
                  )
                }
              />
              <Input
                type="number"
                min={0}
                placeholder="∞"
                className="md:col-span-1 tabular-nums"
                value={item.stock_qty ?? ''}
                onChange={(e) =>
                  onChange(
                    items.map((m) =>
                      m.id === item.id
                        ? {
                            ...m,
                            stock_qty:
                              e.target.value === ''
                                ? null
                                : Number(e.target.value),
                          }
                        : m
                    )
                  )
                }
              />
              <div className="md:col-span-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onChange(
                      items.map((m) =>
                        m.id === item.id
                          ? { ...m, is_active: !m.is_active }
                          : m
                      )
                    )
                  }
                  className="cursor-pointer"
                >
                  <Badge variant={item.is_active ? 'emerald' : 'default'}>
                    {item.is_active ? 'Active' : 'Off'}
                  </Badge>
                </button>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  onClick={() => handleSave(item)}
                >
                  <Save className="h-4 w-4 text-emerald-400" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  onClick={() => handleDelete(item.id)}
                >
                  <Trash2 className="h-4 w-4 text-rose-400" />
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
