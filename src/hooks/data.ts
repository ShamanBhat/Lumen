import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { db } from '@/db';
import { rankContacts, type Contact } from '@/lib/contacts';
import { MOTION } from '@/lib/motion';
import type { Account, Folder, Thread } from '@/lib/types';
import { isHexColor, readableOn } from '@/lib/themes';
import { matchesThread } from '@/lib/utils';
import { skyAt, type Sky } from '@/lib/sun';
import { useUI, type View } from '@/store/ui';
import { nextKey } from '@/sync/engine';

export function useAccounts(): Account[] | undefined {
  return useLiveQuery(async () => (await db.accounts.toArray()).sort((a, b) => a.addedAt - b.addedAt), []);
}

export function useFolders(): Folder[] | undefined {
  return useLiveQuery(() => db.folders.toArray(), []);
}

/** False until the view's folder (the inboxes for virtual views) has synced its first page. */
export function useViewSynced(view: View): boolean | undefined {
  const folderId = view.kind === 'folder' ? view.folderId : null;
  return useLiveQuery(async () => {
    const ids = folderId ? [folderId] : await db.folders.where('role').equals('inbox').primaryKeys();
    if (!ids.length) return false;
    const metas = await db.meta.bulkGet(ids.map((id) => nextKey(String(id))));
    return metas.every((m) => m !== undefined);
  }, [folderId]);
}

/** Folder ids of every account's Trash. */
export function useTrashIds(): Set<string> {
  return useLiveQuery(async () => new Set(await db.folders.where('role').equals('trash').primaryKeys()), []) ?? NO_IDS;
}
const NO_IDS = new Set<string>();

export function useStarredCount(): number {
  return (
    useLiveQuery(async () => {
      const trash = new Set(await db.folders.where('role').equals('trash').primaryKeys());
      return db.threads.filter((t) => t.starred && !t.folderKeys.some((k) => trash.has(k))).count();
    }, []) ?? 0
  );
}

export function useContacts(): Contact[] | undefined {
  return useLiveQuery(async () => {
    const [threads, accounts] = await Promise.all([db.threads.toArray(), db.accounts.toArray()]);
    const own = new Set(accounts.map((a) => a.email.toLowerCase()));
    return rankContacts(
      threads.flatMap((t) => t.participants.map((address) => ({ address, date: t.date }))),
      own,
    );
  }, []);
}

export function useThreadList(): Thread[] | undefined {
  const { view, query, filters, searchResults } = useUI(
    useShallow((s) => ({ view: s.view, query: s.query, filters: s.filters, searchResults: s.searchResults })),
  );
  return useLiveQuery(async () => {
    let threads: Thread[];
    if (searchResults) {
      threads = (await db.threads.bulkGet(searchResults)).filter((t): t is Thread => !!t);
    } else if (view.kind === 'folder') {
      threads = await db.threads.where('folderKeys').equals(view.folderId).toArray();
    } else if (view.kind === 'starred') {
      const trash = new Set(await db.folders.where('role').equals('trash').primaryKeys());
      threads = await db.threads.filter((t) => t.starred && !t.folderKeys.some((k) => trash.has(k))).toArray();
    } else {
      const inboxIds = await db.folders.where('role').equals('inbox').primaryKeys();
      threads = inboxIds.length ? await db.threads.where('folderKeys').anyOf(inboxIds).distinct().toArray() : [];
      if (view.kind === 'unread') threads = threads.filter((t) => t.unread);
    }
    const q = query.trim().toLowerCase();
    return threads
      .filter(
        (t) =>
          (!filters.unread || t.unread) &&
          (!filters.starred || t.starred) &&
          (!filters.attachments || t.hasAttachments) &&
          (!q || !!searchResults || matchesThread(t, q)),
      )
      .sort((a, b) => b.date - a.date);
  }, [view, query, filters, searchResults]);
}

export function useSelectedThread(pinnedId?: string): Thread | undefined {
  const selectedId = useUI((s) => s.selectedThreadId);
  const id = pinnedId ?? selectedId;
  return useLiveQuery(() => (id ? db.threads.get(id) : undefined), [id]);
}

export function useIsDark(): boolean {
  const theme = useUI((s) => s.theme);
  const sky = useSky(useUI((s) => s.palette) === 'daylight');
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystemDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  // Daylight ignores the mode setting: dark once the sun has set.
  if (sky) return sky.body === 'moon';
  return theme === 'dark' || (theme === 'system' && systemDark);
}

/** Current sun/moon position, refreshed every minute while `enabled`. */
export function useSky(enabled: boolean): Sky | null {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, [enabled]);
  return useMemo(() => (enabled ? skyAt(new Date(now)) : null), [enabled, now]);
}

export function useApplyTheme(): Sky | null {
  const dark = useIsDark();
  const palette = useUI((s) => s.palette);
  const accent = useUI((s) => s.accent);
  const sky = useSky(palette === 'daylight');
  const phase = sky?.phase;
  const applied = useRef<{ dark: boolean; palette: string; phase?: string } | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      root.classList.toggle('dark', dark);
      root.dataset.mode = dark ? 'dark' : 'light';
      if (phase) root.dataset.sky = phase;
      else delete root.dataset.sky;
      root.dataset.palette = palette;
      if (accent && isHexColor(accent)) {
        delete root.dataset.accent;
        root.style.setProperty('--accent', accent);
        root.style.setProperty('--accent-fg', readableOn(accent));
      } else {
        root.style.removeProperty('--accent');
        root.style.removeProperty('--accent-fg');
        if (accent) root.dataset.accent = accent;
        else delete root.dataset.accent;
      }
      syncThemeColor(getComputedStyle(root).getPropertyValue('--chrome').trim());
    };
    const prev = applied.current;
    applied.current = { dark, palette, phase };
    // Fade mode/palette/sky switches; first paint and live accent picking apply instantly.
    const fade = !!prev && (prev.dark !== dark || prev.palette !== palette || prev.phase !== phase);
    if (!fade || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      apply();
      return;
    }
    root.style.setProperty('--wallpaper-prev', getComputedStyle(document.body).backgroundImage);
    // Reflow so a switch made mid-fade restarts the wallpaper animation.
    void root.offsetWidth;
    root.classList.add('theme-fade');
    apply();
    const end = () => {
      root.classList.remove('theme-fade');
      root.style.removeProperty('--wallpaper-prev');
    };
    const timer = setTimeout(end, MOTION.snappy.duration * 1000 + 80);
    return () => {
      clearTimeout(timer);
      end();
    };
  }, [dark, palette, accent, phase]);

  return sky;
}

/** Replaces the media-scoped startup tags with one tag so a manual mode overrides the OS setting. */
function syncThemeColor(color: string) {
  if (!color) return;
  const tags = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  tags.forEach((t, i) => i > 0 && t.remove());
  const meta = tags[0] ?? document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'theme-color' }));
  meta.removeAttribute('media');
  meta.content = color;
}
