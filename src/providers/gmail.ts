import { AuthRequiredError } from '@/auth/oauth';
import { b64urlToB64, b64urlToBytes, toB64url, utf8ToB64 } from '@/lib/encoding';
import { buildMime } from '@/lib/mime';
import type { Account, AttachmentMeta, Draft, Folder, FolderRole, Message, Thread, ThreadAction } from '@/lib/types';
import { decodeEntities, fkey, mapLimit, parseAddressList, uniq, uniqByLast } from '@/lib/utils';
import { HttpError, request, type TokenGetter } from './http';
import type { MailProvider, PurgeRef, ThreadPage } from './types';

const BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

const SYSTEM_LABELS: Record<string, { role: FolderRole; name: string }> = {
  INBOX: { role: 'inbox', name: 'Inbox' },
  STARRED: { role: 'starred', name: 'Starred' },
  IMPORTANT: { role: 'important', name: 'Important' },
  DRAFT: { role: 'drafts', name: 'Drafts' },
  SENT: { role: 'sent', name: 'Sent' },
  SPAM: { role: 'spam', name: 'Spam' },
  TRASH: { role: 'trash', name: 'Trash' },
};

interface GHeader {
  name: string;
  value: string;
}
interface GPart {
  partId?: string;
  mimeType: string;
  filename?: string;
  headers?: GHeader[];
  body?: { size: number; data?: string; attachmentId?: string };
  parts?: GPart[];
}
interface GMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate: string;
  payload: GPart;
}
interface GThread {
  id: string;
  messages?: GMessage[];
}

const header = (p: GPart | undefined, name: string) =>
  p?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value;

function decodeBody(data: string, contentType?: string): string {
  const charset = /charset="?([^";\s]+)"?/i.exec(contentType ?? '')?.[1] ?? 'utf-8';
  const bytes = b64urlToBytes(data);
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

export class GmailProvider implements MailProvider {
  readonly completeThreads = true;

  constructor(
    private account: Account,
    private getToken: TokenGetter,
  ) {}

  private get<T>(path: string, params: Record<string, string | string[] | undefined> = {}) {
    const url = new URL(BASE + path);
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined) continue;
      for (const item of [v].flat()) url.searchParams.append(k, item);
    }
    return request<T>(this.getToken, url.toString());
  }

  private post<T>(path: string, body?: unknown) {
    return request<T>(this.getToken, BASE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  private key(remoteId: string) {
    return fkey(this.account.id, remoteId);
  }

  async listFolders(): Promise<Folder[]> {
    const [{ labels }, inbox] = await Promise.all([
      this.get<{ labels: { id: string; name: string; type: string }[] }>('/labels'),
      this.get<{ threadsUnread?: number }>('/labels/INBOX'),
    ]);
    const folders: Folder[] = [];
    for (const l of labels) {
      const sys = SYSTEM_LABELS[l.id];
      if (sys) {
        folders.push({
          id: this.key(l.id),
          accountId: this.account.id,
          remoteId: l.id,
          name: sys.name,
          role: sys.role,
          unread: l.id === 'INBOX' ? inbox.threadsUnread : undefined,
        });
      } else if (l.type === 'user') {
        folders.push({ id: this.key(l.id), accountId: this.account.id, remoteId: l.id, name: l.name, role: 'custom' });
      }
    }
    return folders;
  }

  async listThreads(folder: Folder | undefined, opts: { pageToken?: string; query?: string } = {}): Promise<ThreadPage> {
    const res = await this.get<{ threads?: { id: string }[]; nextPageToken?: string }>('/threads', {
      labelIds: folder?.remoteId,
      q: opts.query,
      pageToken: opts.pageToken,
      maxResults: '40',
    });
    const threads = await mapLimit(res.threads ?? [], 8, (t) =>
      this.get<GThread>(`/threads/${t.id}`, { format: 'metadata', metadataHeaders: ['From', 'To', 'Subject', 'Date'] }),
    );
    return { threads: threads.map((t) => this.toThread(t)), nextPageToken: res.nextPageToken };
  }

  search(query: string) {
    return this.listThreads(undefined, { query });
  }

  private toThread(t: GThread): Thread {
    const msgs = t.messages ?? [];
    const first = msgs[0];
    const last = msgs[msgs.length - 1];
    const labels = uniq(msgs.flatMap((m) => m.labelIds ?? []));
    return {
      id: this.key(t.id),
      accountId: this.account.id,
      remoteId: t.id,
      subject: header(first?.payload, 'Subject') || '(no subject)',
      snippet: decodeEntities(last?.snippet ?? ''),
      participants: uniqByLast(
        msgs.flatMap((m) => parseAddressList(header(m.payload, 'From') ?? '')),
        (a) => a.email.toLowerCase(),
      ),
      date: Number(last?.internalDate ?? 0),
      unread: labels.includes('UNREAD'),
      starred: labels.includes('STARRED'),
      hasAttachments: msgs.some((m) => m.payload?.mimeType === 'multipart/mixed'),
      folderKeys: labels.map((l) => this.key(l)),
      messageRemoteIds: msgs.map((m) => m.id),
      messageCount: msgs.length,
    };
  }

  async getThread(thread: Thread): Promise<Message[]> {
    const t = await this.get<GThread>(`/threads/${thread.remoteId}`, { format: 'full' });
    return Promise.all((t.messages ?? []).map((m) => this.toMessage(thread, m)));
  }

  private async toMessage(thread: Thread, m: GMessage): Promise<Message> {
    let html = '';
    let text = '';
    const attachments: AttachmentMeta[] = [];
    const inline: { cid: string; part: GPart }[] = [];

    const walk = (p: GPart) => {
      if (p.parts) {
        p.parts.forEach(walk);
        return;
      }
      const disposition = (header(p, 'Content-Disposition') ?? '').toLowerCase();
      const cid = header(p, 'Content-ID')?.replace(/[<>]/g, '');
      const isAttachment = !!p.filename || disposition.startsWith('attachment');
      if (cid && p.mimeType.startsWith('image/')) inline.push({ cid, part: p });
      if (isAttachment) {
        if (p.filename && !(cid && disposition.startsWith('inline'))) {
          attachments.push({
            id: p.body?.attachmentId ?? p.partId ?? '',
            filename: p.filename,
            mimeType: p.mimeType,
            size: p.body?.size ?? 0,
            contentId: cid,
          });
        }
        return;
      }
      if (!p.body?.data) return;
      if (p.mimeType === 'text/html' && !html) html = decodeBody(p.body.data, header(p, 'Content-Type'));
      else if (p.mimeType === 'text/plain' && !text) text = decodeBody(p.body.data, header(p, 'Content-Type'));
    };
    walk(m.payload);

    for (const { cid, part } of inline) {
      if (!html.includes(`cid:${cid}`)) continue;
      const data =
        part.body?.data ??
        (part.body?.attachmentId
          ? (await this.get<{ data: string }>(`/messages/${m.id}/attachments/${part.body.attachmentId}`)).data
          : undefined);
      if (data) html = html.split(`cid:${cid}`).join(`data:${part.mimeType};base64,${b64urlToB64(data)}`);
    }

    const h = (name: string) => header(m.payload, name);
    return {
      id: this.key(m.id),
      threadId: thread.id,
      accountId: this.account.id,
      remoteId: m.id,
      from: parseAddressList(h('From') ?? '')[0] ?? { email: '' },
      to: parseAddressList(h('To') ?? ''),
      cc: parseAddressList(h('Cc') ?? ''),
      date: Number(m.internalDate),
      subject: h('Subject') ?? '',
      html: html || undefined,
      text: text || undefined,
      snippet: decodeEntities(m.snippet ?? ''),
      attachments,
      headerMessageId: h('Message-ID'),
      references: h('References'),
      unread: m.labelIds?.includes('UNREAD') ?? false,
    };
  }

  async modify(thread: Thread, action: ThreadAction): Promise<void> {
    const path = `/threads/${thread.remoteId}`;
    if (action === 'trash') {
      await this.post(`${path}/trash`);
      return;
    }
    if (action === 'moveToInbox') {
      if (thread.folderKeys.includes(this.key('TRASH'))) await this.post(`${path}/untrash`);
      await this.post(`${path}/modify`, { addLabelIds: ['INBOX'] });
      return;
    }
    const changes: Record<Exclude<ThreadAction, 'trash' | 'moveToInbox'>, [string[], string[]]> = {
      archive: [[], ['INBOX']],
      markRead: [[], ['UNREAD']],
      markUnread: [['UNREAD'], []],
      star: [['STARRED'], []],
      unstar: [[], ['STARRED']],
    };
    const [addLabelIds, removeLabelIds] = changes[action];
    await this.post(`${path}/modify`, { addLabelIds, removeLabelIds });
  }

  async purge(ref: PurgeRef): Promise<void> {
    try {
      await request(this.getToken, `${BASE}/threads/${ref.remoteId}`, { method: 'DELETE' });
    } catch (e) {
      if (e instanceof HttpError && e.status === 404) return;
      // Accounts connected before the full-mail scope must reconnect to delete forever.
      if (e instanceof HttpError && e.status === 403 && /insufficient/i.test(e.message)) {
        throw new AuthRequiredError(this.account.id);
      }
      throw e;
    }
  }

  async send(draft: Draft): Promise<void> {
    const mime = buildMime(draft, { name: this.account.name, email: this.account.email });
    await this.post('/messages/send', { raw: toB64url(utf8ToB64(mime)), threadId: draft.replyTo?.threadRemoteId });
  }

  async getAttachment(message: Message, att: AttachmentMeta): Promise<Blob> {
    const { data } = await this.get<{ data: string }>(`/messages/${message.remoteId}/attachments/${att.id}`);
    return new Blob([b64urlToBytes(data)], { type: att.mimeType });
  }
}
