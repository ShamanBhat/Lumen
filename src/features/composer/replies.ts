import { db } from '@/db';
import type { Address, Thread } from '@/lib/types';
import { displayName, escapeHtml, formatAddressPlain, formatFullDate, uniqBy } from '@/lib/utils';
import { sanitizeEmail } from '@/lib/sanitize';
import { useUI, type ComposerState } from '@/store/ui';

export type ReplyMode = 'reply' | 'replyAll' | 'forward';

const withPrefix = (prefix: string, subject: string) =>
  new RegExp(`^${prefix}\\s`, 'i').test(subject) ? subject : `${prefix} ${subject}`;

export async function buildReplyDraft(
  thread: Thread,
  mode: ReplyMode,
  bodyHtml = '',
): Promise<Omit<ComposerState, 'key'> | undefined> {
  const [account, messages] = await Promise.all([
    db.accounts.get(thread.accountId),
    db.messages.where('threadId').equals(thread.id).sortBy('date'),
  ]);
  const last = messages[messages.length - 1];
  if (!account || !last) return;

  const me = account.email.toLowerCase();
  const notMe = (a: Address) => a.email.toLowerCase() !== me;
  let to: Address[] = [];
  let cc: Address[] = [];
  if (mode !== 'forward') {
    to = last.from.email.toLowerCase() === me ? last.to : [last.from];
    if (mode === 'replyAll') {
      const toSet = new Set(to.map((a) => a.email.toLowerCase()));
      cc = uniqBy(
        [...last.to, ...last.cc].filter((a) => notMe(a) && !toSet.has(a.email.toLowerCase())),
        (a) => a.email.toLowerCase(),
      );
    }
  }

  const original = last.html ? sanitizeEmail(last.html) : escapeHtml(last.text ?? last.snippet).replace(/\n/g, '<br>');
  const quoteHtml =
    mode === 'forward'
      ? `<br><div>---------- Forwarded message ---------<br>From: ${escapeHtml(formatAddressPlain(last.from))}<br>Date: ${escapeHtml(formatFullDate(last.date))}<br>Subject: ${escapeHtml(last.subject)}<br>To: ${escapeHtml(last.to.map(formatAddressPlain).join(', '))}<br><br>${original}</div>`
      : `<br><div>On ${escapeHtml(formatFullDate(last.date))}, ${escapeHtml(displayName(last.from))} &lt;${escapeHtml(last.from.email)}&gt; wrote:</div><blockquote style="margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex">${original}</blockquote>`;

  return {
    accountId: account.id,
    to,
    cc,
    bcc: [],
    attachments: [],
    subject: withPrefix(mode === 'forward' ? 'Fwd:' : 'Re:', last.subject || thread.subject),
    html: bodyHtml,
    quoteHtml,
    replyTo:
      mode === 'forward'
        ? undefined
        : {
            threadRemoteId: thread.remoteId,
            messageRemoteId: last.remoteId,
            headerMessageId: last.headerMessageId,
            references: last.references,
          },
  };
}

export async function openReply(thread: Thread, mode: ReplyMode, bodyHtml = '') {
  const draft = await buildReplyDraft(thread, mode, bodyHtml);
  if (!draft) return;
  const ui = useUI.getState();
  // Reply under the open conversation; otherwise fall back to the floating window.
  const inline = ui.selectedThreadId === thread.id;
  ui.openComposer({ ...draft, mode: inline ? 'inline' : 'window', threadId: thread.id });
}
