import { b64ToBytes } from '@/lib/encoding';
import type {
  Account,
  Address,
  AttachmentMeta,
  Draft,
  Folder,
  FolderRole,
  LabelChange,
  Message,
  Thread,
  ThreadAction,
} from '@/lib/types';
import { fkey, mapLimit, uniq, uniqByLast } from '@/lib/utils';
import { HttpError, request, type TokenGetter } from './http';
import type { MailProvider, PurgeRef, SendResult, ThreadPage } from './types';

const BASE = 'https://graph.microsoft.com/v1.0/me';
const WELL_KNOWN: [string, FolderRole][] = [
  ['inbox', 'inbox'],
  ['sentitems', 'sent'],
  ['drafts', 'drafts'],
  ['archive', 'archive'],
  ['junkemail', 'spam'],
  ['deleteditems', 'trash'],
];
const LIST_SELECT =
  'id,conversationId,subject,bodyPreview,from,toRecipients,receivedDateTime,isRead,flag,hasAttachments,parentFolderId';

interface GRecipient {
  emailAddress: { name?: string; address?: string };
}
interface GMsg {
  id: string;
  conversationId: string;
  subject?: string;
  bodyPreview?: string;
  from?: GRecipient;
  toRecipients?: GRecipient[];
  ccRecipients?: GRecipient[];
  bccRecipients?: GRecipient[];
  receivedDateTime: string;
  isRead: boolean;
  flag?: { flagStatus: string };
  hasAttachments: boolean;
  parentFolderId: string;
  internetMessageId?: string;
  body?: { contentType: 'html' | 'text'; content: string };
}
interface GAttachment {
  id: string;
  name: string;
  contentType: string;
  size: number;
  isInline: boolean;
  contentId?: string;
  contentBytes?: string;
}
type GList<T> = { value: T[]; '@odata.nextLink'?: string };

const addr = (r?: GRecipient): Address => ({ name: r?.emailAddress.name, email: r?.emailAddress.address ?? '' });
const recipients = (list: Address[]) => list.map((a) => ({ emailAddress: { address: a.email, name: a.name } }));
const qs = (params: Record<string, string>) =>
  Object.entries(params)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');
const enc = encodeURIComponent;

export class GraphProvider implements MailProvider {
  readonly completeThreads = false;
  private roles?: Promise<Map<string, FolderRole>>;
  /** Attachment names last uploaded per draft, so autosave only re-uploads when they change. */
  private draftFiles = new Map<string, string>();

  constructor(
    private account: Account,
    private getToken: TokenGetter,
  ) {}

  private call<T>(pathOrUrl: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    // ImmutableId keeps message ids stable when messages move between folders.
    headers.set('Prefer', 'IdType="ImmutableId", outlook.body-content-type="html"');
    if (init.body) headers.set('Content-Type', 'application/json');
    const url = pathOrUrl.startsWith('https://graph.microsoft.com/') ? pathOrUrl : BASE + pathOrUrl;
    return request<T>(this.getToken, url, { ...init, headers });
  }

  private key(remoteId: string) {
    return fkey(this.account.id, remoteId);
  }

  private wellKnownRoles() {
    this.roles ??= (async () => {
      const map = new Map<string, FolderRole>();
      await Promise.all(
        WELL_KNOWN.map(async ([name, role]) => {
          try {
            const f = await this.call<{ id: string }>(`/mailFolders/${name}?$select=id`);
            map.set(f.id, role);
          } catch {
            /* folder doesn't exist for this mailbox */
          }
        }),
      );
      if (!map.size) this.roles = undefined;
      return map;
    })();
    return this.roles;
  }

  async listFolders(): Promise<Folder[]> {
    const [roles, res] = await Promise.all([
      this.wellKnownRoles(),
      this.call<GList<{ id: string; displayName: string; unreadItemCount: number }>>(
        `/mailFolders?${qs({ $top: '100', $select: 'id,displayName,unreadItemCount' })}`,
      ),
    ]);
    return res.value.map((f) => {
      const role = roles.get(f.id) ?? 'custom';
      return {
        id: this.key(f.id),
        accountId: this.account.id,
        remoteId: f.id,
        name: f.displayName,
        role,
        unread: role === 'inbox' || role === 'spam' ? f.unreadItemCount : undefined,
      };
    });
  }

  async listThreads(folder: Folder | undefined, opts: { pageToken?: string; query?: string } = {}): Promise<ThreadPage> {
    if (!folder) return this.search(opts.query ?? '');
    const url =
      opts.pageToken ??
      `/mailFolders/${enc(folder.remoteId)}/messages?${qs({ $top: '50', $select: LIST_SELECT, $orderby: 'receivedDateTime desc' })}`;
    const res = await this.call<GList<GMsg>>(url);
    return { threads: this.group(res.value), nextPageToken: res['@odata.nextLink'] };
  }

  async search(query: string): Promise<ThreadPage> {
    const q = query.replace(/"/g, '').trim();
    if (!q) return { threads: [] };
    const res = await this.call<GList<GMsg>>(`/messages?${qs({ $search: `"${q}"`, $top: '50', $select: LIST_SELECT })}`);
    return { threads: this.group(res.value) };
  }

  private group(msgs: GMsg[]): Thread[] {
    const groups = new Map<string, GMsg[]>();
    for (const m of msgs) {
      const g = groups.get(m.conversationId);
      if (g) g.push(m);
      else groups.set(m.conversationId, [m]);
    }
    return [...groups.values()].map((g) => {
      g.sort((a, b) => a.receivedDateTime.localeCompare(b.receivedDateTime));
      const last = g[g.length - 1];
      return {
        id: this.key(last.conversationId),
        accountId: this.account.id,
        remoteId: last.conversationId,
        subject: last.subject || '(no subject)',
        snippet: last.bodyPreview ?? '',
        participants: uniqByLast(
          g.map((m) => addr(m.from)).filter((a) => a.email),
          (a) => a.email.toLowerCase(),
        ),
        date: Date.parse(last.receivedDateTime),
        unread: g.some((m) => !m.isRead),
        starred: g.some((m) => m.flag?.flagStatus === 'flagged'),
        hasAttachments: g.some((m) => m.hasAttachments),
        folderKeys: uniq(g.map((m) => this.key(m.parentFolderId))),
        messageRemoteIds: g.map((m) => m.id),
        messageCount: g.length,
      };
    });
  }

  async getThread(thread: Thread): Promise<Message[]> {
    const filter = `conversationId eq '${thread.remoteId.replace(/'/g, "''")}'`;
    const res = await this.call<GList<GMsg>>(
      `/messages?${qs({ $filter: filter, $top: '100', $select: `${LIST_SELECT},ccRecipients,body,internetMessageId` })}`,
    );
    const msgs = res.value.sort((a, b) => a.receivedDateTime.localeCompare(b.receivedDateTime));
    return Promise.all(
      msgs.map(async (m) => {
        let html = m.body?.contentType === 'html' ? m.body.content : undefined;
        const text = m.body?.contentType === 'text' ? m.body.content : undefined;
        const attachments: AttachmentMeta[] = [];
        if (m.hasAttachments || html?.includes('cid:')) {
          const { value } = await this.call<GList<GAttachment>>(`/messages/${enc(m.id)}/attachments`);
          for (const a of value) {
            if (a.contentId && a.contentBytes && html?.includes(`cid:${a.contentId}`)) {
              html = html.split(`cid:${a.contentId}`).join(`data:${a.contentType};base64,${a.contentBytes}`);
            }
            if (!a.isInline) attachments.push({ id: a.id, filename: a.name, mimeType: a.contentType, size: a.size });
          }
        }
        return {
          id: this.key(m.id),
          threadId: thread.id,
          accountId: this.account.id,
          remoteId: m.id,
          from: addr(m.from),
          to: (m.toRecipients ?? []).map(addr),
          cc: (m.ccRecipients ?? []).map(addr),
          date: Date.parse(m.receivedDateTime),
          subject: m.subject ?? '',
          html,
          text,
          snippet: m.bodyPreview ?? '',
          attachments,
          headerMessageId: m.internetMessageId,
          unread: !m.isRead,
        };
      }),
    );
  }

  async modify(thread: Thread, action: ThreadAction): Promise<void> {
    const each = (fn: (id: string) => Promise<unknown>) => mapLimit(thread.messageRemoteIds, 4, fn);
    const patch = (body: unknown) =>
      each((id) => this.call(`/messages/${enc(id)}`, { method: 'PATCH', body: JSON.stringify(body) }));
    const move = (destinationId: string) =>
      each((id) => this.call(`/messages/${enc(id)}/move`, { method: 'POST', body: JSON.stringify({ destinationId }) }));

    switch (action) {
      case 'markRead':
        return void (await patch({ isRead: true }));
      case 'markUnread':
        return void (await patch({ isRead: false }));
      case 'star':
        return void (await patch({ flag: { flagStatus: 'flagged' } }));
      case 'unstar':
        return void (await patch({ flag: { flagStatus: 'notFlagged' } }));
      case 'archive':
        return void (await move('archive'));
      case 'trash':
        return void (await move('deleteditems'));
      case 'moveToInbox':
        return void (await move('inbox'));
    }
  }

  async purge(ref: PurgeRef): Promise<void> {
    await mapLimit(ref.messageRemoteIds, 4, (id) =>
      this.call(`/messages/${enc(id)}`, { method: 'DELETE' }).catch((e: unknown) => {
        if (!(e instanceof HttpError && e.status === 404)) throw e;
      }),
    );
  }

  async send(d: Draft, draftId?: string): Promise<SendResult> {
    let id: string;
    try {
      id = await this.saveDraft(d, draftId);
    } catch (e) {
      if (!(draftId && e instanceof HttpError && e.status === 404)) throw e;
      id = await this.saveDraft(d);
    }
    const { conversationId } = await this.call<{ conversationId?: string }>(`/messages/${enc(id)}?$select=conversationId`);
    await this.call(`/messages/${enc(id)}/send`, { method: 'POST' });
    this.draftFiles.delete(id);
    return { threadRemoteId: conversationId };
  }

  async saveDraft(d: Draft, draftId?: string): Promise<string> {
    const message = {
      subject: d.subject,
      body: { contentType: 'HTML', content: d.html },
      toRecipients: recipients(d.to),
      ccRecipients: recipients(d.cc),
      bccRecipients: recipients(d.bcc),
    };
    let id = draftId;
    if (id) {
      await this.call(`/messages/${enc(id)}`, { method: 'PATCH', body: JSON.stringify(message) });
    } else if (d.replyTo?.messageRemoteId) {
      id = (
        await this.call<{ id: string }>(`/messages/${enc(d.replyTo.messageRemoteId)}/createReply`, { method: 'POST', body: '{}' })
      ).id;
      await this.call(`/messages/${enc(id)}`, { method: 'PATCH', body: JSON.stringify(message) });
    } else {
      id = (await this.call<{ id: string }>('/messages', { method: 'POST', body: JSON.stringify(message) })).id;
    }
    const files = d.attachments.map((a) => `${a.filename}:${a.base64.length}`).join('|');
    if ((this.draftFiles.get(id) ?? '') !== files) {
      const draft = id;
      if (draftId) {
        const { value } = await this.call<GList<{ id: string }>>(`/messages/${enc(draft)}/attachments?$select=id`);
        await mapLimit(value, 4, (a) => this.call(`/messages/${enc(draft)}/attachments/${enc(a.id)}`, { method: 'DELETE' }));
      }
      for (const a of d.attachments) {
        await this.call(`/messages/${enc(draft)}/attachments`, {
          method: 'POST',
          body: JSON.stringify({
            '@odata.type': '#microsoft.graph.fileAttachment',
            name: a.filename,
            contentType: a.mimeType,
            contentBytes: a.base64,
          }),
        });
      }
      this.draftFiles.set(draft, files);
    }
    return id;
  }

  async deleteDraft(draftId: string): Promise<void> {
    this.draftFiles.delete(draftId);
    try {
      await this.call(`/messages/${enc(draftId)}`, { method: 'DELETE' });
    } catch (e) {
      if (!(e instanceof HttpError && e.status === 404)) throw e;
    }
  }

  async getDraft(thread: Thread): Promise<{ draftId: string; draft: Draft } | null> {
    const filter = `conversationId eq '${thread.remoteId.replace(/'/g, "''")}'`;
    const res = await this.call<GList<GMsg & { isDraft?: boolean }>>(
      `/mailFolders/drafts/messages?${qs({ $filter: filter, $top: '10', $select: `${LIST_SELECT},ccRecipients,bccRecipients,body,isDraft` })}`,
    );
    const m = res.value
      .filter((x) => x.isDraft !== false)
      .sort((a, b) => b.receivedDateTime.localeCompare(a.receivedDateTime))[0];
    if (!m) return null;
    const attachments = m.hasAttachments
      ? (await this.call<GList<GAttachment>>(`/messages/${enc(m.id)}/attachments`)).value
          .filter((a) => !a.isInline && a.contentBytes)
          .map((a) => ({ filename: a.name, mimeType: a.contentType, base64: a.contentBytes! }))
      : [];
    this.draftFiles.set(m.id, attachments.map((a) => `${a.filename}:${a.base64.length}`).join('|'));
    const html = m.body?.contentType === 'html' ? m.body.content : (m.body?.content ?? '').replace(/\n/g, '<br>');
    return {
      draftId: m.id,
      draft: {
        accountId: this.account.id,
        to: (m.toRecipients ?? []).map(addr),
        cc: (m.ccRecipients ?? []).map(addr),
        bcc: (m.bccRecipients ?? []).map(addr),
        subject: m.subject ?? '',
        html,
        text: m.bodyPreview ?? '',
        attachments,
      },
    };
  }

  async createFolder(name: string): Promise<Folder> {
    const f = await this.call<{ id: string; displayName: string }>('/mailFolders', {
      method: 'POST',
      body: JSON.stringify({ displayName: name }),
    });
    return { id: this.key(f.id), accountId: this.account.id, remoteId: f.id, name: f.displayName, role: 'custom' };
  }

  async label(thread: Thread, change: LabelChange): Promise<void> {
    const destinationId = change.mode === 'remove' ? 'inbox' : change.folderRemoteId;
    await mapLimit(thread.messageRemoteIds, 4, (id) =>
      this.call(`/messages/${enc(id)}/move`, { method: 'POST', body: JSON.stringify({ destinationId }) }),
    );
  }

  async getAttachment(message: Message, att: AttachmentMeta): Promise<Blob> {
    const a = await this.call<GAttachment>(`/messages/${enc(message.remoteId)}/attachments/${enc(att.id)}`);
    return new Blob([b64ToBytes(a.contentBytes ?? '')], { type: att.mimeType });
  }
}
