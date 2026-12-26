import { useEffect } from 'react';
import { tinykeys } from 'tinykeys';
import { db } from '@/db';
import { openReply, type ReplyMode } from '@/features/composer/replies';
import type { Thread, ThreadAction } from '@/lib/types';
import { useUI, type View } from '@/store/ui';
import { archiveOrRestore, isTrashed, runBulkAction, runThreadAction, trashOrPurge } from '@/sync/actions';
import { LANES, moveManyToLane, moveToLane } from '@/sync/lanes';

function isEditable(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
}

export function useGlobalShortcuts() {
  useEffect(() => {
    const ui = useUI.getState;
    const blocked = () => ui().paletteOpen || ui().settingsOpen || !!ui().purgeId || !!ui().labelMenu;

    // Single-key shortcuts are ignored while typing or when a modal is open.
    const guard = (fn: () => unknown) => (e: KeyboardEvent) => {
      if (isEditable(e.target) || blocked()) return;
      e.preventDefault();
      void fn();
    };

    const current = async (): Promise<Thread | undefined> => {
      const id = ui().selectedThreadId;
      return id ? db.threads.get(id) : undefined;
    };

    const checked = async () => (await db.threads.bulkGet(ui().selectedIds)).filter((t): t is Thread => !!t);

    // With a multi-selection, the action applies to all of it.
    const bulk =
      (pick: (ts: Thread[]) => ThreadAction | Promise<ThreadAction>, removes = false) =>
      async () => {
        const ts = await checked();
        if (!ts.length) return false;
        await runBulkAction(ts, await pick(ts));
        if (removes) ui().clearSelection();
        return true;
      };

    const or = (a: () => Promise<boolean>, b: () => Promise<unknown>) => async () => {
      if (!(await a())) await b();
    };

    const labelMenu = (mode: 'label' | 'move') => () => {
      const { selectedIds, selectedThreadId, openLabelMenu } = ui();
      const threadIds = selectedIds.length ? selectedIds : selectedThreadId ? [selectedThreadId] : [];
      if (threadIds.length) openLabelMenu({ mode, threadIds });
    };

    const move = (delta: number) => {
      const { visibleIds, selectedThreadId, select } = ui();
      if (!visibleIds.length) return;
      const i = selectedThreadId ? visibleIds.indexOf(selectedThreadId) : -1;
      select(visibleIds[i === -1 ? 0 : Math.max(0, Math.min(visibleIds.length - 1, i + delta))]);
    };

    const act = (action: ThreadAction | ((t: Thread) => ThreadAction)) => async () => {
      const t = await current();
      if (t) await runThreadAction(t, typeof action === 'function' ? action(t) : action);
    };

    const withThread = (fn: (t: Thread) => Promise<void>) => async () => {
      const t = await current();
      if (t) await fn(t);
    };

    const reply = (mode: ReplyMode) => async () => {
      const t = await current();
      if (t) await openReply(t, mode);
    };

    const go = (view: View) => () => {
      ui().setLayout('classic');
      ui().setView(view);
    };

    const laneKeys = Object.fromEntries(
      LANES.map((l) => [
        l.key,
        guard(async () => {
          const ts = await checked();
          if (ts.length) {
            await moveManyToLane(ts, l.id);
            ui().clearSelection();
            return;
          }
          const t = await current();
          if (t) await moveToLane(t, l.id);
        }),
      ]),
    );

    return tinykeys(window, {
      ...laneKeys,
      v: guard(() => {
        const { layout, homeLayout, setLayout } = ui();
        setLayout(layout !== 'classic' ? 'classic' : homeLayout === 'classic' ? 'board' : homeLayout);
      }),
      'g b': guard(() => ui().setLayout('board')),
      '$mod+k': (e) => {
        e.preventDefault();
        ui().setPaletteOpen(!ui().paletteOpen);
      },
      '$mod+,': (e) => {
        e.preventDefault();
        ui().openSettings();
      },
      k: guard(() => move(1)),
      j: guard(() => move(-1)),
      ArrowDown: guard(() => move(1)),
      ArrowUp: guard(() => move(-1)),
      ArrowRight: (e) => ui().layout === 'focus' && guard(() => move(1))(e),
      ArrowLeft: (e) => ui().layout === 'focus' && guard(() => move(-1))(e),
      '$mod+\\': (e) => {
        e.preventDefault();
        ui().setSidebarCollapsed(!ui().sidebarCollapsed);
      },
      '$mod+a': (e) => {
        if (isEditable(e.target) || blocked() || !ui().visibleIds.length) return;
        e.preventDefault();
        ui().setSelection([...ui().visibleIds], ui().selectedThreadId);
      },
      x: guard(() => {
        const { selectedThreadId, selectedIds, setSelection } = ui();
        if (!selectedThreadId) return;
        const has = selectedIds.includes(selectedThreadId);
        setSelection(
          has ? selectedIds.filter((id) => id !== selectedThreadId) : [...selectedIds, selectedThreadId],
          selectedThreadId,
        );
      }),
      l: guard(labelMenu('label')),
      m: guard(labelMenu('move')),
      e: guard(
        or(
          bulk(async (ts) => ((await Promise.all(ts.map(isTrashed))).every(Boolean) ? 'moveToInbox' : 'archive'), true),
          withThread(archiveOrRestore),
        ),
      ),
      'Shift+#': guard(
        or(
          bulk(() => 'trash', true),
          withThread(trashOrPurge),
        ),
      ),
      Delete: guard(
        or(
          bulk(() => 'trash', true),
          withThread(trashOrPurge),
        ),
      ),
      // The Mac "delete" key reports Backspace.
      Backspace: guard(
        or(
          bulk(() => 'trash', true),
          withThread(trashOrPurge),
        ),
      ),
      s: guard(
        or(
          bulk((ts) => (ts.every((t) => t.starred) ? 'unstar' : 'star')),
          act((t) => (t.starred ? 'unstar' : 'star')),
        ),
      ),
      u: guard(
        or(
          bulk((ts) => (ts.some((t) => t.unread) ? 'markRead' : 'markUnread')),
          act((t) => (t.unread ? 'markRead' : 'markUnread')),
        ),
      ),
      r: guard(reply('reply')),
      a: guard(reply('replyAll')),
      f: guard(reply('forward')),
      c: guard(() => ui().openComposer()),
      '/': guard(() => document.getElementById('search-input')?.focus()),
      'Shift+?': guard(() => ui().openSettings('shortcuts')),
      'g i': guard(go({ kind: 'inbox' })),
      'g u': guard(go({ kind: 'unread' })),
      'g s': guard(go({ kind: 'starred' })),
      Escape: (e) => {
        if (isEditable(e.target) || blocked()) return;
        if (ui().selectedIds.length) return ui().clearSelection();
        if (ui().composer) return;
        ui().select(null);
      },
    });
  }, []);
}
