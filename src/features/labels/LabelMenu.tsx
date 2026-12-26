import { Command } from 'cmdk';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, FolderInput, Minus, Plus, Tag } from 'lucide-react';
import { useState } from 'react';
import { db } from '@/db';
import { canDropOn } from '@/features/dnd/MailDnd';
import type { Folder, Thread } from '@/lib/types';
import { cn, errorMessage } from '@/lib/utils';
import { toast, useUI } from '@/store/ui';
import { createLabel, moveThreadsToFolder, setLabel } from '@/sync/labels';

const ROLE_ORDER = ['inbox', 'custom', 'archive', 'starred', 'spam', 'trash'];

export function LabelMenu() {
  const menu = useUI((s) => s.labelMenu);
  const [search, setSearch] = useState('');
  const data = useLiveQuery(async () => {
    if (!menu) return null;
    const threads = (await db.threads.bulkGet(menu.threadIds)).filter((t): t is Thread => !!t);
    const accountIds = [...new Set(threads.map((t) => t.accountId))];
    const [accounts, folders] = await Promise.all([
      db.accounts.bulkGet(accountIds),
      db.folders.where('accountId').anyOf(accountIds).toArray(),
    ]);
    return { threads, accounts: accounts.filter((a) => !!a), folders };
  }, [menu]);

  const close = () => {
    useUI.getState().openLabelMenu(null);
    setSearch('');
  };

  const threads = data?.threads ?? [];
  const account = data?.accounts[0];
  const multiAccount = (data?.accounts.length ?? 0) > 1;
  // Outlook folders are exclusive, so "label" there is a move.
  const labelMode = menu?.mode === 'label' && !multiAccount && account?.provider === 'gmail';
  const folders = (data?.folders ?? [])
    .filter((f) =>
      labelMode
        ? f.role === 'custom'
        : threads.length > 0 &&
          canDropOn(
            f,
            threads.filter((t) => t.accountId === f.accountId),
          ),
    )
    .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || a.name.localeCompare(b.name));

  const name = search.trim();
  const exists = folders.some((f) => f.name.toLowerCase() === name.toLowerCase());

  const apply = async (folder: Folder) => {
    try {
      if (labelMode) {
        const on = !threads.every((t) => t.folderKeys.includes(folder.id));
        await setLabel(threads, folder, on);
      } else {
        close();
        if (threads.length > 1) useUI.getState().clearSelection();
        await moveThreadsToFolder(threads, folder);
      }
    } catch (e) {
      toast(errorMessage(e), { tone: 'error' });
    }
  };

  const create = async () => {
    if (!account || !name) return;
    try {
      const folder = await createLabel(account, name);
      setSearch('');
      await apply(folder);
    } catch (e) {
      toast(`Couldn't create "${name}": ${errorMessage(e)}`, { tone: 'error' });
    }
  };

  const title = labelMode ? 'Label as…' : 'Move to…';
  const count = threads.length > 1 ? ` ${threads.length} conversations` : '';

  return (
    <Command.Dialog
      open={!!menu}
      onOpenChange={(o) => !o && close()}
      label={title}
      overlayClassName="anim-overlay fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px]"
      contentClassName="anim-dialog origin-top fixed left-1/2 top-[20%] z-50 w-[420px] max-w-[calc(100vw-2rem)] -translate-x-1/2 overflow-hidden rounded-2xl border border-[var(--glass-border)] bg-elevated shadow-[0_30px_90px_-20px_rgba(30,10,80,0.5)] backdrop-blur-2xl"
    >
      <div className="flex items-center gap-2 px-4 pt-3 text-[12px] font-medium text-subtle">
        {labelMode ? <Tag className="h-3.5 w-3.5" /> : <FolderInput className="h-3.5 w-3.5" />}
        {title}
        {count}
      </div>
      <Command.Input
        value={search}
        onValueChange={setSearch}
        placeholder={labelMode ? 'Find or create a label…' : 'Find or create a folder…'}
        className="h-12 w-full border-b border-border bg-transparent px-4 text-[14.5px] outline-none placeholder:text-subtle"
      />
      <Command.List className="max-h-[360px] overflow-y-auto p-1.5">
        {!name && !folders.length && (
          <div className="py-8 text-center text-sm text-subtle">
            {labelMode ? 'No labels yet. Type a name to create one.' : 'No folders'}
          </div>
        )}
        {folders.map((f) => {
          const on = threads.filter((t) => t.folderKeys.includes(f.id)).length;
          const state = on === 0 ? 'off' : on === threads.length ? 'on' : 'some';
          return (
            <Command.Item
              key={f.id}
              value={`${f.name} ${f.id}`}
              onSelect={() => void apply(f)}
              className="flex h-9 cursor-default items-center gap-3 rounded-lg px-3 text-[13.5px] data-[selected=true]:bg-hover"
            >
              {labelMode ? (
                <span
                  className={cn(
                    'grid h-4 w-4 place-items-center rounded border',
                    state === 'off' ? 'border-fg/30' : 'border-accent bg-accent text-[var(--accent-fg)]',
                  )}
                >
                  {state === 'on' && <Check className="h-3 w-3" strokeWidth={3} />}
                  {state === 'some' && <Minus className="h-3 w-3" strokeWidth={3} />}
                </span>
              ) : (
                <FolderInput className="h-4 w-4 text-subtle" />
              )}
              <span className="truncate">{f.name}</span>
              {multiAccount && (
                <span className="ml-auto truncate text-xs text-subtle">
                  {data?.accounts.find((a) => a.id === f.accountId)?.email}
                </span>
              )}
            </Command.Item>
          );
        })}
        {name && !exists && account && !multiAccount && (
          <Command.Item
            value={`create ${name}`}
            forceMount
            onSelect={() => void create()}
            className="flex h-9 cursor-default items-center gap-3 rounded-lg px-3 text-[13.5px] data-[selected=true]:bg-hover"
          >
            <Plus className="h-4 w-4 text-accent" />
            <span className="truncate">
              Create “{name}”{labelMode ? '' : ' and move'}
            </span>
          </Command.Item>
        )}
      </Command.List>
    </Command.Dialog>
  );
}
