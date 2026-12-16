import { describe, expect, it } from 'vitest';
import type { Thread } from '@/lib/types';
import { briefSection, heuristicLabel } from './triage';

const me = 'alex@lumen.demo';
const thread = (over: Partial<Thread>): Thread => ({
  id: 'a:t',
  accountId: 'a',
  remoteId: 't',
  subject: 'Hello',
  snippet: '',
  participants: [{ email: 'friend@example.com' }],
  date: 0,
  unread: true,
  starred: false,
  hasAttachments: false,
  folderKeys: [],
  messageRemoteIds: [],
  messageCount: 1,
  ...over,
});

describe('heuristicLabel', () => {
  it('detects waiting, reply and automated mail', () => {
    expect(heuristicLabel(thread({ participants: [{ email: 'x@y.com' }, { email: me }] }), me)).toBe('waiting');
    expect(heuristicLabel(thread({ snippet: 'Could you review this?' }), me)).toBe('reply');
    expect(heuristicLabel(thread({ participants: [{ email: 'no-reply@shop.com' }] }), me)).toBe('later');
    expect(heuristicLabel(thread({ subject: 'Photos', snippet: 'Uploaded the best ones.' }), me)).toBe('keep');
  });
});

describe('briefSection', () => {
  it('respects explicit lanes first', () => {
    expect(briefSection(thread({}), me, 'reply')).toBe('reply');
    expect(briefSection(thread({}), me, 'waiting')).toBe('waiting');
    expect(briefSection(thread({}), me, 'later')).toBe('people');
  });

  it('splits automated mail into updates and newsletters', () => {
    expect(briefSection(thread({ participants: [{ email: 'digest@linear.app' }], subject: 'Weekly digest' }), me)).toBe('newsletters');
    expect(briefSection(thread({ participants: [{ email: 'aws-billing@amazon.com' }], subject: 'Your bill' }), me)).toBe('updates');
  });

  it('keeps people mail in the people section', () => {
    expect(briefSection(thread({ subject: 'Photos', snippet: 'Uploaded them.' }), me)).toBe('people');
    expect(briefSection(thread({ snippet: 'Dinner Saturday? You in?' }), me)).toBe('reply');
  });
});
