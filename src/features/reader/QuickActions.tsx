import { CalendarPlus, Check, Copy, MailX, Package, Phone } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState, type ReactNode } from 'react';
import { MOTION } from '@/lib/motion';
import { buildIcs, quickActions, type QuickAction, type SmartInput } from '@/lib/smart';
import type { Message } from '@/lib/types';
import { platform } from '@/platform';
import { toast } from '@/store/ui';

const BLOCKS = 'br,p,div,li,tr,td,th,h1,h2,h3,h4,h5,h6,table,section';

// DOMParser documents are inert: no scripts run and nothing is fetched.
function toSmartInput(message: Message): SmartInput {
  if (!message.html) return { subject: message.subject, text: message.text ?? message.snippet, date: message.date };
  const doc = new DOMParser().parseFromString(message.html, 'text/html');
  doc.querySelectorAll('style,script,head').forEach((el) => el.remove());
  doc.querySelectorAll(BLOCKS).forEach((el) => el.append('\n'));
  const links = [...doc.querySelectorAll('a[href]')].map((a) => ({
    href: a.getAttribute('href') ?? '',
    text: a.textContent ?? '',
  }));
  return { subject: message.subject, text: doc.body.textContent ?? '', links, date: message.date };
}

const eventDate = (d: Date) =>
  d.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function downloadIcs(a: Extract<QuickAction, { kind: 'event' }>, uid: string) {
  const url = URL.createObjectURL(new Blob([buildIcs(a, uid)], { type: 'text/calendar' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${a.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'event'}.ics`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function Chip({ icon, children, onClick, title }: { icon: ReactNode; children: ReactNode; onClick: () => void; title?: string }) {
  return (
    <motion.button
      type="button"
      title={title}
      variants={{ hidden: { opacity: 0, y: 4 }, shown: { opacity: 1, y: 0 } }}
      transition={MOTION.snappy}
      onClick={onClick}
      className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 text-[12.5px] font-medium text-accent transition-colors hover:bg-accent/15 active:scale-[0.98] [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0"
    >
      {icon}
      <span className="truncate">{children}</span>
    </motion.button>
  );
}

export function QuickActions({ message }: { message: Message }) {
  const actions = useMemo(() => quickActions(toSmartInput(message)), [message.id, message.html, message.text]);
  const [copied, setCopied] = useState(false);
  if (!actions.length) return null;

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
      toast('Code copied');
    } catch {
      toast('Couldn’t copy to the clipboard', { tone: 'error' });
    }
  };

  return (
    <motion.div
      initial="hidden"
      animate="shown"
      variants={{ hidden: {}, shown: { transition: { staggerChildren: 0.05, delayChildren: 0.1 } } }}
      className="mb-3 flex flex-wrap gap-1.5"
    >
      {actions.map((a) => {
        switch (a.kind) {
          case 'code':
            return (
              <Chip key="code" icon={copied ? <Check /> : <Copy />} onClick={() => void copy(a.value)}>
                Copy code <span className="font-mono tracking-wider">{a.value}</span>
              </Chip>
            );
          case 'tracking':
            return (
              <Chip key="tracking" icon={<Package />} title={a.value} onClick={() => void platform.openExternal(a.url)}>
                Track {a.carrier} package
              </Chip>
            );
          case 'event':
            return (
              <Chip key="event" icon={<CalendarPlus />} onClick={() => downloadIcs(a, message.id)}>
                Add to calendar · {eventDate(a.start)}
              </Chip>
            );
          case 'phone':
            return (
              <Chip key="phone" icon={<Phone />} onClick={() => void platform.openExternal(a.tel)}>
                Call {a.value}
              </Chip>
            );
          case 'unsubscribe':
            return (
              <Chip key="unsub" icon={<MailX />} title={a.url} onClick={() => void platform.openExternal(a.url)}>
                Unsubscribe
              </Chip>
            );
        }
      })}
    </motion.div>
  );
}
