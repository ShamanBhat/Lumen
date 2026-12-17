export type QuickAction =
  | { kind: 'code'; value: string }
  | { kind: 'tracking'; value: string; carrier: string; url: string }
  | { kind: 'event'; title: string; start: Date; end: Date }
  | { kind: 'unsubscribe'; url: string }
  | { kind: 'phone'; value: string; tel: string };

export interface SmartInput {
  subject: string;
  /** Plain text of the message (HTML already flattened). */
  text: string;
  links?: { href: string; text: string }[];
  /** Message date; anchors dates that have no year. */
  date: number;
}

const CODE_RES = [
  /\b(?:code|passcode|password|otp|pin|verification|verify|security|sign[- ]?in|log[- ]?in)\b[^0-9\n]{0,40}?\b(\d{3}[ -]\d{3}|\d{4,8})\b/i,
  /\b(\d{4,8})\b[^\n0-9]{0,6}\bis your\b[^\n]{0,30}\bcode\b/i,
];

export function findCode(text: string): string | undefined {
  for (const re of CODE_RES) {
    const m = re.exec(text);
    if (m) return m[1].replace(/[ -]/g, '');
  }
}

const CARRIERS: { carrier: string; re: RegExp; url: (n: string) => string }[] = [
  { carrier: 'UPS', re: /\b(1Z(?:\s?[0-9A-Z]){16})\b/, url: (n) => `https://www.ups.com/track?tracknum=${n}` },
  {
    carrier: 'USPS',
    re: /\b(9[1-5]\d{2}(?:\s?\d{4}){4}\s?\d{2})\b/,
    url: (n) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}`,
  },
  {
    carrier: 'FedEx',
    re: /\bfedex\b[\s\S]{0,80}?\b(\d{12}|\d{15})\b/i,
    url: (n) => `https://www.fedex.com/fedextrack/?trknbr=${n}`,
  },
  {
    carrier: 'DHL',
    re: /\bdhl\b[\s\S]{0,80}?\b(\d{10})\b/i,
    url: (n) => `https://www.dhl.com/global-en/home/tracking/tracking-express.html?tracking-id=${n}`,
  },
];

export function findTracking(text: string) {
  for (const c of CARRIERS) {
    const m = c.re.exec(text);
    if (m) {
      const value = m[1].replace(/\s/g, '');
      return { carrier: c.carrier, value, url: c.url(encodeURIComponent(value)) };
    }
  }
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const EVENT_HINT =
  /\b(invit\w*|meeting|call|crit|review|sync|webinar|appointment|interview|dinner|lunch|event|flight|departure)\b/i;
const DATE_RE =
  /\b(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(\d{4}))?/i;
const TIME_RE = /^[\s,·@|at-]{0,8}(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?:\s*(?:[-–—]|to)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?)?/i;

function to24(hour: number, mer: string | undefined) {
  if (!mer) return hour;
  const pm = mer.toLowerCase() === 'pm';
  return (hour % 12) + (pm ? 12 : 0);
}

export function findEvent(input: SmartInput) {
  if (!EVENT_HINT.test(input.subject) && !EVENT_HINT.test(input.text)) return;
  for (const source of [input.text, input.subject]) {
    const d = DATE_RE.exec(source);
    if (!d) continue;
    const t = TIME_RE.exec(source.slice(d.index + d[0].length));
    if (!t || (!t[2] && !t[3] && !t[6])) continue;
    const sent = new Date(input.date);
    const month = MONTHS.indexOf(d[1].toLowerCase());
    const day = Number(d[2]);
    let year = d[3] ? Number(d[3]) : sent.getFullYear();
    const sm = Number(t[2] ?? 0);
    const em = Number(t[5] ?? 0);
    const smer: string | undefined = t[3];
    const emer: string | undefined = t[6];
    let startHour = to24(Number(t[1]), smer ?? emer);
    const endHour = t[4] ? to24(Number(t[4]), emer ?? smer) : undefined;
    // "11 – 1pm": the shared meridiem belongs to the end only.
    if (!smer && endHour !== undefined && startHour > endHour) startHour -= 12;
    if (startHour > 23 || sm > 59) continue;
    let start = new Date(year, month, day, startHour, sm);
    if (!d[3] && start.getTime() < input.date - 30 * 86_400_000) start = new Date(++year, month, day, startHour, sm);
    const end =
      endHour !== undefined && endHour <= 23 ? new Date(year, month, day, endHour, em) : new Date(start.getTime() + 60 * 60_000);
    if (end <= start) end.setTime(start.getTime() + 60 * 60_000);
    const title = input.subject
      .replace(/^(?:updated\s+)?invitation:\s*/i, '')
      .replace(/\s+@\s+.*$/, '')
      .trim();
    return { title: title || 'Event', start, end };
  }
}

const UNSUB_RE = /unsubscribe|opt[- ]?out|email preferences/i;
const SAFE_LINK = /^(https?:|mailto:)/i;

export function findUnsubscribe(text: string, links: SmartInput['links'] = []) {
  const link = links.find((l) => SAFE_LINK.test(l.href) && (UNSUB_RE.test(l.text) || UNSUB_RE.test(l.href)));
  if (link) return link.href;
  return /https?:\/\/[^\s<>"]*unsubscribe[^\s<>"]*/i.exec(text)?.[0];
}

const PHONE_HINT = /\b(phone|call|tel|mobile|cell|text|reach|contact|dial)\b[^\n]{0,25}$/i;

export function findPhone(text: string) {
  for (const m of text.matchAll(/\+?\(?\d[\d\s().-]{6,}\d/g)) {
    const raw = m[0].trim();
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) continue;
    const hinted = PHONE_HINT.test(text.slice(Math.max(0, m.index - 30), m.index));
    if (!raw.startsWith('+') && !raw.startsWith('(') && !hinted) continue;
    return { value: raw, tel: `tel:${raw.startsWith('+') ? '+' : ''}${digits}` };
  }
}

export function quickActions(input: SmartInput): QuickAction[] {
  const actions: QuickAction[] = [];
  const code = findCode(input.text);
  if (code) actions.push({ kind: 'code', value: code });
  const tracking = findTracking(input.text);
  if (tracking) actions.push({ kind: 'tracking', ...tracking });
  const event = findEvent(input);
  if (event) actions.push({ kind: 'event', ...event });
  const phone = findPhone(input.text);
  if (phone) actions.push({ kind: 'phone', ...phone });
  const unsub = findUnsubscribe(input.text, input.links);
  if (unsub) actions.push({ kind: 'unsubscribe', url: unsub });
  return actions;
}

const icsDate = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
const icsText = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');

export function buildIcs(event: { title: string; start: Date; end: Date }, uid: string, now = new Date()): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Lumen//Mail//EN',
    'BEGIN:VEVENT',
    `UID:${icsText(uid)}@lumen`,
    `DTSTAMP:${icsDate(now)}`,
    `DTSTART:${icsDate(event.start)}`,
    `DTEND:${icsDate(event.end)}`,
    `SUMMARY:${icsText(event.title)}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
