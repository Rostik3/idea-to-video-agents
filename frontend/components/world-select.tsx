'use client';

import { useEffect, useState } from 'react';
import { api, type World } from '@/lib/api';

/**
 * The story world a page works in (Knowledge, Characters). Read from `?world=` so links from a run open the right
 * world; otherwise the most recently created world. Changing it updates the URL without a navigation.
 */
export function useWorld() {
  const [worlds, setWorlds] = useState<World[]>([]);
  const [world, setWorld] = useState<string | null>(null);

  useEffect(() => {
    api<World[]>('/worlds').then((list) => {
      setWorlds(list);
      const fromUrl = new URLSearchParams(window.location.search).get('world');
      setWorld(list.some((w) => w.id === fromUrl) ? fromUrl : (list[0]?.id ?? null));
    });
  }, []);

  const select = (id: string) => {
    setWorld(id);
    const url = new URL(window.location.href);
    url.searchParams.set('world', id);
    window.history.replaceState(null, '', url);
  };

  return { worlds, world, select };
}

export function WorldSelect({ worlds, world, onSelect }: { worlds: World[]; world: string | null; onSelect: (id: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted">Story world</span>
      <select className="rounded-lg border border-line bg-panel px-2 py-1.5" value={world ?? ''} onChange={(e) => onSelect(e.target.value)}>
        {worlds.map((w) => (
          <option key={w.id} value={w.id}>
            {w.title}
          </option>
        ))}
      </select>
    </label>
  );
}
