import { useDraggable } from '@dnd-kit/core';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, ArchiveRestore, Check, CircleDot, Mail, MailOpen, Paperclip, Search, Star, Tag, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { IconButton, Spinner, StarBadge, StarIcon } from '@/components/ui';
import { db } from '@/db';
import { dragSet, type DragData } from '@/features/dnd/MailDnd';
import { useAccounts, useThreadList, useTrashIds, useViewSynced } from '@/hooks/data';
import type { Account, Thread } from '@/lib/types';
import { MOTION } from '@/lib/motion';
import { addRange, rangeSelect, toggleId } from '@/lib/selection';
import { cn, displayName, formatListDate } from '@/lib/utils';
import { useUI, type Density, type Filters } from '@/store/ui';
import { restoreFromTrash, runThreadAction, toggleRead, toggleStar } from '@/sync/actions';
import { ensureFolderSynced, loadMore, remoteSearch } from '@/sync/engine';

const ROW_HEIGHT: Record<Density, number> = { compact: 64, comfortable: 92, roomy: 112 };
const ROW_GAP = 6;
const ENTER_WINDOW_MS = 150;

function SkeletonRows({ density }: { density: Density }) {
  return (
    <div aria-hidden>
      {Array.from({ length: 8 }, (_, i) => (
        <div
          key={i}
          className="mx-2 my-[3px] flex flex-col justify-center gap-2.5 px-3 pl-7"
          style={{ height: ROW_HEIGHT[density] - ROW_GAP, opacity: 1 - i * 0.11 }}
        >
          <div className="flex items-center gap-2">
            <div className="skeleton h-3 rounded-full" style={{ width: `${30 + ((i * 17) % 25)}%` }} />
            <div className="skeleton ml-auto h-2.5 w-10 rounded-full" />
          </div>
          <div className="skeleton h-3 rounded-full" style={{ width: `${60 + ((i * 23) % 30)}%` }} />
          {density !== 'compact' && <div className="skeleton h-2.5 w-1/2 rounded-full" />}
        </div>
      ))}
    </div>
  );
}

function senders(t: Thread, me?: string) {
  const names = t.participants.map((p) => (p.email.toLowerCase() === me ? 'me' : displayName(p)));
  if (!names.length) return '(unknown)';
  return names.length > 3 ? `${names[0]} … ${names.slice(-2).join(', ')}` : names.join(', ');
}

function ThreadRow({
  thread,
  account,
  selected,
  checked,
  selecting,
  dragThreads,
  showAccount,
  density,
  inTrash,
  onPick,
}: {
  thread: Thread;
  account?: Account;
  selected: boolean;
  checked: boolean;
  selecting: boolean;
  dragThreads: () => Thread[];
  showAccount: boolean;
  density: Density;
  inTrash: boolean;
  onPick: (e: MouseEvent, viaCheckbox?: boolean) => void;
}) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({
    id: `thread:${thread.id}`,
    data: { type: 'threads', source: 'list', threads: dragThreads() } satisfies DragData,
  });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      role="option"
      aria-selected={selected || checked}
      tabIndex={-1}
      data-thread-id={thread.id}
      onClick={(e) => onPick(e)}
      style={{ height: ROW_HEIGHT[density] - ROW_GAP }}
      className={cn(
        'group relative mx-2 flex cursor-default flex-col justify-center gap-0.5 rounded-lg px-3 outline-none transition-[background-color,opacity]',
        checked
          ? 'bg-accent/[0.16] ring-1 ring-inset ring-accent/30'
          : selected
            ? 'bg-selected'
            : thread.unread
              ? 'bg-accent/[0.07] hover:bg-accent/[0.12]'
              : 'hover:bg-hover',
        isDragging && 'opacity-40',
      )}
    >
      {thread.unread && <span className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-full bg-accent" />}
      <div className="flex items-center gap-2">
        <button
          type="button"
          role="checkbox"
          aria-checked={checked}
          aria-label={checked ? 'Deselect' : 'Select'}
          title="Select (X)"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onPick(e, true);
          }}
          className="relative -mx-1 grid h-4 w-4 shrink-0 place-items-center active:scale-95"
        >
          <span
            className={cn(
              'h-2 w-2 rounded-full transition-opacity',
              thread.unread ? 'bg-accent' : 'bg-transparent',
              checked || selecting ? 'opacity-0' : 'group-hover:opacity-0',
            )}
          />
          <span
            className={cn(
              'absolute inset-0 grid place-items-center rounded-[5px] border transition',
              checked ? 'border-accent bg-accent text-[var(--accent-fg)]' : 'border-fg/25 bg-elevated hover:border-accent/60',
              checked || selecting ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
            )}
          >
            {checked && <Check className="h-3 w-3" strokeWidth={3} />}
          </span>
        </button>
        <span className={cn('truncate text-[13.5px]', thread.unread ? 'font-bold text-fg' : 'font-normal text-fg/60')}>
          {senders(thread, account?.email.toLowerCase())}
        </span>
        {thread.messageCount > 1 && <span className="text-xs text-subtle">{thread.messageCount}</span>}
        <span
          className={cn(
            'ml-auto flex shrink-0 items-center gap-1.5 text-xs tabular-nums transition-opacity group-focus-within:opacity-0 group-hover:opacity-0',
            thread.unread ? 'font-medium text-accent' : 'text-subtle',
          )}
        >
          {thread.hasAttachments && <Paperclip className="h-3 w-3" />}
          <StarBadge starred={thread.starred} />
          {showAccount && account && (
            <span title={account.email} className="h-1.5 w-1.5 rounded-full" style={{ background: account.color }} />
          )}
          {formatListDate(thread.date)}
        </span>
      </div>
      <div className={cn('truncate pl-4 text-[13px]', thread.unread ? 'font-semibold text-fg' : 'text-fg/55')}>
        {thread.subject}
      </div>
      {density !== 'compact' && (
        <div
          className={cn(
            'pl-4 text-[12.5px]',
            thread.unread ? 'text-muted' : 'text-muted/70',
            density === 'roomy' ? 'line-clamp-2' : 'line-clamp-1',
          )}
        >
          {thread.snippet}
        </div>
      )}

      <div
        className="pointer-events-none absolute right-2 top-2 flex translate-y-0.5 items-center rounded-md border border-border bg-elevated opacity-0 shadow-sm transition group-focus-within:pointer-events-auto group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {inTrash ? (
          <IconButton label="Move to Inbox" shortcut="E" className="h-7 w-7" onClick={() => restoreFromTrash(thread)}>
            <ArchiveRestore />
          </IconButton>
        ) : (
          <IconButton label="Archive" shortcut="E" className="h-7 w-7" onClick={() => runThreadAction(thread, 'archive')}>
            <Archive />
          </IconButton>
        )}
        <IconButton
          label={thread.starred ? 'Unstar' : 'Star'}
          shortcut="S"
          className="h-7 w-7"
          onClick={() => toggleStar(thread)}
        >
          <StarIcon key={thread.id} starred={thread.starred} />
        </IconButton>
        <IconButton
          label={thread.unread ? 'Mark as read' : 'Mark as unread'}
          shortcut="U"
          className="h-7 w-7"
          onClick={() => toggleRead(thread)}
        >
          {thread.unread ? <MailOpen /> : <Mail />}
        </IconButton>
        <IconButton
          label="Label or move"
          shortcut="L"
          className="h-7 w-7"
          onClick={() => useUI.getState().openLabelMenu({ mode: 'label', threadIds: [thread.id] })}
        >
          <Tag />
        </IconButton>
      </div>
    </div>
  );
}

const FILTERS: { key: keyof Filters; label: string; icon: typeof Star }[] = [
  { key: 'unread', label: 'Unread', icon: CircleDot },
  { key: 'starred', label: 'Starred', icon: Star },
  { key: 'attachments', label: 'Attachments', icon: Paperclip },
];

export function ThreadList() {
  const threads = useThreadList();
  const trashIds = useTrashIds();
  const accounts = useAccounts() ?? [];
  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const ui = useUI(
    useShallow((s) => ({
      view: s.view,
      selectedThreadId: s.selectedThreadId,
      select: s.select,
      query: s.query,
      setQuery: s.setQuery,
      searching: s.searching,
      setSearching: s.setSearching,
      searchResults: s.searchResults,
      setSearchResults: s.setSearchResults,
      filters: s.filters,
      toggleFilter: s.toggleFilter,
      setVisibleIds: s.setVisibleIds,
      density: s.density,
      selectedIds: s.selectedIds,
    })),
  );
  const checkedIds = useMemo(() => new Set(ui.selectedIds), [ui.selectedIds]);
  const synced = useViewSynced(ui.view);
  const folderName = useLiveQuery(
    async () => (ui.view.kind === 'folder' ? (await db.folders.get(ui.view.folderId))?.name : undefined),
    [ui.view],
  );
  const title =
    ui.searchResults !== null
      ? 'Search results'
      : ui.view.kind === 'folder'
        ? (folderName ?? '')
        : { inbox: 'Inbox', unread: 'Unread', starred: 'Starred' }[ui.view.kind];

  const rows = threads ?? [];

  // The live query keeps returning the previous view's rows until the new ones load, so wait for them.
  const viewKey = ui.view.kind === 'folder' ? ui.view.folderId : ui.view.kind;
  const [entry, setEntry] = useState({ viewKey, threads, gen: 0, at: 0, pending: false });
  if (entry.viewKey !== viewKey) setEntry({ ...entry, viewKey, threads, pending: true });
  else if (entry.pending && threads !== entry.threads)
    setEntry({ viewKey, threads, gen: entry.gen + 1, at: performance.now(), pending: false });

  const parentRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_HEIGHT[ui.density],
    overscan: 8,
  });
  const items = virtualizer.getVirtualItems();
  const lastIndex = items[items.length - 1]?.index ?? -1;

  useEffect(() => virtualizer.measure(), [ui.density]);

  useEffect(() => ui.setVisibleIds(rows.map((t) => t.id)), [rows]);

  useEffect(() => {
    if (ui.view.kind === 'folder') void ensureFolderSynced(ui.view.folderId);
  }, [ui.view]);

  useEffect(() => {
    if (rows.length && lastIndex >= rows.length - 5 && ui.searchResults === null) void loadMore(ui.view);
  }, [lastIndex, rows.length]);

  useEffect(() => {
    const idx = rows.findIndex((t) => t.id === ui.selectedThreadId);
    if (idx >= 0) virtualizer.scrollToIndex(idx, { align: 'auto' });
  }, [ui.selectedThreadId]);

  const runSearch = async () => {
    const q = ui.query.trim();
    if (!q) return;
    ui.setSearching(true);
    try {
      ui.setSearchResults(await remoteSearch(q));
    } finally {
      ui.setSearching(false);
    }
  };

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') void runSearch();
    if (e.key === 'Escape') {
      ui.setQuery('');
      e.currentTarget.blur();
    }
  };

  const unreadCount = rows.filter((t) => t.unread).length;
  const loading = !threads || (!rows.length && synced === false && !ui.query && ui.searchResults === null);

  // Click opens; Ctrl/Cmd-click or the checkbox toggles; Shift-click selects a range from the anchor.
  const pick = (t: Thread, e: MouseEvent, viaCheckbox = false) => {
    const s = useUI.getState();
    if (e.shiftKey) {
      const anchor = s.selectAnchor ?? s.selectedThreadId;
      const base = s.selectedIds.length || !s.selectedThreadId ? s.selectedIds : [s.selectedThreadId];
      s.setSelection(
        addRange(
          base,
          rangeSelect(
            rows.map((r) => r.id),
            anchor,
            t.id,
          ),
        ),
        anchor ?? t.id,
      );
      window.getSelection()?.removeAllRanges();
    } else if (viaCheckbox || e.metaKey || e.ctrlKey) {
      const withOpen = !viaCheckbox && !s.selectedIds.length && s.selectedThreadId && s.selectedThreadId !== t.id;
      s.setSelection(toggleId(withOpen ? [s.selectedThreadId!] : s.selectedIds, t.id), t.id);
    } else {
      if (s.selectedIds.length) s.clearSelection();
      s.select(t.id);
    }
  };

  return (
    <section className="flex h-full flex-col">
      <header className="space-y-3 px-4 pb-2 pt-4">
        <div className="flex items-baseline gap-2">
          <h1 className="truncate text-xl font-semibold tracking-tight">{title}</h1>
          {unreadCount > 0 && <span className="text-[13px] text-subtle">{unreadCount} unread</span>}
        </div>
        <div className="flex items-center gap-2 rounded-lg bg-hover px-2.5 transition-colors focus-within:bg-bg focus-within:ring-2 focus-within:ring-accent/40">
          {ui.searching ? <Spinner className="h-3.5 w-3.5 text-subtle" /> : <Search className="h-3.5 w-3.5 text-subtle" />}
          <input
            id="search-input"
            value={ui.query}
            onChange={(e) => ui.setQuery(e.target.value)}
            onKeyDown={onSearchKey}
            placeholder="Filter, or press Enter to search everywhere"
            className="h-8 flex-1 bg-transparent text-[13px] outline-none placeholder:text-subtle"
          />
          {ui.query && (
            <button aria-label="Clear search" onClick={() => ui.setQuery('')} className="text-subtle hover:text-fg">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="flex gap-1.5">
          {FILTERS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => ui.toggleFilter(key)}
              className={cn(
                'flex h-6 items-center gap-1 rounded-full border px-2.5 text-xs transition-colors',
                ui.filters[key]
                  ? 'border-accent/40 bg-accent/10 text-accent'
                  : 'border-border text-muted hover:bg-hover hover:text-fg',
              )}
            >
              <Icon className="h-3 w-3" />
              {label}
            </button>
          ))}
        </div>
      </header>

      <div ref={parentRef} className="flex-1 overflow-y-auto pb-4">
        {loading ? (
          <SkeletonRows density={ui.density} />
        ) : rows.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-8 text-center text-subtle">
            <Mail className="h-8 w-8 opacity-40" strokeWidth={1.4} />
            <p className="text-sm">
              {ui.query ? 'No matches. Press Enter to search the server.' : 'Nothing here. Enjoy the calm.'}
            </p>
          </div>
        ) : (
          <div key={entry.gen} style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
            {items.map((item) => {
              const t = rows[item.index];
              // Only rows mounted by the view switch stagger in; rows mounted by scrolling appear as-is.
              const entering = entry.gen > 0 && performance.now() - entry.at < ENTER_WINDOW_MS;
              return (
                <div
                  key={t.id}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    height: item.size,
                    transform: `translateY(${item.start}px)`,
                  }}
                  className="virtual-row py-[3px]"
                >
                  <motion.div
                    initial={entering ? { opacity: 0, y: 10 } : false}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...MOTION.snappy, delay: Math.min(item.index - items[0].index, 10) * 0.03 }}
                  >
                    <ThreadRow
                      thread={t}
                      account={accountById.get(t.accountId)}
                      selected={t.id === ui.selectedThreadId}
                      checked={checkedIds.has(t.id)}
                      selecting={checkedIds.size > 0}
                      dragThreads={() => (checkedIds.has(t.id) ? dragSet(t, rows) : [t])}
                      showAccount={accounts.length > 1 && ui.view.kind !== 'folder'}
                      density={ui.density}
                      inTrash={t.folderKeys.some((k) => trashIds.has(k))}
                      onPick={(e, viaCheckbox) => pick(t, e, viaCheckbox)}
                    />
                  </motion.div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
