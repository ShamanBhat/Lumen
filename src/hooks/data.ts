import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { db } from '@/db';
import { MOTION } from '@/lib/motion';
import type { Account, Folder, Thread } from '@/lib/types';
import { isHexColor, readableOn } from '@/lib/themes';
import { matchesThread } from '@/lib/utils';
import { useUI } from '@/store/ui';

export function useAccounts(): Account[] | undefined {
  return useLiveQuery(async () => (await db.accounts.toArray()).sort((a, b) => a.addedAt - b.addedAt), []);
}

export function useFolders(): Folder[] | undefined {
  return useLiveQuery(() => db.folders.toArray(), []);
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
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystemDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return theme === 'dark' || (theme === 'system' && systemDark);
}

export function useApplyTheme() {
  const dark = useIsDark();
  const palette = useUI((s) => s.palette);
  const accent = useUI((s) => s.accent);
  const applied = useRef<{ dark: boolean; palette: string } | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      root.classList.toggle('dark', dark);
      root.dataset.mode = dark ? 'dark' : 'light';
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
    applied.current = { dark, palette };
    // Fade mode/palette switches; first paint and live accent picking apply instantly.
    const fade = !!prev && (prev.dark !== dark || prev.palette !== palette);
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
  }, [dark, palette, accent]);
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
