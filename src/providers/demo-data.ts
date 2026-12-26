import type { Address, AttachmentMeta } from '@/lib/types';

export const DEMO_ACCOUNT_ID = 'demo';
export const DEMO_ME: Address = { name: 'Alex Rivera', email: 'alex@lumen.demo' };

export interface DemoMessage {
  id: string;
  from: Address;
  to: Address[];
  cc?: Address[];
  date: number;
  html?: string;
  text?: string;
  attachments?: AttachmentMeta[];
}

export interface DemoThread {
  id: string;
  subject: string;
  labels: Set<string>;
  messages: DemoMessage[];
}

export type DemoLane = 'reply' | 'waiting' | 'later' | 'done';

const p = (name: string, email: string): Address => ({ name, email });
const people = {
  maya: p('Maya Chen', 'maya@northwind.io'),
  daniel: p('Daniel Okafor', 'daniel.okafor@gmail.com'),
  priya: p('Priya Natarajan', 'priya@hollis-legal.com'),
  sam: p('Sam Patel', 'sam@foundry.vc'),
  jordan: p('Jordan Lee', 'jordan@lattice.dev'),
  elena: p('Elena Rossi', 'elena.rossi@northwind.io'),
  github: p('GitHub', 'notifications@github.com'),
  linear: p('Linear', 'digest@linear.app'),
  stripe: p('Figma via Stripe', 'receipts@stripe.com'),
  lufthansa: p('Lufthansa', 'no-reply@lufthansa.com'),
  calendar: p('Google Calendar', 'calendar-notification@google.com'),
  aws: p('Amazon Web Services', 'aws-billing@amazon.com'),
  building: p('Harbor View Residences', 'office@harborview.homes'),
  hn: p('Hacker Newsletter', 'kale@hackernewsletter.com'),
  legal: p('Acme Legal', 'contracts@acme-legal.com'),
  lumen: p('Lumen', 'hello@lumen.demo'),
  ups: p('UPS', 'mcinfo@ups.com'),
  config: p('Figma Config', 'events@figma.com'),
};

const newsletter = (title: string, accent: string, body: string) => `
<div style="max-width:560px;margin:0 auto;font-family:-apple-system,Segoe UI,sans-serif;color:#1f1f1f">
  <div style="background:${accent};color:#fff;border-radius:12px;padding:28px 24px">
    <div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;opacity:.8">Newsletter</div>
    <div style="font-size:24px;font-weight:700;margin-top:6px">${title}</div>
  </div>
  <div style="padding:20px 4px;font-size:14px;line-height:1.6">${body}</div>
  <div style="padding:0 4px;font-size:12px;color:#888">You're receiving this because you subscribed. <a href="https://example.com/unsubscribe" style="color:#888">Unsubscribe</a></div>
</div>`;

const att = (id: string, filename: string, mimeType: string, size: number): AttachmentMeta => ({ id, filename, mimeType, size });

export function createDemoThreads(now = Date.now()): DemoThread[] {
  const ago = (minutes: number) => now - minutes * 60_000;
  const me = DEMO_ME;
  const t = (id: string, subject: string, labels: string[], messages: Omit<DemoMessage, 'id'>[]): DemoThread => ({
    id,
    subject,
    labels: new Set(labels),
    messages: messages.map((m, i) => ({ ...m, id: `${id}-m${i}` })),
  });

  return [
    t(
      'welcome',
      'Welcome to your Board 👋',
      ['INBOX', 'UNREAD'],
      [
        {
          from: people.lumen,
          to: [me],
          date: ago(2),
          html: `<h2 style="margin:0 0 8px">Email as a board, not a list.</h2>
<p>Every conversation is a card. Move it to the column that says what <b>you</b> need to do next:</p>
<ul>
<li><b>To reply</b>: needs your response</li>
<li><b>Waiting on</b>: you're waiting on someone. It comes back to Inbox automatically when they reply.</li>
<li><b>Read later</b>: newsletters, docs, receipts</li>
<li><b>Done</b>: archived in Gmail</li>
</ul>
<p>Drag cards between columns, or open one and press <b>1–5</b>. Press <b>V</b> to switch back to the classic layout, and try <b>Auto-sort</b> in the top bar.</p>`,
        },
      ],
    ),
    t(
      'roadmap',
      'Q1 roadmap review: can you take the onboarding section?',
      ['INBOX', 'UNREAD', 'IMPORTANT', 'Label_work'],
      [
        {
          from: people.maya,
          to: [me, people.elena],
          date: ago(190),
          text: `Hi both,\n\nI'm pulling together the Q1 roadmap review for Thursday. I've drafted growth and platform, but I'd love for one of you to own the onboarding section.\n\nMaya`,
        },
        {
          from: people.elena,
          to: [people.maya, me],
          date: ago(120),
          text: `I'm out Wed–Thu for the offsite prep, so probably Alex is better placed?`,
        },
        {
          from: people.maya,
          to: [me],
          cc: [people.elena],
          date: ago(24),
          text: `Alex, does that work for you? Ideally a one-pager with:\n\n1. Activation funnel (last 90 days)\n2. Top 3 drop-off points\n3. What we'd ship in Q1 to fix them\n\nCould you have a draft by Wednesday EOD? Happy to pair on it tomorrow.\n\nThanks!\nMaya`,
        },
      ],
    ),
    t(
      'github',
      '[lumen/app] Fix composer focus on reply (#482)',
      ['INBOX', 'UNREAD', 'Label_work'],
      [
        {
          from: people.github,
          to: [me],
          date: ago(55),
          text: `@jordanlee requested your review on: lumen/app#482 Fix composer focus on reply.\n\nThe editor lost focus when opening a reply from the keyboard. This moves focus into TipTap after mount and adds a regression test.\n\n+42 −7 · 3 files changed\n\nView it on GitHub: https://github.com/lumen/app/pull/482`,
        },
      ],
    ),
    t(
      'dinner',
      'Dinner Saturday? 🍝',
      ['INBOX', 'UNREAD'],
      [
        {
          from: people.daniel,
          to: [me],
          date: ago(170),
          text: `Hey! Lena and I are finally doing that pasta night on Saturday. 7pm at ours. You in? Bring nothing but yourself (ok maybe wine 🍷)`,
        },
      ],
    ),
    t(
      'crit',
      'Invitation: Design crit @ Thu Dec 17, 2pm – 3pm',
      ['INBOX', 'Label_work'],
      [
        {
          from: people.calendar,
          to: [me],
          date: ago(200),
          html: `<div style="border:1px solid #e5e5e5;border-radius:10px;padding:16px">
<div style="font-size:18px;font-weight:600">Design crit</div>
<div style="color:#666;margin-top:4px">Thursday Dec 17 · 2:00 – 3:00pm · Room Atlas / Google Meet</div>
<div style="margin-top:12px">Organizer: Maya Chen · 6 guests</div>
<div style="margin-top:14px"><b>Going?</b> &nbsp; Yes · Maybe · No</div></div>`,
        },
      ],
    ),
    t(
      'linear',
      'Weekly digest: 14 issues closed, 3 projects on track',
      ['INBOX'],
      [
        {
          from: people.linear,
          to: [me],
          date: ago(300),
          html: newsletter(
            'Your week in Linear',
            '#5e6ad2',
            `<p><b>14 issues closed</b> · 9 created · 3 projects on track</p>
<p><b>Onboarding v2</b>: 78% complete, target Jan 12<br><b>Search revamp</b>: 41% complete, at risk<br><b>Billing migration</b>: shipped 🎉</p>`,
          ),
        },
      ],
    ),
    t(
      'receipt',
      'Your receipt from Figma #2231-4410',
      ['INBOX'],
      [
        {
          from: people.stripe,
          to: [me],
          date: ago(480),
          html: `<p>Receipt #2231-4410</p><table style="width:100%;border-collapse:collapse"><tr><td>Figma Professional (annual)</td><td style="text-align:right">$144.00</td></tr><tr><td><b>Total</b></td><td style="text-align:right"><b>$144.00</b></td></tr></table>`,
          attachments: [att('receipt-pdf', 'Receipt-2231-4410.pdf', 'application/pdf', 48_211)],
        },
      ],
    ),
    t(
      'contract',
      'Contract draft v3: comments by Friday',
      ['INBOX', 'STARRED', 'IMPORTANT'],
      [
        {
          from: people.priya,
          to: [me],
          date: ago(60 * 26),
          text: `Hi Alex,\n\nAttached is v3 of the services agreement with the changes we discussed (liability cap, payment terms net-30).\n\nCould you send any comments by Friday so we can get it signed before the holidays?\n\nBest,\nPriya`,
          attachments: [att('contract-pdf', 'Services_Agreement_v3.pdf', 'application/pdf', 312_004)],
        },
      ],
    ),
    t(
      'lisbon',
      'Your trip to Lisbon: check-in opens tomorrow',
      ['INBOX', 'Label_travel'],
      [
        {
          from: people.lufthansa,
          to: [me],
          date: ago(60 * 22),
          html: newsletter(
            'Lisbon, here you come ✈️',
            '#05164d',
            `<p><b>LH 1166</b> · Frankfurt → Lisbon<br>Fri, Dec 18 · 09:40 – 11:55</p><p>Online check-in opens 23 hours before departure.</p>`,
          ),
        },
      ],
    ),
    t(
      'intro',
      'Intro: Alex ⟷ Jordan',
      ['INBOX', 'SENT'],
      [
        {
          from: people.sam,
          to: [me, people.jordan],
          date: ago(60 * 50),
          text: `Alex, meet Jordan, who's building the API platform at Lattice and thinking hard about rate limiting for developer tools. Jordan, meet Alex, who's leading product at Lumen.\n\nI'll let you two take it from here!\nSam`,
        },
        {
          from: me,
          to: [people.jordan],
          cc: [people.sam],
          date: ago(60 * 47),
          text: `Thanks Sam (moving you to bcc)!\n\nJordan, great to meet you. Would you be up for a 30 min call next week? Tue or Wed afternoon works on my side.\n\nAlex`,
        },
      ],
    ),
    t(
      'offsite',
      'Photos from the offsite 📸',
      ['INBOX', 'Label_work'],
      [
        {
          from: people.elena,
          to: [me, people.maya],
          date: ago(60 * 52),
          text: `Finally got through them. Some real gems in there (the kayak one!!). Uploaded the best 40, two attached here.`,
          attachments: [
            att('photo-1', 'offsite-kayaks.jpg', 'image/jpeg', 2_400_000),
            att('photo-2', 'offsite-dinner.jpg', 'image/jpeg', 1_900_000),
          ],
        },
      ],
    ),
    t(
      'aws',
      'Your AWS bill for November is available',
      ['INBOX'],
      [
        {
          from: people.aws,
          to: [me],
          date: ago(60 * 70),
          text: `Your AWS bill for the billing period November 1 – November 30 is available.\n\nTotal: $1,284.17 (up 12% from October)\n\nTop services: EC2 ($612.40), RDS ($301.88), CloudFront ($142.10)`,
        },
      ],
    ),
    t(
      'ratelimits',
      'Quick question about the API rate limits',
      ['INBOX', 'Label_work'],
      [
        {
          from: people.jordan,
          to: [me],
          date: ago(60 * 96),
          text: `Hey Alex,\n\nQuick one: are the 600 req/min limits per API key or per workspace? We're seeing 429s on a workspace with several keys and want to understand before we redesign our batching.\n\nCheers,\nJordan`,
        },
      ],
    ),
    t(
      'building',
      'Building maintenance on Dec 18',
      ['INBOX'],
      [
        {
          from: people.building,
          to: [me],
          date: ago(60 * 120),
          text: `Dear residents,\n\nWater will be shut off on Friday, Dec 18 between 9:00 and 13:00 for scheduled maintenance of the main riser. We apologize for the inconvenience. Questions? Call the front desk at +1 (415) 555-0142.\n\nBuilding Management`,
        },
      ],
    ),
    t(
      'hn',
      'Hacker Newsletter #712',
      ['INBOX'],
      [
        {
          from: people.hn,
          to: [me],
          date: ago(60 * 140),
          html: newsletter(
            'Hacker Newsletter #712',
            '#ff6600',
            `<p><b>#Favorites</b></p><ul><li>Local-first software, five years later</li><li>The unreasonable effectiveness of SQLite</li><li>Designing keyboard-first interfaces</li></ul><p><b>#Code</b></p><ul><li>Writing a CRDT from scratch</li><li>Rust in production at scale: lessons learned</li></ul>`,
          ),
        },
      ],
    ),
    t(
      'config',
      'Config 2027: early-bird tickets are live',
      ['INBOX'],
      [
        {
          from: people.config,
          to: [me],
          date: ago(60 * 160),
          html: newsletter(
            'Config 2027',
            '#0d0d0d',
            `<p>Join us in San Francisco, June 23–25. Early-bird pricing ends January 31.</p>`,
          ),
        },
      ],
    ),
    t(
      'nda',
      'NDA signature',
      ['INBOX', 'SENT'],
      [
        {
          from: people.legal,
          to: [me],
          date: ago(60 * 150),
          text: `Hi Alex, please find the mutual NDA attached for signature.`,
          attachments: [att('nda-pdf', 'Mutual_NDA.pdf', 'application/pdf', 98_112)],
        },
        {
          from: me,
          to: [people.legal],
          date: ago(60 * 146),
          text: `Signed copy attached. Could you countersign and send back the executed version?\n\nThanks,\nAlex`,
          attachments: [att('nda-signed', 'Mutual_NDA_signed.pdf', 'application/pdf', 101_440)],
        },
      ],
    ),
    t(
      'otp',
      'Your Lumen sign-in code',
      ['INBOX'],
      [
        {
          from: people.lumen,
          to: [me],
          date: ago(9),
          text: `Your sign-in code is 482 913.\n\nIt expires in 10 minutes. If you didn't try to sign in, you can ignore this email.`,
        },
      ],
    ),
    t(
      'ups',
      'Your package has been delivered',
      [],
      [
        {
          from: people.ups,
          to: [me],
          date: ago(60 * 30),
          text: `Your package 1Z 999 AA1 01 2345 6784 was delivered at 11:42 AM. Left at: Front door.`,
        },
      ],
    ),
    t(
      'spam-prize',
      'Congratulations!!! You have been selected',
      ['SPAM', 'UNREAD'],
      [
        {
          from: { name: 'Prize Department', email: 'winner@lucky-draw.example' },
          to: [me],
          date: ago(45),
          text: `Dear valued customer,\n\nYou have been selected to receive a $1,000 gift card. Reply with your bank details within 24 hours to claim it.`,
        },
      ],
    ),
    t(
      'spam-crypto',
      'Double your crypto in 7 days',
      ['SPAM', 'UNREAD'],
      [
        {
          from: { name: 'Crypto Wealth', email: 'invest@moonshot.example' },
          to: [me],
          date: ago(60 * 5),
          text: `Guaranteed returns. No risk. Limited spots left, act now!`,
        },
      ],
    ),
    t(
      'spam-pharmacy',
      'Cheap meds, no prescription',
      ['SPAM'],
      [
        {
          from: { name: 'Online Pharmacy', email: 'sales@pills.example' },
          to: [me],
          date: ago(60 * 26),
          text: `Best prices online. Discreet shipping worldwide.`,
        },
      ],
    ),
  ];
}

/** Initial board placement so the demo opens with a lived-in board. */
export const DEMO_LANES: [string, DemoLane][] = [
  ['contract', 'reply'],
  ['ratelimits', 'reply'],
  ['intro', 'waiting'],
  ['nda', 'waiting'],
  ['hn', 'later'],
  ['offsite', 'later'],
  ['lisbon', 'later'],
  ['ups', 'done'],
];
