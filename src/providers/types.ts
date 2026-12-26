import type { AttachmentMeta, Draft, Folder, LabelChange, Message, Thread, ThreadAction } from '@/lib/types';

export interface ThreadPage {
  threads: Thread[];
  nextPageToken?: string;
}

export type PurgeRef = Pick<Thread, 'remoteId' | 'messageRemoteIds'>;

export interface SendResult {
  threadRemoteId?: string;
}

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
  /** Sends through the saved draft when `draftId` is given, so the draft disappears with it. */
  send(draft: Draft, draftId?: string): Promise<SendResult>;
  getAttachment(message: Message, attachment: AttachmentMeta): Promise<Blob>;
  /** Creates or updates a server-side draft and returns its id. */
  saveDraft(draft: Draft, draftId?: string): Promise<string>;
  deleteDraft(draftId: string): Promise<void>;
  /** The editable draft in a thread from the Drafts folder. */
  getDraft(thread: Thread): Promise<{ draftId: string; draft: Draft } | null>;
  createFolder(name: string): Promise<Folder>;
  label(thread: Thread, change: LabelChange): Promise<void>;
}
