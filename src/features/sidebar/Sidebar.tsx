import { useLiveQuery } from 'dexie-react-hooks';
import {
  Archive,
  Check,
  ChevronRight,
  CircleDot,
  Inbox,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings as SettingsIcon,
  ShieldAlert,
  SquarePen,
  Star,
  Tag,
  Trash2,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { AnimatePresence, motion, type Variants } from 'motion/react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { reconnectAccount } from '@/auth/accounts';
import { IconButton, Kbd, Logo, Wordmark, Spinner, modKey } from '@/components/ui';
import { db } from '@/db';
import { useFolderDrop } from '@/features/dnd/MailDnd';
import { useAccounts, useDraftCounts, useStarredCount } from '@/hooks/data';
import type { Account, Folder, FolderRole } from '@/lib/types';
import { layoutInfo } from '@/lib/layouts';
import { MOTION } from '@/lib/motion';
import { cn, errorMessage } from '@/lib/utils';
import { toast, useUI, type View } from '@/store/ui';
import { syncAll } from '@/sync/engine';
import { createLabel } from '@/sync/labels';

const ROLE_ORDER: FolderRole[] = ['inbox', 'starred', 'important', 'drafts', 'sent', 'archive', 'spam', 'trash'];
const ROLE_ICON: Record<FolderRole, LucideIcon> = {
  inbox: Inbox,
  starred: Star,
  important: Tag,
  drafts: Pencil,
  sent: Send,
  archive: Archive,
  spam: ShieldAlert,
  trash: Trash2,
  custom: Tag,
};

const sameView = (a: View | null, b: View) =>
  !!a && a.kind === b.kind && (a.kind !== 'folder' || (b.kind === 'folder' && a.folderId === b.folderId));

const LIST_VARIANTS: Variants = {
  closed: { height: 0, opacity: 0, transition: MOTION.snappy },
  open: { height: 'auto', opacity: 1, transition: { ...MOTION.sheet, staggerChildren: 0.025, delayChildren: 0.04 } },
};

const ITEM_VARIANTS: Variants = {
  closed: { opacity: 0, x: -8 },
  open: { opacity: 1, x: 0, transition: MOTION.snappy },
};

// Height grows while the items fade in one after another.
function Collapsible({ open, className, children }: { open: boolean; className?: string; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          variants={LIST_VARIANTS}
          initial="closed"
          animate="open"
          exit="closed"
          className={cn('overflow-hidden', className)}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function NavItem({
  icon: Icon,
  label,
  count,
  dot = true,
  active,
  onClick,
  color,
  folder,
}: {
  icon: LucideIcon;
  label: string;
  count?: number;
  /** Show the count as a dot in the rail. */
  dot?: boolean;
  active: boolean;
  onClick: () => void;
  color?: string;
  /** Makes the item a drop target for dragged conversations. */
  folder?: Folder;
}) {
  const collapsed = useUI((s) => s.sidebarCollapsed);
  const drop = useFolderDrop(folder);
  return (
    <button
      ref={drop.ref}
      onClick={onClick}
      title={collapsed ? label : undefined}
      className={cn(
        'group relative flex h-[30px] w-full items-center gap-2.5 whitespace-nowrap rounded-md px-2.5 text-left text-[13.5px] transition active:scale-[0.98]',
        active ? 'font-medium text-fg' : 'text-muted hover:text-fg',
      )}
    >
      <span
        className={cn(
          'morph absolute inset-y-0 left-0 w-full rounded-md transition-colors group-data-[collapsed]/side:w-9',
          !active && 'group-hover:bg-hover',
          drop.valid && 'ring-1 ring-accent/30',
          drop.over && 'bg-accent/15 ring-2 ring-accent/60',
        )}
      >
        {active && (
          <motion.span layoutId="nav-active" className="absolute inset-0 rounded-md bg-selected" transition={MOTION.snappy} />
        )}
        {!!count && dot && <span className="morph-rail absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-accent" />}
      </span>
      <Icon className="relative h-4 w-4 shrink-0" style={color ? { color } : undefined} strokeWidth={active ? 2.2 : 1.8} />
      <span className="morph-label relative truncate">{label}</span>
      {!!count && <span className="morph-label relative ml-auto text-xs tabular-nums text-subtle">{count}</span>}
    </button>
  );
}

function NewLabel({ account }: { account: Account }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = name.trim();
    if (!value) return setEditing(false);
    setBusy(true);
    try {
      await createLabel(account, value);
      setName('');
      setEditing(false);
    } catch (err) {
      toast(`Couldn't create "${value}": ${errorMessage(err)}`, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  if (!editing) {
    return (
      <button
        onClick={() => setEditing(true)}
        className="flex h-[30px] w-full items-center gap-2.5 rounded-md px-2 text-[13px] text-subtle transition hover:bg-hover hover:text-fg active:scale-[0.98]"
      >
        <Plus className="h-4 w-4" />
        {account.provider === 'gmail' ? 'New label' : 'New folder'}
      </button>
    );
  }
  return (
    <form onSubmit={submit} className="flex h-[30px] items-center gap-2 rounded-md bg-hover px-2 ring-2 ring-accent/40">
      {busy ? <Spinner className="h-3.5 w-3.5 text-subtle" /> : <Tag className="h-4 w-4 text-subtle" />}
      <input
        autoFocus
        value={name}
        disabled={busy}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => !name.trim() && setEditing(false)}
        onKeyDown={(e) => e.key === 'Escape' && (setName(''), setEditing(false))}
        placeholder={account.provider === 'gmail' ? 'Label name' : 'Folder name'}
        maxLength={80}
        className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-subtle"
      />
    </form>
  );
}

function AccountSection({ account, folders }: { account: Account; folders: Folder[] }) {
  const [open, setOpen] = useState(true);
  const [showLabels, setShowLabels] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const drafts = useDraftCounts();
  const { layout, rawView, setLayout, rawSetView, needsReauth, collapsed, setCollapsed } = useUI(
    useShallow((s) => ({
      layout: s.layout,
      rawView: s.view,
      setLayout: s.setLayout,
      rawSetView: s.setView,
      needsReauth: !!s.reauth[account.id],
      collapsed: s.sidebarCollapsed,
      setCollapsed: s.setSidebarCollapsed,
    })),
  );
  const view = layout === 'classic' ? rawView : null;
  const setView = (v: View) => {
    setLayout('classic');
    rawSetView(v);
  };
  const system = folders
    .filter((f) => f.role !== 'custom')
    .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
  const labels = folders.filter((f) => f.role === 'custom').sort((a, b) => a.name.localeCompare(b.name));

  const reconnect = async () => {
    setReconnecting(true);
    try {
      await reconnectAccount(account);
    } catch (e) {
      toast(errorMessage(e), { tone: 'error' });
    } finally {
      setReconnecting(false);
    }
  };

  const item = (f: Folder) => (
    <motion.div key={f.id} variants={ITEM_VARIANTS}>
      <NavItem
        icon={ROLE_ICON[f.role]}
        label={f.name}
        count={f.role === 'drafts' ? drafts[f.id] : f.unread}
        dot={f.role !== 'drafts'}
        active={sameView(view, { kind: 'folder', folderId: f.id })}
        onClick={() => setView({ kind: 'folder', folderId: f.id })}
        folder={f}
      />
    </motion.div>
  );

  return (
    <div className="mt-4">
      <button
        onClick={() => (collapsed ? setCollapsed(false) : setOpen(!open))}
        title={collapsed ? account.email : undefined}
        className="flex w-full items-center gap-1.5 whitespace-nowrap rounded py-1 pl-3.5 pr-2 text-[11.5px] font-medium text-subtle hover:text-muted"
      >
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: account.color }} />
        <span className="morph-label truncate">{account.email}</span>
        <ChevronRight className={cn('morph-label ml-auto h-3 w-3 shrink-0 transition-transform', open && 'rotate-90')} />
      </button>
      <Collapsible open={needsReauth && !collapsed}>
        <button
          onClick={reconnect}
          disabled={reconnecting}
          className="mx-2 my-1 flex w-[calc(100%-1rem)] items-center gap-2 rounded-md bg-amber-500/10 px-2 py-1.5 text-left text-xs text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
        >
          {reconnecting ? <Spinner className="h-3.5 w-3.5" /> : <TriangleAlert className="h-3.5 w-3.5" />}
          Reconnect account
        </button>
      </Collapsible>
      <Collapsible open={open || collapsed} className="mt-0.5 space-y-px">
        {system.map((f) =>
          f.role === 'inbox' ? (
            <Collapsible key={f.id} open={!collapsed}>
              {item(f)}
            </Collapsible>
          ) : (
            item(f)
          ),
        )}
        <motion.div variants={ITEM_VARIANTS}>
          <button
            onClick={() => (collapsed ? setCollapsed(false) : setShowLabels(!showLabels))}
            title={collapsed ? (account.provider === 'gmail' ? 'Labels' : 'Folders') : undefined}
            className="group relative flex h-[30px] w-full items-center gap-2.5 whitespace-nowrap rounded-md px-2.5 text-[13.5px] text-subtle hover:text-fg"
          >
            <span className="morph absolute inset-y-0 left-0 w-full rounded-md transition-colors group-hover:bg-hover group-data-[collapsed]/side:w-9" />
            <span className="relative h-4 w-4 shrink-0">
              <ChevronRight
                className={cn('morph-label absolute inset-0 h-4 w-4 transition-transform', showLabels && 'rotate-90')}
              />
              <Tag className="morph-rail absolute inset-0 h-4 w-4" strokeWidth={1.8} />
            </span>
            <span className="morph-label relative">{account.provider === 'gmail' ? 'Labels' : 'Folders'}</span>
            {labels.length > 0 && <span className="morph-label relative ml-auto text-xs tabular-nums">{labels.length}</span>}
          </button>
        </motion.div>
        <Collapsible open={showLabels && !collapsed} className="ml-3 space-y-px">
          {labels.map(item)}
          <motion.div variants={ITEM_VARIANTS}>
            <NewLabel account={account} />
          </motion.div>
        </Collapsible>
      </Collapsible>
    </div>
  );
}

function ago(ms: number) {
  const s = Math.round(ms / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
}

function SyncStatus({ syncing, syncedAt }: { syncing: boolean; syncedAt: number | null }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);
  const label = syncing ? 'Syncing…' : syncedAt ? `Synced ${ago(Math.max(0, now - syncedAt))}` : 'Up to date';
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={label}
        initial={{ opacity: 0, y: 3 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -3 }}
        className="flex h-full min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap text-xs text-subtle"
        title={label}
        aria-live="polite"
      >
        {!syncing && <Check className="h-3 w-3 shrink-0" />}
        <span className="truncate">{label}</span>
      </motion.span>
    </AnimatePresence>
  );
}

export function Sidebar({ width }: { width: number }) {
  const accounts = useAccounts() ?? [];
  const starred = useStarredCount();
  const folders = useLiveQuery(() => db.folders.toArray(), []) ?? [];
  const {
    layout,
    homeLayout,
    setLayout,
    view: rawView,
    setView: rawSetView,
    syncing,
    syncedAt,
    openComposer,
    openSettings,
    setPaletteOpen,
    collapsed,
    setCollapsed,
  } = useUI(
    useShallow((s) => ({
      layout: s.layout,
      homeLayout: s.homeLayout,
      setLayout: s.setLayout,
      view: s.view,
      setView: s.setView,
      syncing: s.syncing,
      syncedAt: s.syncedAt,
      openComposer: s.openComposer,
      openSettings: s.openSettings,
      setPaletteOpen: s.setPaletteOpen,
      collapsed: s.sidebarCollapsed,
      setCollapsed: s.setSidebarCollapsed,
    })),
  );
  const view = layout === 'classic' ? rawView : null;
  const setView = (v: View) => {
    setLayout('classic');
    rawSetView(v);
  };
  const inboxUnread = folders.filter((f) => f.role === 'inbox').reduce((n, f) => n + (f.unread ?? 0), 0);

  // Fixed-width content: everything sits on a 28px icon column, so the rail is just the clipped left edge.
  const row = width >= 128;
  const status = row && width >= 196;
  const slot = (i: number) =>
    collapsed
      ? { left: 12, top: 8 + i * 36 }
      : row
        ? { left: width - 12 - (3 - i) * 32 - (2 - i) * 4, top: 8 }
        : { left: width - 44, top: 8 + i * 36 };

  return (
    <aside data-collapsed={collapsed || undefined} className="group/side flex h-full flex-col" style={{ width }}>
      <div className="relative h-[60px] shrink-0">
        <div className="morph-label absolute inset-x-12 top-4 flex h-8 items-center justify-center gap-2">
          <Logo open={folders.length > 0 && inboxUnread === 0} />
          <Wordmark className="h-[26px]" />
        </div>
        <IconButton
          label="New message"
          shortcut="C"
          className="morph absolute top-4"
          style={{ left: collapsed ? 12 : width - 48 }}
          onClick={() => openComposer()}
        >
          <SquarePen />
        </IconButton>
      </div>

      <button
        onClick={() => setPaletteOpen(true)}
        title={collapsed ? `Search  ${modKey}K` : undefined}
        style={{ width: collapsed ? 32 : width - 24 }}
        className="morph mb-3 ml-3 flex h-8 shrink-0 items-center gap-2 overflow-hidden whitespace-nowrap rounded-lg border border-[var(--glass-border)] bg-bg px-2 text-[13px] text-subtle shadow-xs backdrop-blur transition-colors hover:text-muted group-data-[collapsed]/side:border-transparent group-data-[collapsed]/side:bg-transparent group-data-[collapsed]/side:shadow-none group-data-[collapsed]/side:hover:bg-hover"
      >
        <Search className="h-3.5 w-3.5 shrink-0" />
        <span className="morph-label truncate">Search…</span>
        <span className="morph-label ml-auto">
          <Kbd>{modKey}K</Kbd>
        </span>
      </button>

      <motion.nav layoutScroll className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 pb-4">
        <div className="space-y-px">
          {homeLayout !== 'classic' && (
            <NavItem
              icon={layoutInfo(homeLayout).icon}
              label={layoutInfo(homeLayout).name}
              active={layout === homeLayout}
              onClick={() => setLayout(homeLayout)}
            />
          )}
          <NavItem
            icon={Inbox}
            label={accounts.length > 1 ? 'All Inboxes' : 'Inbox'}
            count={inboxUnread}
            active={sameView(view, { kind: 'inbox' })}
            onClick={() => setView({ kind: 'inbox' })}
          />
          <NavItem
            icon={CircleDot}
            label="Unread"
            active={sameView(view, { kind: 'unread' })}
            onClick={() => setView({ kind: 'unread' })}
          />
          <NavItem
            icon={Star}
            label="Starred"
            count={starred}
            dot={false}
            active={sameView(view, { kind: 'starred' })}
            onClick={() => setView({ kind: 'starred' })}
          />
        </div>
        {accounts.map((a) => (
          <AccountSection key={a.id} account={a} folders={folders.filter((f) => f.accountId === a.id)} />
        ))}
      </motion.nav>

      <footer className="morph relative shrink-0 border-t border-border" style={{ height: collapsed || !row ? 120 : 48 }}>
        {status && (
          <div className="morph-label absolute left-3 top-2 h-8" style={{ width: width - 24 - 104 - 8 }}>
            <SyncStatus syncing={syncing} syncedAt={syncedAt} />
          </div>
        )}
        <IconButton label="Sync now" className="morph absolute" style={slot(0)} onClick={() => void syncAll()}>
          <RefreshCw className={cn(syncing && 'animate-spin')} />
        </IconButton>
        <IconButton label="Settings" className="morph absolute" style={slot(1)} onClick={() => openSettings()}>
          <SettingsIcon />
        </IconButton>
        <IconButton
          label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          shortcut={`${modKey}\\`}
          className="morph absolute"
          style={slot(2)}
          onClick={() => setCollapsed(!collapsed)}
        >
          <span className="relative h-4 w-4">
            <PanelLeftClose className="morph-label absolute inset-0" />
            <PanelLeftOpen className="morph-rail absolute inset-0" />
          </span>
        </IconButton>
      </footer>
    </aside>
  );
}
