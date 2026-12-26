export type ProviderKind = 'gmail' | 'outlook';

export interface Address {
  name?: string;
  email: string;
}

export interface Account {
  id: string;
  provider: ProviderKind;
  email: string;
  name: string;
  color: string;
  addedAt: number;
  demo?: boolean;
}

export type FolderRole = 'inbox' | 'starred' | 'important' | 'drafts' | 'sent' | 'archive' | 'spam' | 'trash' | 'custom';

export interface Folder {
  /** `${accountId}:${remoteId}` */
  id: string;
  accountId: string;
  remoteId: string;
  name: string;
  role: FolderRole;
  unread?: number;
}

export interface Thread {
  id: string;
  accountId: string;
  remoteId: string;
  subject: string;
  snippet: string;
  participants: Address[];
  date: number;
  unread: boolean;
  starred: boolean;
  hasAttachments: boolean;
  /** Folder ids (same format as Folder.id) this thread currently belongs to. */
  folderKeys: string[];
  messageRemoteIds: string[];
  messageCount: number;
}

export interface AttachmentMeta {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  inline?: boolean;
  contentId?: string;
}

export interface Message {
  id: string;
  threadId: string;
  accountId: string;
  remoteId: string;
  from: Address;
  to: Address[];
  cc: Address[];
  date: number;
  subject: string;
  html?: string;
  text?: string;
  snippet: string;
  attachments: AttachmentMeta[];
  headerMessageId?: string;
  references?: string;
  unread: boolean;
}

export interface OutgoingAttachment {
  filename: string;
  mimeType: string;
  base64: string;
}

export interface ReplyRef {
  threadRemoteId: string;
  messageRemoteId: string;
  headerMessageId?: string;
  references?: string;
}

export interface Draft {
  accountId: string;
  to: Address[];
  cc: Address[];
  bcc: Address[];
  subject: string;
  html: string;
  text: string;
  attachments: OutgoingAttachment[];
  replyTo?: ReplyRef;
}

export type ThreadAction = 'archive' | 'trash' | 'moveToInbox' | 'markRead' | 'markUnread' | 'star' | 'unstar';

/** Gmail adds/removes labels; Outlook folders are exclusive, so every change is a move there. */
export interface LabelChange {
  mode: 'add' | 'remove' | 'move';
  folderRemoteId: string;
  /** Folder the thread leaves on `move` (Gmail only). */
  fromRemoteId?: string;
}
