import type { AttachmentMeta, Draft, Folder, Message, Thread, ThreadAction } from '@/lib/types';

export interface ThreadPage {
  threads: Thread[];
  nextPageToken?: string;
}

export type PurgeRef = Pick<Thread, 'remoteId' | 'messageRemoteIds'>;

export interface MailProvider {
  /** True when listThreads returns every message/label of a thread (Gmail); false when only the listed folder's messages are known (Graph). */
  readonly completeThreads: boolean;
  listFolders(): Promise<Folder[]>;
  listThreads(folder: Folder | undefined, opts?: { pageToken?: string; query?: string }): Promise<ThreadPage>;
  search(query: string): Promise<ThreadPage>;
  getThread(thread: Thread): Promise<Message[]>;
  modify(thread: Thread, action: ThreadAction): Promise<void>;
  /** Permanently deletes a thread (only offered from Trash). */
  purge(ref: PurgeRef): Promise<void>;
  send(draft: Draft): Promise<void>;
  getAttachment(message: Message, attachment: AttachmentMeta): Promise<Blob>;
}
