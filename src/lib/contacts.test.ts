import { describe, expect, it } from 'vitest';
import { matchContacts, rankContacts } from './contacts';

const now = Date.UTC(2026, 0, 31);
const day = 86_400_000;

describe('rankContacts', () => {
  it('merges by email case-insensitively and ranks frequent + recent first', () => {
    const ranked = rankContacts(
      [
        { address: { email: 'Ann@x.com' }, date: now - day },
        { address: { email: 'ann@x.com', name: 'Ann Lee' }, date: now },
        { address: { email: 'old@x.com', name: 'Old' }, date: now - 365 * day },
        { address: { email: 'me@x.com' }, date: now },
      ],
      new Set(['me@x.com']),
      now,
    );
    expect(ranked.map((c) => c.email)).toEqual(['Ann@x.com', 'old@x.com']);
    expect(ranked[0].name).toBe('Ann Lee');
  });
});

describe('matchContacts', () => {
  const contacts = [
    { email: 'zed@acme.com', name: 'Maria Zed', score: 3 },
    { email: 'mark@x.com', name: 'Mark', score: 2 },
    { email: 'team@mars.io', score: 1 },
  ];

  it('puts prefix matches on email or name words before substring matches', () => {
    expect(matchContacts(contacts, 'ma', new Set()).map((c) => c.email)).toEqual(['zed@acme.com', 'mark@x.com', 'team@mars.io']);
  });

  it('skips addresses already added and empty queries', () => {
    expect(matchContacts(contacts, 'ma', new Set(['mark@x.com'])).map((c) => c.email)).not.toContain('mark@x.com');
    expect(matchContacts(contacts, '  ', new Set())).toEqual([]);
  });
});
