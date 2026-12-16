import type { Lane } from '@/db';
import type { Thread } from '@/lib/types';

/** Mirrors TriageLabel in ai/anthropic.ts; kept here so this module stays dependency-free and testable. */
export type HeuristicLabel = 'reply' | 'waiting' | 'later' | 'keep';
export type BriefSection = 'reply' | 'waiting' | 'people' | 'updates' | 'newsletters';

export const AUTOMATED =
  /(no-?reply|notifications?|digest|newsletter|receipts?|billing|mcinfo|calendar-notification|events@|hello@|alerts?@|support@)/i;
const NEWSLETTER = /(newsletter|digest|substack|weekly|news@|events@|marketing)/i;

const lastSender = (t: Thread) => t.participants[t.participants.length - 1];

export function heuristicLabel(t: Thread, me: string): HeuristicLabel {
  const last = lastSender(t);
  if (last && last.email.toLowerCase() === me) return 'waiting';
  const text = `${t.subject} ${t.snippet}`;
  if (/requested your review|^invitation:|invited you|please (rsvp|sign|review|approve)/i.test(text)) return 'reply';
  if (t.participants.some((p) => AUTOMATED.test(p.email))) return 'later';
  if (/\?|can you|could you|let me know|by (mon|tue|wed|thu|fri)/i.test(text)) return 'reply';
  return 'keep';
}

export function briefSection(t: Thread, me: string, lane: Lane = 'inbox'): BriefSection {
  if (lane === 'reply') return 'reply';
  if (lane === 'waiting') return 'waiting';
  const sender = lastSender(t);
  const automated = t.participants.some((p) => AUTOMATED.test(p.email));
  const newsletter = !!sender && (NEWSLETTER.test(sender.email) || /newsletter|digest|#\d+/i.test(t.subject));
  if (lane === 'later') return automated ? (newsletter ? 'newsletters' : 'updates') : 'people';

  const label = heuristicLabel(t, me);
  if (label === 'waiting') return 'waiting';
  if (label === 'reply') return 'reply';
  if (automated) return newsletter ? 'newsletters' : 'updates';
  return 'people';
}
