import { describe, expect, it } from 'vitest';
import type { FolderRole, Thread } from '@/lib/types';
import { transformThread } from './transform';

const folders: Partial<Record<FolderRole, string>> = {
  inbox: 'a:INBOX',
  archive: 'a:ARCHIVE',
  trash: 'a:TRASH',
  starred: 'a:STARRED',
};
const folderFor = (r: FolderRole) => folders[r];

const thread = (over: Partial<Thread> = {}): Thread => ({
  id: 'a:t1',
  accountId: 'a',
  remoteId: 't1',
  subject: 's',
  snippet: '',
  participants: [],
  date: 0,
  unread: true,
  starred: false,
  hasAttachments: false,
  folderKeys: ['a:INBOX', 'a:LABEL'],
  messageRemoteIds: ['m1'],
  messageCount: 1,
  ...over,
});

describe('transformThread', () => {
  it('archive removes inbox and adds archive', () => {
    expect(transformThread(thread(), 'archive', folderFor).folderKeys.sort()).toEqual(['a:ARCHIVE', 'a:LABEL']);
  });

  it('trash moves the thread only into trash', () => {
    expect(transformThread(thread(), 'trash', folderFor).folderKeys).toEqual(['a:TRASH']);
  });

  it('moveToInbox undoes archive and trash', () => {
    const t = transformThread(thread({ folderKeys: ['a:TRASH'] }), 'moveToInbox', folderFor);
    expect(t.folderKeys).toEqual(['a:INBOX']);
  });

  it('toggles read and star state', () => {
    expect(transformThread(thread(), 'markRead', folderFor).unread).toBe(false);
    const starred = transformThread(thread(), 'star', folderFor);
    expect(starred.starred).toBe(true);
    expect(starred.folderKeys).toContain('a:STARRED');
    expect(transformThread(starred, 'unstar', folderFor).folderKeys).not.toContain('a:STARRED');
  });

  it('does not mutate the input', () => {
    const t = thread();
    transformThread(t, 'trash', folderFor);
    expect(t.folderKeys).toEqual(['a:INBOX', 'a:LABEL']);
  });
});
