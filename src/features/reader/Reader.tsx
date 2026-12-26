import { useLiveQuery } from 'dexie-react-hooks';
import {
  Archive,
  ArchiveRestore,
  Download,
  FolderInput,
  Forward,
  ImageOff,
  Inbox,
  Mail,
  MailOpen,
  Paperclip,
  PenLine,
  Reply,
  ReplyAll,
  Tag,
  Trash2,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { fade, MOTION } from '@/lib/motion';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Avatar, IconButton, Kbd, Spinner, StarIcon } from '@/components/ui';
import { db } from '@/db';
import { InlineReply, resumeDraft } from '@/features/composer/Composer';
import { openReply } from '@/features/composer/replies';
import { useSelectedThread, useTrashIds } from '@/hooks/data';
import type { Account, AttachmentMeta, Message } from '@/lib/types';
import { cn, displayName, errorMessage, formatBytes, formatFullDate, formatListDate } from '@/lib/utils';
import { hasRemoteContent } from '@/lib/sanitize';
import { providerFor } from '@/providers';
import { toast, useUI } from '@/store/ui';
import { restoreFromTrash, runThreadAction, toggleRead, toggleStar } from '@/sync/actions';
import { loadThread } from '@/sync/engine';
import { loadDraft } from '@/sync/drafts';
import { AiPanel } from './AiPanel';
import { MessageBody } from './MessageBody';
import { QuickActions } from './QuickActions';

const SWAP = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } };

async function downloadAttachment(account: Account, message: Message, att: AttachmentMeta) {
  try {
    const blob = await providerFor(account).getAttachment(message, att);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = att.filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } catch (e) {
    toast(`Download failed: ${errorMessage(e)}`, { tone: 'error' });
  }
}

// Animates real height (not scale) so text never squishes, and follows late iframe measurements.
function GrowBody({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const measure = () => setHeight(el.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <motion.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height, opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={MOTION.sheet}
      className="overflow-hidden"
    >
      <div ref={inner}>{children}</div>
    </motion.div>
  );
}

function MessageCard({
  message,
  account,
  expanded,
  onToggle,
  allowRemote,
}: {
  message: Message;
  account?: Account;
  expanded: boolean;
  onToggle: () => void;
  allowRemote: boolean;
}) {
  const recipients = [...message.to, ...message.cc].map(displayName).join(', ');
  const reduceMotion = useReducedMotion();
  const body = (
    <div className="px-5 pb-5">
      <QuickActions message={message} />
      <MessageBody message={message} allowRemote={allowRemote} />
      {message.attachments.length > 0 && account && (
        <div className="mt-4 flex flex-wrap gap-2">
          {message.attachments.map((att) => (
            <button
              key={att.id}
              onClick={() => void downloadAttachment(account, message, att)}
              className="group flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-left text-[12.5px] hover:bg-hover"
            >
              <Paperclip className="h-3.5 w-3.5 text-subtle" />
              <span className="max-w-[200px] truncate font-medium">{att.filename}</span>
              <span className="text-subtle">{formatBytes(att.size)}</span>
              <Download className="h-3.5 w-3.5 text-subtle opacity-0 group-hover:opacity-100" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
  return (
    <article
      className={cn('rounded-xl border border-border bg-elevated transition-shadow', expanded ? 'shadow-sm' : 'shadow-xs')}
    >
      <header onClick={onToggle} className="flex cursor-default items-start gap-3 px-5 py-3.5">
        <Avatar address={message.from} size={34} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="truncate text-[14px] font-semibold">{displayName(message.from)}</span>
            <span className="truncate text-xs text-subtle">{message.from.email}</span>
            <span className="ml-auto shrink-0 text-xs text-subtle" title={formatFullDate(message.date)}>
              {expanded ? formatFullDate(message.date) : formatListDate(message.date)}
            </span>
          </div>
          <div className="truncate text-[12.5px] text-muted">
            {expanded ? (recipients ? `to ${recipients}` : '') : message.snippet}
          </div>
        </div>
      </header>
      {reduceMotion ? expanded && body : <AnimatePresence>{expanded && <GrowBody key="body">{body}</GrowBody>}</AnimatePresence>}
    </article>
  );
}

function EmptyReader() {
  const view = useUI((s) => s.view);
  const trashIds = useTrashIds();
  const inTrash = view.kind === 'folder' && trashIds.has(view.folderId);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 text-subtle">
      <Inbox className="h-10 w-10 opacity-30" strokeWidth={1.3} />
      <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-xs">
        <span className="flex gap-1">
          <Kbd>K</Kbd>
          <Kbd>J</Kbd>
        </span>{' '}
        Navigate
        <Kbd>E</Kbd> {inTrash ? 'Move to Inbox' : 'Archive'}
        {inTrash && (
          <>
            <Kbd>#</Kbd> Delete forever
          </>
        )}
        <Kbd>R</Kbd> Reply
        <Kbd>C</Kbd> Compose
        <Kbd>/</Kbd> Search
      </div>
    </div>
  );
}

// `threadId` pins the content, e.g. so an exiting Focus card keeps showing its own thread.
export function Reader({ threadId: pinnedId }: { threadId?: string } = {}) {
  const thread = useSelectedThread(pinnedId);
  const trashIds = useTrashIds();
  const askPurge = useUI((s) => s.askPurge);
  const openLabelMenu = useUI((s) => s.openLabelMenu);
  const composer = useUI((s) => s.composer);
  const selectedId = useUI((s) => s.selectedThreadId);
  const draftFolders = useLiveQuery(() => db.folders.where('role').equals('drafts').primaryKeys(), []);
  const inTrash = !!thread?.folderKeys.some((k) => trashIds.has(k));
  const inDrafts = !!thread?.folderKeys.some((k) => draftFolders?.includes(k));
  const inlineComposer =
    composer?.mode === 'inline' && composer.threadId === thread?.id && selectedId === thread?.id ? composer : null;
  const threadId = thread?.id;
  const messages = useLiveQuery(
    () => (threadId ? db.messages.where('threadId').equals(threadId).sortBy('date') : Promise.resolve([] as Message[])),
    [threadId],
  );
  const account = useLiveQuery(() => (thread ? db.accounts.get(thread.accountId) : undefined), [thread?.accountId]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [allowRemote, setAllowRemote] = useState(false);

  useEffect(() => {
    if (!thread) return;
    setExpanded(new Set());
    setAllowRemote(false);
    setError('');
    setLoading(true);
    let cancelled = false;
    loadThread(thread)
      .catch((e) => !cancelled && setError(errorMessage(e)))
      .finally(() => !cancelled && setLoading(false));
    if (thread.unread) void runThreadAction(thread, 'markRead', { silent: true });
    return () => {
      cancelled = true;
    };
  }, [threadId]);

  if (!thread) return <EmptyReader />;

  const list = messages ?? [];
  const lastId = list[list.length - 1]?.id;
  const isExpanded = (m: Message) => m.id === lastId || expanded.has(m.id);
  const toggle = (id: string) =>
    setExpanded((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const remoteBlocked = !allowRemote && list.some((m) => isExpanded(m) && m.html && hasRemoteContent(m.html));

  return (
    <section className="flex h-full flex-col">
      <div className="flex items-center gap-0.5 border-b border-border px-3 py-1.5">
        {inTrash ? (
          <>
            <IconButton label="Move to Inbox" shortcut="E" onClick={() => restoreFromTrash(thread)}>
              <ArchiveRestore />
            </IconButton>
            <IconButton label="Delete forever" shortcut="#" onClick={() => askPurge(thread.id)}>
              <Trash2 />
            </IconButton>
          </>
        ) : (
          <>
            <IconButton label="Archive" shortcut="E" onClick={() => runThreadAction(thread, 'archive')}>
              <Archive />
            </IconButton>
            <IconButton label="Delete" shortcut="#" onClick={() => runThreadAction(thread, 'trash')}>
              <Trash2 />
            </IconButton>
          </>
        )}
        <IconButton label={thread.unread ? 'Mark as read' : 'Mark as unread'} shortcut="U" onClick={() => toggleRead(thread)}>
          {thread.unread ? <MailOpen /> : <Mail />}
        </IconButton>
        <IconButton label={thread.starred ? 'Unstar' : 'Star'} shortcut="S" onClick={() => toggleStar(thread)}>
          <StarIcon key={thread.id} starred={thread.starred} />
        </IconButton>
        <div className="mx-1.5 h-4 w-px bg-border" />
        <IconButton label="Reply" shortcut="R" onClick={() => openReply(thread, 'reply')}>
          <Reply />
        </IconButton>
        <IconButton label="Reply all" shortcut="A" onClick={() => openReply(thread, 'replyAll')}>
          <ReplyAll />
        </IconButton>
        <IconButton label="Forward" shortcut="F" onClick={() => openReply(thread, 'forward')}>
          <Forward />
        </IconButton>
        <div className="mx-1.5 h-4 w-px bg-border" />
        <IconButton label="Label" shortcut="L" onClick={() => openLabelMenu({ mode: 'label', threadIds: [thread.id] })}>
          <Tag />
        </IconButton>
        <IconButton label="Move to…" shortcut="M" onClick={() => openLabelMenu({ mode: 'move', threadIds: [thread.id] })}>
          <FolderInput />
        </IconButton>
        {loading && <Spinner className="ml-auto mr-2 text-subtle" />}
      </div>

      <div className="flex-1 overflow-y-auto">
        <AnimatePresence mode="wait">
          <motion.div
            key={thread.id}
            data-thread-id={thread.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={fade(0.26)}
            className="mx-auto max-w-3xl space-y-4 px-8 py-8"
          >
            <div>
              <h2 className="text-[26px] font-bold leading-tight tracking-tight">{thread.subject}</h2>
              {account && (
                <div className="mt-2 flex items-center gap-1.5 text-xs text-subtle">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: account.color }} />
                  {account.email}
                  <span>·</span>
                  {thread.messageCount} {thread.messageCount === 1 ? 'message' : 'messages'}
                </div>
              )}
            </div>

            <AiPanel thread={thread} messages={list} account={account} />

            {remoteBlocked && (
              <div className="flex items-center gap-2 rounded-lg bg-hover px-3 py-2 text-xs text-muted">
                <ImageOff className="h-3.5 w-3.5" />
                Remote images are blocked to protect your privacy.
                <button className="ml-auto font-medium text-accent hover:underline" onClick={() => setAllowRemote(true)}>
                  Load images
                </button>
              </div>
            )}

            {error && !list.length && <p className="text-sm text-danger">{error}</p>}
            {!list.length && loading && (
              <div className="space-y-3">
                {[0, 1].map((i) => (
                  <div key={i} className="h-28 animate-pulse rounded-xl bg-hover" />
                ))}
              </div>
            )}

            <div className="space-y-3">
              {list.map((m) => (
                <MessageCard
                  key={m.id}
                  message={m}
                  account={account}
                  expanded={isExpanded(m)}
                  onToggle={() => toggle(m.id)}
                  allowRemote={allowRemote}
                />
              ))}
            </div>

            {list.length > 0 && (
              <AnimatePresence initial={false} mode="wait">
                {inlineComposer ? (
                  <InlineReply key={inlineComposer.key} initial={inlineComposer} />
                ) : inDrafts ? (
                  <motion.button
                    key="resume"
                    {...SWAP}
                    onClick={() => void resumeDraft(() => loadDraft(thread))}
                    className="flex w-full items-center gap-2 rounded-xl border border-dashed border-accent/40 px-4 py-3 text-left text-[13px] text-accent transition-colors hover:bg-accent/5 active:scale-[0.98]"
                  >
                    <PenLine className="h-4 w-4" />
                    Continue editing this draft
                  </motion.button>
                ) : (
                  <motion.button
                    key="reply"
                    {...SWAP}
                    onClick={() => openReply(thread, 'reply')}
                    className="flex w-full items-center gap-2 rounded-xl border border-dashed border-border px-4 py-3 text-left text-[13px] text-subtle transition-colors hover:border-accent/40 hover:text-muted active:scale-[0.98]"
                  >
                    <Reply className="h-4 w-4" />
                    Reply to {displayName(list[list.length - 1].from)}…
                  </motion.button>
                )}
              </AnimatePresence>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
