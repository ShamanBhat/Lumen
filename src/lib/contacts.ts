import type { Address } from './types';

export type Contact = Address & { score: number };

const DAY = 86_400_000;

/** Merges sightings by email; frequent and recent addresses score higher. */
export function rankContacts(sightings: { address: Address; date: number }[], exclude: Set<string>, now = Date.now()): Contact[] {
  const byEmail = new Map<string, Contact & { latest: number }>();
  for (const { address, date } of sightings) {
    const key = address.email.toLowerCase();
    if (!key || exclude.has(key)) continue;
    const weight = 1 / (1 + Math.max(0, now - date) / (30 * DAY));
    const c = byEmail.get(key);
    if (!c) {
      byEmail.set(key, { email: address.email, name: address.name, score: weight, latest: date });
      continue;
    }
    c.score += weight;
    if (address.name && (date >= c.latest || !c.name)) c.name = address.name;
    c.latest = Math.max(c.latest, date);
  }
  return [...byEmail.values()].map(({ latest: _latest, ...c }) => c).sort((a, b) => b.score - a.score);
}

/** Prefix matches on the email or any name word come first, then substring matches. */
export function matchContacts(contacts: Contact[], query: string, taken: Set<string>, limit = 6): Contact[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const prefix: Contact[] = [];
  const partial: Contact[] = [];
  for (const c of contacts) {
    if (taken.has(c.email.toLowerCase())) continue;
    const email = c.email.toLowerCase();
    const words = (c.name ?? '').toLowerCase().split(/\s+/);
    if (email.startsWith(q) || words.some((w) => w.startsWith(q))) prefix.push(c);
    else if (email.includes(q) || (c.name ?? '').toLowerCase().includes(q)) partial.push(c);
  }
  return [...prefix, ...partial].slice(0, limit);
}
