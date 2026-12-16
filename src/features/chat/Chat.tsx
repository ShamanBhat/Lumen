import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowUp, ExternalLink, Maximize2, MessagesSquare, Search } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Avatar, IconButton, Spinner } from '@/components/ui';
import { db } from '@/db';
import { buildReplyDraft, openReply } from '@/features/composer/replies';
import type { Address, Message, Thread } from '@/lib/types';
import { cn, displayName, errorMessage, formatListDate, htmlToText, mapLimit, textToHtml } from '@/lib/utils';
import { toast, useUI } from '@/store/ui';
import { loadThread } from '@/sync/engine';
import { flushOutbox, queueSend } from '@/sync/outbox';

const THREADS_PER_PERSON = 10;
const COLLAPSE_AT = 600;

interface Person {
  key: string;
  address: Address;
  threads: Thread[];
  unread: number;
}

/** Drops quoted history so bubbles show only what was newly written. */
function stripQuoted(text: string): string {
  const lines = text.split('\n');
  const cut = lines.findIndex(
    (l) =>
      /^\s*>/.test(l) ||
      /^On .{4,200}wrote:\s*$/.test(l.trim()) ||
      /^-{2,}\s*(Original|Forwarded) Message/i.test(l.trim()) ||
      /^_{8,}$/.test(l.trim()),
  );
  return (cut === -1 ? lines : lines.slice(0, cut)).join('\n').trim();
}

const bodyText = (m: Message) => stripQuoted(m.text ?? (m.html ? htmlToText(m.html) : m.snippet)) || m.snippet;

function usePeople(query: string) {
  return useLiveQuery(async () => {
    const [accounts, folders, threads] = await Promise.all([
      db.accounts.toArray(),
      db.folders.toArray(),
      db.threads.orderBy('date').reverse().limit(600).toArray(),
    ]);
    const me = new Set(accounts.map((a) => a.email.toLowerCase()));
    const hidden = new Set(folders.filter((f) => f.role === 'trash' || f.role === 'spam').map((f) => f.id));
    const people = new Map<string, Person>();
    for (const t of threads) {
      if (t.folderKeys.some((k) => hidden.has(k))) continue;
      const other = [...t.participants].reverse().find((p) => !me.has(p.email.toLowerCase()));
      if (!other) continue;
      const key = other.email.toLowerCase();
      const person = people.get(key) ?? { key, address: other, threads: [], unread: 0 };
      person.threads.push(t);
      if (t.unread) person.unread++;
      people.set(key, person);
    }
    const q = query.trim().toLowerCase();
    return [...people.values()].filter(
      (p) => !q || p.key.includes(q) || p.address.name?.toLowerCase().includes(q),
    );
  }, [query]);
}

function PersonRow({ person, active, onClick }: { person: Person; active: boolean; onClick: () => void }) {
  const latest = person.threads[0];
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors',
        active ? 'bg-selected' : 'hover:bg-hover',
      )}
    >
      <Avatar address={person.address} size={36} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className={cn('truncate text-[13.5px]', person.unread ? 'font-semibold' : 'font-medium')}>
            {displayName(person.address)}
          </span>
          <span className="ml-auto shrink-0 text-[11px] text-subtle">{formatListDate(latest.date)}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="truncate text-[12.5px] text-muted">{latest.snippet || latest.subject}</span>
          {person.unread > 0 && (
            <span className="ml-auto grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-full bg-accent px-1 text-[10.5px] font-semibold text-accent-fg">
              {person.unread}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

function Bubble({ message, mine }: { message: Message; mine: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const text = bodyText(message);
  const long = text.length > COLLAPSE_AT;
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn('flex flex-col gap-1', mine ? 'items-end' : 'items-start')}
    >
      <div
        className={cn(
          'max-w-[72%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-[13.5px] leading-relaxed shadow-xs',
          mine ? 'rounded-br-md bg-accent text-accent-fg' : 'rounded-bl-md border border-[var(--glass-border)] bg-elevated',
        )}
      >
        {long && !expanded ? `${text.slice(0, COLLAPSE_AT).trimEnd()}…` : text}
        {long && (
          <button onClick={() => setExpanded(!expanded)} className="mt-1 block text-[12px] font-medium underline-offset-2 opacity-80 hover:underline">
            {expanded ? 'Show less' : 'Show more'}
          </button>
        )}
      </div>
      <span className="px-1 text-[10.5px] text-subtle">{formatListDate(message.date)}</span>
    </motion.div>
  );
}

function Conversation({ person }: { person: Person }) {
  const select = useUI((s) => s.select);
  const threads = useMemo(() => person.threads.slice(0, THREADS_PER_PERSON), [person]);
  const threadIds = threads.map((t) => t.id);
  const messages = useLiveQuery(
    () => db.messages.where('threadId').anyOf(threadIds).toArray(),
    [threadIds.join('|')],
  );
  const me = useLiveQuery(async () => new Set((await db.accounts.toArray()).map((a) => a.email.toLowerCase())), []);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    mapLimit(threads, 3, (t) => loadThread(t).catch(() => undefined)).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [person.key]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages?.length, person.key]);

  const sorted = (messages ?? []).slice().sort((a, b) => a.date - b.date);
  const threadById = new Map(threads.map((t) => [t.id, t]));
  const latest = threads[0];

  const send = async () => {
    const text = draft.trim();
    if (!text || !latest || sending) return;
    setSending(true);
    try {
      const reply = await buildReplyDraft(latest, 'reply', textToHtml(text));
      if (!reply?.accountId) return toast('Still loading this conversation, try again in a moment', { tone: 'error' });
      const quote = reply.quoteHtml ?? '';
      await queueSend({
        accountId: reply.accountId,
        to: reply.to,
        cc: reply.cc,
        bcc: [],
        subject: reply.subject,
        html: `<div>${reply.html}</div>${quote}`,
        text: [text, quote && htmlToText(quote)].filter(Boolean).join('\n\n'),
        attachments: [],
        replyTo: reply.replyTo,
      });
      setDraft('');
      await flushOutbox();
      await loadThread(latest);
    } catch (e) {
      toast(errorMessage(e), { tone: 'error' });
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  };

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-3 border-b border-border px-6 py-3">
        <Avatar address={person.address} size={34} />
        <div className="min-w-0">
          <div className="truncate text-[14.5px] font-semibold">{displayName(person.address)}</div>
          <div className="truncate text-[12px] text-subtle">
            {person.address.email} · {person.threads.length} {person.threads.length === 1 ? 'conversation' : 'conversations'}
          </div>
        </div>
        {loading && <Spinner className="ml-auto text-subtle" />}
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto px-6 py-5">
        {sorted.map((m, i) => {
          const prev = sorted[i - 1];
          const thread = threadById.get(m.threadId);
          return (
            <div key={m.id} className="space-y-3">
              {thread && prev?.threadId !== m.threadId && (
                <div className="flex items-center gap-3 pt-2">
                  <span className="h-px flex-1 bg-border" />
                  <button
                    onClick={() => select(thread.id)}
                    className="group flex max-w-[70%] items-center gap-1.5 rounded-full border border-border bg-[var(--column)] px-3 py-1 text-[11.5px] text-muted hover:text-fg"
                    title="Open the full conversation"
                  >
                    <span className="truncate font-medium">{thread.subject}</span>
                    <ExternalLink className="h-3 w-3 shrink-0 opacity-60 group-hover:opacity-100" />
                  </button>
                  <span className="h-px flex-1 bg-border" />
                </div>
              )}
              <Bubble message={m} mine={!!me?.has(m.from.email.toLowerCase())} />
            </div>
          );
        })}
        {!sorted.length && !loading && <p className="pt-10 text-center text-sm text-subtle">No messages loaded yet.</p>}
        <div ref={endRef} />
      </div>

      <div className="border-t border-border px-4 py-3">
        <div className="flex items-end gap-2 rounded-2xl border border-[var(--glass-border)] bg-elevated px-3 py-2 shadow-xs focus-within:ring-2 focus-within:ring-accent/40">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
            placeholder={latest ? `Reply to ${displayName(person.address)}…  (Shift+Enter for a new line)` : ''}
            className="max-h-40 min-h-[24px] flex-1 resize-none bg-transparent py-1 text-[13.5px] outline-none placeholder:text-subtle [field-sizing:content]"
          />
          <IconButton
            label="Open in full composer"
            onClick={() => latest && void openReply(latest, 'reply', draft.trim() ? textToHtml(draft) : '')}
          >
            <Maximize2 />
          </IconButton>
          <button
            onClick={() => void send()}
            disabled={!draft.trim() || sending}
            aria-label="Send"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent text-accent-fg transition-all hover:brightness-110 disabled:opacity-40"
          >
            {sending ? <Spinner className="h-4 w-4" /> : <ArrowUp className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Chat() {
  const [query, setQuery] = useState('');
  const people = usePeople(query);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const active = people?.find((p) => p.key === activeKey) ?? people?.[0];

  return (
    <section className="flex h-full">
      <aside className="flex w-[300px] shrink-0 flex-col border-r border-border">
        <header className="space-y-3 px-4 pb-2 pt-5">
          <h1 className="text-[20px] font-bold tracking-tight">People</h1>
          <div className="flex h-8 items-center gap-2 rounded-lg bg-hover px-2.5 focus-within:ring-2 focus-within:ring-accent/40">
            <Search className="h-3.5 w-3.5 text-subtle" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a person"
              className="flex-1 bg-transparent text-[13px] outline-none placeholder:text-subtle"
            />
          </div>
        </header>
        <div className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
          {people?.map((p) => (
            <PersonRow key={p.key} person={p} active={p.key === active?.key} onClick={() => setActiveKey(p.key)} />
          ))}
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        {active ? (
          <Conversation key={active.key} person={active} />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-subtle">
            <MessagesSquare className="h-10 w-10 opacity-40" strokeWidth={1.4} />
            <p className="text-sm">No conversations yet</p>
          </div>
        )}
      </div>
    </section>
  );
}
