import type { Account, AttachmentMeta, Draft, Folder, FolderRole, LabelChange, Message, Thread, ThreadAction } from '@/lib/types';
import { fkey, htmlToText, uniqByLast } from '@/lib/utils';
import { createDemoThreads, DEMO_ME, type DemoMessage, type DemoThread } from './demo-data';
import type { MailProvider, PurgeRef, SendResult, ThreadPage } from './types';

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
  private folders = [...FOLDERS];
  /** Draft id → the full draft; its message in the thread uses the same id. */
  private drafts = new Map<string, Draft>();

  constructor(private account: Account) {}

  private key(remoteId: string) {
    return fkey(this.account.id, remoteId);
  }

  private find(remoteId: string) {
    return this.threads.find((t) => t.id === remoteId);
  }

  async listFolders(): Promise<Folder[]> {
    const unread = (label: string) => this.threads.filter((t) => t.labels.has(label) && t.labels.has('UNREAD')).length;
    return this.folders.map(([id, name, role]) => ({
      id: this.key(id),
      accountId: this.account.id,
      remoteId: id,
      name,
      role,
      unread: id === 'INBOX' || id === 'SPAM' ? unread(id) : undefined,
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

  async purge(ref: PurgeRef): Promise<void> {
    this.threads = this.threads.filter((t) => t.id !== ref.remoteId);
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

  async send(d: Draft, draftId?: string): Promise<SendResult> {
    await latency(400);
    if (draftId) await this.deleteDraft(draftId);
    const message: DemoMessage = { id: `sent-${Date.now()}`, from: DEMO_ME, to: d.to, cc: d.cc, date: Date.now(), html: d.html };
    const existing = d.replyTo && this.find(d.replyTo.threadRemoteId);
    if (existing) {
      existing.messages.push(message);
      existing.labels.add('SENT');
      return { threadRemoteId: existing.id };
    }
    const id = `t-${Date.now()}`;
    this.threads.push({ id, subject: d.subject, labels: new Set(['SENT']), messages: [message] });
    return { threadRemoteId: id };
  }

  async saveDraft(d: Draft, draftId?: string): Promise<string> {
    await latency(150);
    const id = draftId && this.drafts.has(draftId) ? draftId : `draft-${crypto.randomUUID()}`;
    this.drafts.set(id, d);
    const message: DemoMessage = { id, from: DEMO_ME, to: d.to, cc: d.cc, date: Date.now(), html: d.html };
    const host = this.threads.find((t) => t.messages.some((m) => m.id === id));
    if (host) {
      host.messages = host.messages.map((m) => (m.id === id ? message : m));
      if (!d.replyTo) host.subject = d.subject || '(no subject)';
      return id;
    }
    const reply = d.replyTo && this.find(d.replyTo.threadRemoteId);
    if (reply) {
      reply.messages.push(message);
      reply.labels.add('DRAFT');
    } else {
      this.threads.push({ id: `t-${id}`, subject: d.subject || '(no subject)', labels: new Set(['DRAFT']), messages: [message] });
    }
    return id;
  }

  async deleteDraft(draftId: string): Promise<void> {
    this.drafts.delete(draftId);
    for (const t of this.threads) {
      if (!t.messages.some((m) => m.id === draftId)) continue;
      t.messages = t.messages.filter((m) => m.id !== draftId);
      if (!t.messages.some((m) => this.drafts.has(m.id))) t.labels.delete('DRAFT');
    }
    this.threads = this.threads.filter((t) => t.messages.length);
  }

  async getDraft(thread: Thread): Promise<{ draftId: string; draft: Draft } | null> {
    const t = this.find(thread.remoteId);
    const m = t && [...t.messages].reverse().find((x) => this.drafts.has(x.id));
    return m ? { draftId: m.id, draft: this.drafts.get(m.id)! } : null;
  }

  async createFolder(name: string): Promise<Folder> {
    const id = `Label_${crypto.randomUUID().slice(0, 8)}`;
    this.folders.push([id, name, 'custom']);
    return { id: this.key(id), accountId: this.account.id, remoteId: id, name, role: 'custom' };
  }

  async label(thread: Thread, change: LabelChange): Promise<void> {
    const l = this.find(thread.remoteId)?.labels;
    if (!l) return;
    if (change.mode === 'remove') l.delete(change.folderRemoteId);
    else l.add(change.folderRemoteId);
    if (change.mode === 'move') l.delete(change.fromRemoteId ?? 'INBOX');
  }

  async getAttachment(_message: Message, att: AttachmentMeta): Promise<Blob> {
    return new Blob([`This is a demo attachment: ${att.filename}`], { type: 'text/plain' });
  }
}
