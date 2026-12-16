import { useLiveQuery } from 'dexie-react-hooks';
import { useShallow } from 'zustand/react/shallow';
import { db, type Lane } from '@/db';
import type { Thread } from '@/lib/types';
import { matchesThread } from '@/lib/utils';
import { useUI } from '@/store/ui';
import { resolveLane } from '@/sync/lanes';

export type BoardData = Record<Lane, Thread[]>;

export function useBoard(): BoardData | undefined {
  const { query, filters } = useUI(useShallow((s) => ({ query: s.query, filters: s.filters })));
  return useLiveQuery(async () => {
    const inboxIds = await db.folders.where('role').equals('inbox').primaryKeys();
    const inbox = inboxIds.length ? await db.threads.where('folderKeys').anyOf(inboxIds).distinct().toArray() : [];
    const rows = await db.lanes.toArray();
    const rowById = new Map(rows.map((r) => [r.threadId, r]));
    const doneIds = rows
      .filter((r) => r.lane === 'done')
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 40)
      .map((r) => r.threadId);
    const done = (await db.threads.bulkGet(doneIds)).filter((t): t is Thread => !!t);

    const q = query.trim().toLowerCase();
    const passes = (t: Thread) =>
      (!filters.unread || t.unread) &&
      (!filters.starred || t.starred) &&
      (!filters.attachments || t.hasAttachments) &&
      (!q || matchesThread(t, q));

    const board: BoardData = { inbox: [], reply: [], waiting: [], later: [], done: [] };
    const seen = new Set<string>();
    for (const t of [...inbox, ...done]) {
      if (seen.has(t.id) || !passes(t)) continue;
      seen.add(t.id);
      board[resolveLane(t, rowById.get(t.id))].push(t);
    }
    for (const lane of Object.values(board)) lane.sort((a, b) => b.date - a.date);
    return board;
  }, [query, filters]);
}
