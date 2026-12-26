import { Command } from 'cmdk';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Archive,
  ArchiveRestore,
  CircleDot,
  FolderInput,
  Forward,
  Inbox,
  Keyboard,
  Mail,
  Monitor,
  Moon,
  Palette,
  PanelLeft,
  Plus,
  RefreshCw,
  Reply,
  Settings,
  SquarePen,
  Star,
  Sun,
  Tag,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { addAccount } from '@/auth/accounts';
import { Kbd } from '@/components/ui';
import { db } from '@/db';
import { openReply } from '@/features/composer/replies';
import { useAccounts, useFolders, useSelectedThread, useTrashIds } from '@/hooks/data';
import type { ProviderKind } from '@/lib/types';
import { PALETTES } from '@/lib/themes';
import { LAYOUTS } from '@/lib/layouts';
import { displayName, errorMessage, matchesThread } from '@/lib/utils';
import { toast, useUI, type View } from '@/store/ui';
import { restoreFromTrash, runThreadAction, toggleRead, toggleStar } from '@/sync/actions';
import { syncAll } from '@/sync/engine';

function Item({
  icon: Icon,
  children,
  shortcut,
  onSelect,
  value,
}: {
  icon: LucideIcon;
  children: ReactNode;
  shortcut?: string;
  onSelect: () => void;
  value?: string;
}) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className="flex h-9 cursor-default items-center gap-3 rounded-lg px-3 text-[13.5px] text-fg data-[selected=true]:bg-hover"
    >
      <Icon className="h-4 w-4 text-subtle" />
      <span className="truncate">{children}</span>
      {shortcut && (
        <span className="ml-auto flex gap-1">
          {shortcut.split(' ').map((k) => (
            <Kbd key={k}>{k}</Kbd>
          ))}
        </span>
      )}
    </Command.Item>
  );
}

const group =
  'px-1.5 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-subtle';

export function CommandPalette() {
  const open = useUI((s) => s.paletteOpen);
  const setOpen = useUI((s) => s.setPaletteOpen);
  const [search, setSearch] = useState('');
  const accounts = useAccounts() ?? [];
  const folders = useFolders() ?? [];
  const thread = useSelectedThread();
  const trashIds = useTrashIds();
  const inTrash = !!thread?.folderKeys.some((k) => trashIds.has(k));
  const matches = useLiveQuery(async () => {
    const q = search.trim().toLowerCase();
    if (q.length < 2) return [];
    return db.threads
      .orderBy('date')
      .reverse()
      .filter((t) => matchesThread(t, q))
      .limit(8)
      .toArray();
  }, [search]);

  const run = (fn: () => unknown) => () => {
    setOpen(false);
    setSearch('');
    void fn();
  };
  const ui = useUI.getState;
  const goView = (v: View) => {
    ui().setLayout('classic');
    ui().setView(v);
  };
  const connect = (p: ProviderKind) => async () => {
    try {
      const a = await addAccount(p);
      toast(`Connected ${a.email}`);
    } catch (e) {
      toast(errorMessage(e), { tone: 'error' });
    }
  };

  return (
    <Command.Dialog
      open={open}
      onOpenChange={setOpen}
      label="Command menu"
      overlayClassName="anim-overlay fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px]"
      contentClassName="anim-dialog origin-top fixed left-1/2 top-[18%] z-50 w-[620px] max-w-[calc(100vw-2rem)] -translate-x-1/2 overflow-hidden rounded-2xl border border-[var(--glass-border)] bg-elevated shadow-[0_30px_90px_-20px_rgba(30,10,80,0.5)] backdrop-blur-2xl"
    >
      <Command.Input
        value={search}
        onValueChange={setSearch}
        placeholder="Type a command or search mail…"
        className="h-14 w-full border-b border-border bg-transparent px-5 text-[15px] outline-none placeholder:text-subtle"
      />
      <Command.List className="max-h-[420px] overflow-y-auto pb-2">
        <Command.Empty className="py-10 text-center text-sm text-subtle">No results</Command.Empty>

        {matches && matches.length > 0 && (
          <Command.Group heading="Conversations" className={group} forceMount>
            {matches.map((t) => (
              <Command.Item
                key={t.id}
                value={`thread-${t.id}`}
                forceMount
                onSelect={run(() => {
                  ui().setView({ kind: 'inbox' });
                  ui().setQuery(search);
                  ui().setSearchResults([t.id]);
                  ui().select(t.id);
                })}
                className="flex h-11 cursor-default items-center gap-3 rounded-lg px-3 data-[selected=true]:bg-hover"
              >
                <Mail className="h-4 w-4 shrink-0 text-subtle" />
                <div className="min-w-0">
                  <div className="truncate text-[13.5px]">{t.subject}</div>
                  <div className="truncate text-xs text-subtle">{t.participants.map(displayName).join(', ')}</div>
                </div>
              </Command.Item>
            ))}
          </Command.Group>
        )}

        {thread && (
          <Command.Group heading="This conversation" className={group}>
            <Item icon={Reply} shortcut="R" onSelect={run(() => openReply(thread, 'reply'))}>
              Reply
            </Item>
            <Item icon={Forward} shortcut="F" onSelect={run(() => openReply(thread, 'forward'))}>
              Forward
            </Item>
            {inTrash ? (
              <>
                <Item icon={ArchiveRestore} shortcut="E" onSelect={run(() => restoreFromTrash(thread))}>
                  Move to Inbox
                </Item>
                <Item icon={Trash2} shortcut="#" onSelect={run(() => ui().askPurge(thread.id))}>
                  Delete forever
                </Item>
              </>
            ) : (
              <>
                <Item icon={Archive} shortcut="E" onSelect={run(() => runThreadAction(thread, 'archive'))}>
                  Archive
                </Item>
                <Item icon={Trash2} shortcut="#" onSelect={run(() => runThreadAction(thread, 'trash'))}>
                  Delete
                </Item>
              </>
            )}
            <Item icon={Star} shortcut="S" onSelect={run(() => toggleStar(thread))}>
              {thread.starred ? 'Unstar' : 'Star'}
            </Item>
            <Item icon={Mail} shortcut="U" onSelect={run(() => toggleRead(thread))}>
              {thread.unread ? 'Mark as read' : 'Mark as unread'}
            </Item>
            <Item icon={Tag} shortcut="L" onSelect={run(() => ui().openLabelMenu({ mode: 'label', threadIds: [thread.id] }))}>
              Label…
            </Item>
            <Item
              icon={FolderInput}
              shortcut="M"
              onSelect={run(() => ui().openLabelMenu({ mode: 'move', threadIds: [thread.id] }))}
            >
              Move to…
            </Item>
          </Command.Group>
        )}

        <Command.Group heading="Actions" className={group}>
          <Item icon={SquarePen} shortcut="C" onSelect={run(() => ui().openComposer())}>
            New message
          </Item>
          {LAYOUTS.map((l) => (
            <Item key={l.id} icon={l.icon} value={`layout ${l.name}`} onSelect={run(() => ui().setHomeLayout(l.id))}>
              Layout: {l.name}
            </Item>
          ))}
          <Item icon={RefreshCw} onSelect={run(syncAll)}>
            Sync now
          </Item>
          <Item icon={PanelLeft} shortcut="Ctrl+\" onSelect={run(() => ui().setSidebarCollapsed(!ui().sidebarCollapsed))}>
            Toggle sidebar
          </Item>
          <Item icon={Plus} onSelect={run(connect('gmail'))}>
            Add Google account
          </Item>
          <Item icon={Plus} onSelect={run(connect('outlook'))}>
            Add Microsoft account
          </Item>
          <Item icon={Settings} onSelect={run(() => ui().openSettings())}>
            Settings
          </Item>
          <Item icon={Keyboard} shortcut="?" onSelect={run(() => ui().openSettings('shortcuts'))}>
            Keyboard shortcuts
          </Item>
          <Item icon={Sun} onSelect={run(() => ui().setTheme('light'))}>
            Theme: Light
          </Item>
          <Item icon={Moon} onSelect={run(() => ui().setTheme('dark'))}>
            Theme: Dark
          </Item>
          <Item icon={Monitor} onSelect={run(() => ui().setTheme('system'))}>
            Theme: System
          </Item>
          {PALETTES.map((p) => (
            <Item key={p.id} icon={Palette} value={`theme ${p.name}`} onSelect={run(() => ui().setPalette(p.id))}>
              Theme: {p.name}
            </Item>
          ))}
        </Command.Group>

        <Command.Group heading="Go to" className={group}>
          <Item icon={Inbox} shortcut="G I" onSelect={run(() => goView({ kind: 'inbox' }))}>
            Inbox
          </Item>
          <Item icon={CircleDot} shortcut="G U" onSelect={run(() => goView({ kind: 'unread' }))}>
            Unread
          </Item>
          <Item icon={Star} shortcut="G S" onSelect={run(() => goView({ kind: 'starred' }))}>
            Starred
          </Item>
          {folders
            .filter((f) => f.role !== 'inbox')
            .map((f) => {
              const account = accounts.find((a) => a.id === f.accountId);
              return (
                <Item
                  key={f.id}
                  icon={Tag}
                  value={`${f.name} ${account?.email ?? ''}`}
                  onSelect={run(() => goView({ kind: 'folder', folderId: f.id }))}
                >
                  {f.name}
                  {accounts.length > 1 && <span className="ml-2 text-xs text-subtle">{account?.email}</span>}
                </Item>
              );
            })}
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}
