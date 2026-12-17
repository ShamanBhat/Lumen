import {
  Archive,
  CalendarDays,
  Clock,
  MessageSquareReply,
  Newspaper,
  Paperclip,
  Sparkles,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { motion } from 'motion/react';
import { MOTION } from '@/lib/motion';
import { useEffect, useMemo, useState } from 'react';
import { briefDigest } from '@/ai/anthropic';
import { Avatar, Button, IconButton, Spinner } from '@/components/ui';
import { db } from '@/db';
import { useBoard } from '@/features/board/useBoard';
import { useAccounts } from '@/hooks/data';
import type { Thread } from '@/lib/types';
import { cn, displayName, errorMessage, formatListDate } from '@/lib/utils';
import { toast, useUI } from '@/store/ui';
import { moveToLane, type Lane } from '@/sync/lanes';
import { briefSection, type BriefSection } from '@/sync/triage';

const SECTIONS: { id: BriefSection; title: string; hint: string; icon: LucideIcon; color: string; bulk?: boolean }[] = [
  { id: 'reply', title: 'Needs your reply', hint: 'People expecting an answer', icon: MessageSquareReply, color: '#e5484d' },
  { id: 'people', title: 'From people', hint: 'Personal and work mail', icon: Users, color: '#3b82f6' },
  { id: 'waiting', title: 'Waiting on others', hint: 'Comes back when they reply', icon: Clock, color: '#d97706' },
  { id: 'updates', title: 'Updates', hint: 'Notifications, receipts, calendar', icon: Zap, color: '#0d9488', bulk: true },
  { id: 'newsletters', title: 'Newsletters', hint: 'Read when you have time', icon: Newspaper, color: '#8b5cf6', bulk: true },
];

const PREVIEW = 5;

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

function Row({ thread, me }: { thread: Thread; me: Set<string> }) {
  const select = useUI((s) => s.select);
  const sender = [...thread.participants].reverse().find((p) => !me.has(p.email.toLowerCase())) ?? thread.participants[0];
  return (
    <div
      onClick={() => select(thread.id)}
      className="group flex cursor-default items-center gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-hover"
    >
      {sender && <Avatar address={sender} size={28} />}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className={cn('truncate text-[13px]', thread.unread ? 'font-semibold' : 'font-medium text-fg/85')}>
            {sender ? displayName(sender) : '(unknown)'}
          </span>
          <span className="truncate text-[13px] text-fg/80">{thread.subject}</span>
        </div>
        <div className="truncate text-[12px] text-muted">{thread.snippet}</div>
      </div>
      <div className="grid shrink-0 justify-items-end">
        <span className="flex items-center gap-1.5 self-center text-[11px] text-subtle transition-opacity [grid-area:1/1] group-focus-within:opacity-0 group-hover:opacity-0">
          {thread.hasAttachments && <Paperclip className="h-3 w-3" />}
          {thread.unread && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}
          {formatListDate(thread.date)}
        </span>
        <div
          className="pointer-events-none flex translate-x-1 items-center opacity-0 transition [grid-area:1/1] group-focus-within:pointer-events-auto group-focus-within:translate-x-0 group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:translate-x-0 group-hover:opacity-100"
          onClick={(e) => e.stopPropagation()}
        >
          <IconButton label="Archive" className="h-7 w-7" onClick={() => void moveToLane(thread, 'done')}>
            <Archive />
          </IconButton>
          <IconButton label="To reply" className="h-7 w-7" onClick={() => void moveToLane(thread, 'reply')}>
            <MessageSquareReply />
          </IconButton>
          <IconButton label="Waiting on" className="h-7 w-7" onClick={() => void moveToLane(thread, 'waiting')}>
            <Clock />
          </IconButton>
        </div>
      </div>
    </div>
  );
}

async function archiveAll(threads: Thread[], title: string) {
  for (const t of threads) await moveToLane(t, 'done', { silent: true });
  toast(`Archived ${threads.length} in ${title}`, {
    action: {
      label: 'Undo',
      run: async () => {
        for (const t of threads) {
          const current = await db.threads.get(t.id);
          if (current) await moveToLane(current, 'inbox', { silent: true });
        }
      },
    },
  });
}

function AiBrief({ threads, name }: { threads: Thread[]; name: string }) {
  const hasKey = useUI((s) => s.hasAiKey);
  const openSettings = useUI((s) => s.openSettings);
  const [text, setText] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'done'>('idle');

  const run = async () => {
    setStatus('loading');
    setText('');
    try {
      const items = threads.slice(0, 25).map((t) => {
        const last = t.participants[t.participants.length - 1];
        return { from: last ? displayName(last) : '', subject: t.subject, snippet: t.snippet };
      });
      for await (const chunk of briefDigest(items, name)) setText((s) => s + chunk);
      setStatus('done');
    } catch (e) {
      toast(errorMessage(e), { tone: 'error' });
      setStatus('idle');
    }
  };

  if (!hasKey) {
    return (
      <button onClick={() => openSettings('ai')} className="flex items-center gap-2 text-[12.5px] text-subtle hover:text-muted">
        <Sparkles className="h-3.5 w-3.5 text-violet-500" />
        Add an Anthropic key in Settings for an AI summary of your day
      </button>
    );
  }

  return (
    <div className="ai-ring rounded-2xl px-5 py-4 shadow-sm">
      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-violet-500" />
        <span className="text-[13px] font-semibold">Today at a glance</span>
        <Button className="ml-auto" onClick={() => void run()} disabled={status === 'loading'}>
          {status === 'loading' ? <Spinner /> : <Sparkles />}
          {status === 'done' ? 'Regenerate' : 'Generate AI brief'}
        </Button>
      </div>
      {(text || status === 'loading') && (
        <div className={cn('mt-3 whitespace-pre-wrap text-[13.5px] leading-relaxed', !text && 'animate-pulse text-subtle')}>
          {text || 'Reading your inbox…'}
        </div>
      )}
    </div>
  );
}

export function Brief() {
  const board = useBoard();
  const accounts = useAccounts() ?? [];
  const setVisibleIds = useUI((s) => s.setVisibleIds);
  const [expanded, setExpanded] = useState<Set<BriefSection>>(new Set());
  const me = useMemo(() => new Set(accounts.map((a) => a.email.toLowerCase())), [accounts]);
  const meByAccount = useMemo(() => new Map(accounts.map((a) => [a.id, a.email.toLowerCase()])), [accounts]);

  const sections = useMemo(() => {
    const out: Record<BriefSection, Thread[]> = { reply: [], people: [], waiting: [], updates: [], newsletters: [] };
    if (!board) return out;
    for (const lane of ['inbox', 'reply', 'waiting', 'later'] as Lane[]) {
      for (const t of board[lane]) out[briefSection(t, meByAccount.get(t.accountId) ?? '', lane)].push(t);
    }
    return out;
  }, [board, meByAccount]);

  const all = SECTIONS.flatMap((s) => sections[s.id]);
  useEffect(() => setVisibleIds(all.map((t) => t.id)), [sections]);

  const unread = all.filter((t) => t.unread).length;
  const firstName = (accounts[0]?.name ?? '').split(' ')[0];
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  const stats = [
    { label: 'unread', value: unread },
    { label: 'need a reply', value: sections.reply.length },
    { label: 'waiting', value: sections.waiting.length },
  ];

  return (
    <section className="h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl space-y-6 px-8 py-8">
        <motion.header initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
          <div className="flex items-center gap-2 text-[12.5px] font-medium text-subtle">
            <CalendarDays className="h-3.5 w-3.5" /> {today}
          </div>
          <h1 className="text-[32px] font-bold leading-tight tracking-tight">
            {greeting()}
            {firstName && `, ${firstName}`}.
          </h1>
          <div className="flex flex-wrap gap-2">
            {stats.map((s) => (
              <span key={s.label} className="rounded-full border border-[var(--glass-border)] bg-elevated px-3 py-1 text-[12.5px] shadow-xs">
                <b className="tabular-nums">{s.value}</b> <span className="text-muted">{s.label}</span>
              </span>
            ))}
          </div>
        </motion.header>

        <AiBrief threads={all} name={firstName || 'the user'} />

        <div className="grid gap-4 md:grid-cols-2">
          {SECTIONS.map((s, i) => {
            const threads = sections[s.id];
            if (!threads.length) return null;
            const open = expanded.has(s.id);
            const shown = open ? threads : threads.slice(0, PREVIEW);
            return (
              <motion.div
                key={s.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...MOTION.sheet, delay: 0.04 * i }}
                className={cn(
                  'rounded-2xl border border-[var(--glass-border)] bg-[var(--column)] p-2',
                  (s.id === 'reply' || s.id === 'people') && 'md:col-span-2',
                )}
              >
                <div className="flex items-center gap-2 px-3 pb-1 pt-2">
                  <span className="grid h-6 w-6 place-items-center rounded-lg" style={{ background: `${s.color}22`, color: s.color }}>
                    <s.icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-[14px] font-semibold">{s.title}</span>
                  <span className="text-[12px] tabular-nums text-subtle">{threads.length}</span>
                  <span className="hidden text-[12px] text-subtle sm:inline">· {s.hint}</span>
                  {s.bulk && (
                    <Button variant="ghost" className="ml-auto h-7" onClick={() => void archiveAll(threads, s.title)}>
                      <Archive /> Archive all
                    </Button>
                  )}
                </div>
                <div>
                  {shown.map((t) => (
                    <Row key={t.id} thread={t} me={me} />
                  ))}
                </div>
                {threads.length > PREVIEW && (
                  <button
                    onClick={() =>
                      setExpanded((e) => {
                        const next = new Set(e);
                        if (next.has(s.id)) next.delete(s.id);
                        else next.add(s.id);
                        return next;
                      })
                    }
                    className="w-full rounded-lg px-3 py-1.5 text-left text-[12.5px] font-medium text-accent hover:bg-hover"
                  >
                    {open ? 'Show less' : `Show all ${threads.length}`}
                  </button>
                )}
              </motion.div>
            );
          })}
        </div>

        {!all.length && board && (
          <div className="py-16 text-center text-subtle">
            <p className="text-lg font-semibold text-fg">Nothing new today</p>
            <p className="text-sm">Your inbox is clear. Enjoy the quiet.</p>
          </div>
        )}
      </div>
    </section>
  );
}
