import type { Account, AttachmentMeta, Draft, Folder, FolderRole, Message, Thread, ThreadAction } from '@/lib/types';
import { fkey, htmlToText, uniqByLast } from '@/lib/utils';
import { createDemoThreads, DEMO_ME, type DemoMessage, type DemoThread } from './demo-data';
import type { MailProvider, ThreadPage } from './types';

const FOLDERS: [string, string, FolderRole][] = [
  ['INBOX', 'Inbox', 'inbox'],
  ['STARRED', 'Starred', 'starred'],
  ['IMPORTANT', 'Important', 'important'],
  ['DRAFT', 'Drafts', 'drafts'],
  ['SENT', 'Sent', 'sent'],
  ['SPAM', 'Spam', 'spam'],
  ['TRASH', 'Trash', 'trash'],
  ['Label_work', 'Work', 'custom'],
  ['Label_travel', 'Travel', 'custom'],
];

const latency = (ms: number) => new Promise((r) => setTimeout(r, ms));
const snippetOf = (m: DemoMessage) => (m.text ?? (m.html ? htmlToText(m.html) : '')).replace(/\s+/g, ' ').slice(0, 160);

/** In-memory Gmail look-alike so the UI can be explored without OAuth. */
export class DemoProvider implements MailProvider {
  readonly completeThreads = true;
  private threads: DemoThread[] = createDemoThreads();

  constructor(private account: Account) {}

  private key(remoteId: string) {
    return fkey(this.account.id, remoteId);
  }

  private find(remoteId: string) {
    return this.threads.find((t) => t.id === remoteId);
  }

  async listFolders(): Promise<Folder[]> {
    const unread = this.threads.filter((t) => t.labels.has('INBOX') && t.labels.has('UNREAD')).length;
    return FOLDERS.map(([id, name, role]) => ({
      id: this.key(id),
      accountId: this.account.id,
      remoteId: id,
      name,
      role,
      unread: id === 'INBOX' ? unread : undefined,
    }));
  }

  async listThreads(folder: Folder | undefined, opts: { query?: string } = {}): Promise<ThreadPage> {
    await latency(200);
    const q = opts.query?.toLowerCase();
    const threads = this.threads
      .filter((t) => !folder || t.labels.has(folder.remoteId))
      .filter(
        (t) =>
          !q ||
          t.subject.toLowerCase().includes(q) ||
          t.messages.some((m) => snippetOf(m).toLowerCase().includes(q) || m.from.email.includes(q)),
      )
      .map((t) => this.toThread(t))
      .sort((a, b) => b.date - a.date);
    return { threads };
  }

  search(query: string) {
    return this.listThreads(undefined, { query });
  }

  private toThread(t: DemoThread): Thread {
    const last = t.messages[t.messages.length - 1];
    return {
      id: this.key(t.id),
      accountId: this.account.id,
      remoteId: t.id,
      subject: t.subject,
      snippet: snippetOf(last),
      participants: uniqByLast(
        t.messages.map((m) => m.from),
        (a) => a.email,
      ),
      date: last.date,
      unread: t.labels.has('UNREAD'),
      starred: t.labels.has('STARRED'),
      hasAttachments: t.messages.some((m) => m.attachments?.length),
      folderKeys: [...t.labels].map((l) => this.key(l)),
      messageRemoteIds: t.messages.map((m) => m.id),
      messageCount: t.messages.length,
    };
  }

  async getThread(thread: Thread): Promise<Message[]> {
    await latency(120);
    const t = this.find(thread.remoteId);
    if (!t) return [];
    return t.messages.map((m, i) => ({
      id: this.key(m.id),
      threadId: thread.id,
      accountId: this.account.id,
      remoteId: m.id,
      from: m.from,
      to: m.to,
      cc: m.cc ?? [],
      date: m.date,
      subject: t.subject,
      html: m.html,
      text: m.text,
      snippet: snippetOf(m),
      attachments: m.attachments ?? [],
      headerMessageId: `<${m.id}@lumen.demo>`,
      unread: t.labels.has('UNREAD') && i === t.messages.length - 1,
    }));
  }

  async modify(thread: Thread, action: ThreadAction): Promise<void> {
    const t = this.find(thread.remoteId);
    if (!t) return;
    const l = t.labels;
    switch (action) {
      case 'archive':
        l.delete('INBOX');
        break;
      case 'trash':
        l.clear();
        l.add('TRASH');
        break;
      case 'moveToInbox':
        l.delete('TRASH');
        l.add('INBOX');
        break;
      case 'markRead':
        l.delete('UNREAD');
        break;
      case 'markUnread':
        l.add('UNREAD');
        break;
      case 'star':
        l.add('STARRED');
        break;
      case 'unstar':
        l.delete('STARRED');
        break;
    }
  }

  async send(d: Draft): Promise<void> {
    await latency(400);
    const message: DemoMessage = { id: `sent-${Date.now()}`, from: DEMO_ME, to: d.to, cc: d.cc, date: Date.now(), html: d.html };
    const existing = d.replyTo && this.find(d.replyTo.threadRemoteId);
    if (existing) {
      existing.messages.push(message);
      existing.labels.add('SENT');
      return;
    }
    this.threads.push({ id: `t-${Date.now()}`, subject: d.subject, labels: new Set(['SENT']), messages: [message] });
  }

  async getAttachment(_message: Message, att: AttachmentMeta): Promise<Blob> {
    return new Blob([`This is a demo attachment: ${att.filename}`], { type: 'text/plain' });
  }
}
