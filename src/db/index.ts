import Dexie, { type Table } from 'dexie';
import type { Account, Draft, Folder, LabelChange, Message, Thread, ThreadAction } from '@/lib/types';
import type { PurgeRef } from '@/providers/types';

export type OutboxOp = {
  id?: number;
  accountId: string;
  createdAt: number;
  attempts: number;
  lastError?: string;
} & (
  | { kind: 'modify'; threadId: string; action: ThreadAction }
  | { kind: 'send'; draft: Draft; draftId?: string }
  | { kind: 'label'; threadId: string; change: LabelChange }
  | { kind: 'deleteDraft'; draftId: string }
  // Carries the remote ids because the local thread is already gone.
  | ({ kind: 'purge'; threadId: string } & PurgeRef)
);

export type Lane = 'inbox' | 'reply' | 'waiting' | 'later' | 'done';

export interface LaneRow {
  threadId: string;
  accountId: string;
  lane: Exclude<Lane, 'inbox'>;
  updatedAt: number;
}

export interface MetaRow {
  key: string;
  value: unknown;
}

class LumenDB extends Dexie {
  accounts!: Table<Account, string>;
  folders!: Table<Folder, string>;
  threads!: Table<Thread, string>;
  messages!: Table<Message, string>;
  outbox!: Table<OutboxOp, number>;
  meta!: Table<MetaRow, string>;
  lanes!: Table<LaneRow, string>;

  constructor() {
    super('lumen');
    this.version(1).stores({
      accounts: 'id',
      folders: 'id, accountId, role',
      threads: 'id, accountId, date, *folderKeys',
      messages: 'id, threadId, accountId',
      outbox: '++id, accountId',
      meta: 'key',
    });
    this.version(2).stores({ lanes: 'threadId, lane, accountId' });
  }
}

export const db = new LumenDB();
