import { useLiveQuery } from 'dexie-react-hooks';
import {
  Archive,
  Check,
  ChevronRight,
  CircleDot,
  Inbox,
  Pencil,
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
import { useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { reconnectAccount } from '@/auth/accounts';
import { IconButton, Kbd, Logo, Spinner, modKey } from '@/components/ui';
import { db } from '@/db';
import { useAccounts } from '@/hooks/data';
import type { Account, Folder, FolderRole } from '@/lib/types';
import { layoutInfo } from '@/lib/layouts';
import { MOTION } from '@/lib/motion';
import { cn, errorMessage } from '@/lib/utils';
import { toast, useUI, type View } from '@/store/ui';
import { syncAll } from '@/sync/engine';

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
  active,
  onClick,
  color,
}: {
  icon: LucideIcon;
  label: string;
  count?: number;
  active: boolean;
  onClick: () => void;
  color?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'group relative flex h-[30px] w-full items-center gap-2.5 rounded-md px-2 text-left text-[13.5px] transition active:scale-[0.98]',
        active ? 'font-medium text-fg' : 'text-muted hover:bg-hover hover:text-fg',
      )}
    >
      {active && (
        <motion.span layoutId="nav-active" className="absolute inset-0 rounded-md bg-selected" transition={MOTION.snappy} />
      )}
      <Icon className="relative h-4 w-4 shrink-0" style={color ? { color } : undefined} strokeWidth={active ? 2.2 : 1.8} />
      <span className="relative truncate">{label}</span>
      {!!count && <span className="relative ml-auto text-xs tabular-nums text-subtle">{count}</span>}
    </button>
  );
}

function AccountSection({ account, folders }: { account: Account; folders: Folder[] }) {
  const [open, setOpen] = useState(true);
  const [showLabels, setShowLabels] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const { layout, rawView, setLayout, rawSetView, needsReauth } = useUI(
    useShallow((s) => ({
      layout: s.layout,
      rawView: s.view,
      setLayout: s.setLayout,
      rawSetView: s.setView,
      needsReauth: !!s.reauth[account.id],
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
        count={f.unread}
        active={sameView(view, { kind: 'folder', folderId: f.id })}
        onClick={() => setView({ kind: 'folder', folderId: f.id })}
      />
    </motion.div>
  );

  return (
    <div className="mt-4">
      <button
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-[11.5px] font-medium text-subtle hover:text-muted"
      >
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: account.color }} />
        <span className="truncate">{account.email}</span>
        <ChevronRight className={cn('ml-auto h-3 w-3 transition-transform', open && 'rotate-90')} />
      </button>
      {needsReauth && (
        <button
          onClick={reconnect}
          disabled={reconnecting}
          className="mx-2 my-1 flex w-[calc(100%-1rem)] items-center gap-2 rounded-md bg-amber-500/10 px-2 py-1.5 text-left text-xs text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
        >
          {reconnecting ? <Spinner className="h-3.5 w-3.5" /> : <TriangleAlert className="h-3.5 w-3.5" />}
          Reconnect account
        </button>
      )}
      <Collapsible open={open} className="mt-0.5 space-y-px">
        {system.map(item)}
        {labels.length > 0 && (
          <>
            <motion.div variants={ITEM_VARIANTS}>
              <button
                onClick={() => setShowLabels(!showLabels)}
                className="flex h-[30px] w-full items-center gap-2.5 rounded-md px-2 text-[13.5px] text-subtle hover:bg-hover"
              >
                <ChevronRight className={cn('h-4 w-4 transition-transform', showLabels && 'rotate-90')} />
                {account.provider === 'gmail' ? 'Labels' : 'Folders'}
              </button>
            </motion.div>
            <Collapsible open={showLabels} className="ml-3 space-y-px">
              {labels.map(item)}
            </Collapsible>
          </>
        )}
      </Collapsible>
    </div>
  );
}

export function Sidebar() {
  const accounts = useAccounts() ?? [];
  const folders = useLiveQuery(() => db.folders.toArray(), []) ?? [];
  const { layout, homeLayout, setLayout, view: rawView, setView: rawSetView, syncing, openComposer, openSettings, setPaletteOpen } = useUI(
    useShallow((s) => ({
      layout: s.layout,
      homeLayout: s.homeLayout,
      setLayout: s.setLayout,
      view: s.view,
      setView: s.setView,
      syncing: s.syncing,
      openComposer: s.openComposer,
      openSettings: s.openSettings,
      setPaletteOpen: s.setPaletteOpen,
    })),
  );
  const view = layout === 'classic' ? rawView : null;
  const setView = (v: View) => {
    setLayout('classic');
    rawSetView(v);
  };
  const inboxUnread = folders.filter((f) => f.role === 'inbox').reduce((n, f) => n + (f.unread ?? 0), 0);

  return (
    <aside className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-4 pb-3 pt-4">
        <Logo />
        <span className="text-[15px] font-semibold tracking-tight">Lumen</span>
        <IconButton label="New message" shortcut="C" className="ml-auto" onClick={() => openComposer()}>
          <SquarePen />
        </IconButton>
      </div>

      <button
        onClick={() => setPaletteOpen(true)}
        className="mx-3 mb-3 flex items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--glass-border)] bg-bg px-2.5 py-1.5 text-[13px] text-subtle shadow-xs backdrop-blur transition-colors hover:text-muted"
      >
        <Search className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">Search…</span>
        <span className="ml-auto">
          <Kbd>{modKey}K</Kbd>
        </span>
      </button>

      <motion.nav layoutScroll className="flex-1 overflow-y-auto px-2 pb-4">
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
            active={sameView(view, { kind: 'starred' })}
            onClick={() => setView({ kind: 'starred' })}
          />
        </div>
        {accounts.map((a) => (
          <AccountSection key={a.id} account={a} folders={folders.filter((f) => f.accountId === a.id)} />
        ))}
      </motion.nav>

      <footer className="flex items-center gap-1 border-t border-border px-3 py-2">
        <span className="flex items-center gap-1.5 text-xs text-subtle">
          {syncing ? (
            <>
              <Spinner className="h-3 w-3" /> Syncing…
            </>
          ) : (
            <>
              <Check className="h-3 w-3" /> Up to date
            </>
          )}
        </span>
        <IconButton label="Sync now" className="ml-auto" onClick={() => void syncAll()}>
          <RefreshCw />
        </IconButton>
        <IconButton label="Settings" onClick={() => openSettings()}>
          <SettingsIcon />
        </IconButton>
      </footer>
    </aside>
  );
}
