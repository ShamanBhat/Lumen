import { classifyThreads, type TriageLabel } from '@/ai';
import { db, type Lane, type LaneRow } from '@/db';
import type { Thread } from '@/lib/types';
import { displayName, errorMessage } from '@/lib/utils';
import { aiReady, toast, useUI } from '@/store/ui';
import { runThreadAction } from './actions';
import { applyThreadAction } from './outbox';
import { heuristicLabel } from './triage';

export type { Lane } from '@/db';

export const LANES: { id: Lane; title: string; hint: string; color: string; key: string }[] = [
  { id: 'inbox', title: 'Inbox', hint: 'New & untriaged', color: '#2383e2', key: '1' },
  { id: 'reply', title: 'To reply', hint: 'Needs your response', color: '#e16259', key: '2' },
  { id: 'waiting', title: 'Waiting on', hint: 'Returns when they reply', color: '#cb912f', key: '3' },
  { id: 'later', title: 'Read later', hint: 'Newsletters, docs, receipts', color: '#9065b0', key: '4' },
  { id: 'done', title: 'Done', hint: 'Archived', color: '#448361', key: '5' },
];

export const laneTitle = (lane: Lane) => LANES.find((l) => l.id === lane)!.title;

/** A new unread message bounces "Waiting on" and "Done" threads back to the inbox. */
export function resolveLane(thread: Thread, row?: LaneRow): Lane {
  if (!row) return 'inbox';
  if ((row.lane === 'waiting' || row.lane === 'done') && thread.unread && thread.date > row.updatedAt) return 'inbox';
  return row.lane;
}

export async function moveToLane(thread: Thread, lane: Lane, opts: { silent?: boolean } = {}) {
  const prev = resolveLane(thread, await db.lanes.get(thread.id));
  if (prev === lane) return;

  if (lane === 'done') {
    await runThreadAction(thread, 'archive', { silent: true });
  } else {
    if (prev === 'done') await applyThreadAction((await db.threads.get(thread.id)) ?? thread, 'moveToInbox');
    if (lane === 'inbox') await db.lanes.delete(thread.id);
    else await db.lanes.put({ threadId: thread.id, accountId: thread.accountId, lane, updatedAt: Date.now() });
  }

  if (!opts.silent) {
    toast(`Moved to ${laneTitle(lane)}`, {
      action: {
        label: 'Undo',
        run: async () => {
          const current = await db.threads.get(thread.id);
          if (current) await moveToLane(current, prev, { silent: true });
        },
      },
    });
  }
}

/** Moves the multi-selection with one undo toast. */
export async function moveManyToLane(threads: Thread[], lane: Lane) {
  if (threads.length === 1) return moveToLane(threads[0], lane);
  const rows = await db.lanes.bulkGet(threads.map((t) => t.id));
  const prev = threads.map((t, i) => resolveLane(t, rows[i]));
  await Promise.all(threads.map((t) => moveToLane(t, lane, { silent: true })));
  toast(`${threads.length} conversations moved to ${laneTitle(lane)}`, {
    action: {
      label: 'Undo',
      run: async () => {
        for (const [i, t] of threads.entries()) {
          const current = await db.threads.get(t.id);
          if (current) await moveToLane(current, prev[i], { silent: true });
        }
      },
    },
  });
}

/** Sorts untriaged inbox threads into lanes, with AI when it's set up, otherwise (or if it fails) with rules. */
export async function autoSort(inbox: Thread[]) {
  const batch = inbox.slice(0, 30);
  if (!batch.length) return toast('Inbox is already sorted ✨');
  const accounts = new Map((await db.accounts.toArray()).map((a) => [a.id, a.email.toLowerCase()]));
  const heuristics = () => batch.map((t) => heuristicLabel(t, accounts.get(t.accountId) ?? ''));
  let useAi = aiReady(useUI.getState());

  let labels: TriageLabel[];
  let failed = '';
  try {
    labels = useAi
      ? await classifyThreads(
          batch.map((t) => {
            const last = t.participants[t.participants.length - 1];
            return {
              from: last ? `${displayName(last)} <${last.email}>` : '',
              subject: t.subject,
              snippet: t.snippet,
              lastFromMe: last?.email.toLowerCase() === accounts.get(t.accountId),
            };
          }),
        )
      : heuristics();
  } catch (e) {
    failed = errorMessage(e);
    useAi = false;
    labels = heuristics();
  }

  const rows: LaneRow[] = [];
  batch.forEach((t, i) => {
    const label = labels[i];
    if (label !== 'keep') rows.push({ threadId: t.id, accountId: t.accountId, lane: label, updatedAt: Date.now() });
  });
  await db.lanes.bulkPut(rows);
  const how = useAi ? ' with AI' : failed ? ` with rules (AI failed: ${failed})` : ' with rules';
  toast(`Sorted ${rows.length} of ${batch.length} conversations${how}`, {
    action: { label: 'Undo', run: () => void db.lanes.bulkDelete(rows.map((r) => r.threadId)) },
  });
}
