import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { ChevronDown, Maximize2, Minus, Paperclip, Send, Trash2, WandSparkles, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { EASE, MOTION, shake } from '@/lib/motion';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { improveWriting } from '@/ai/anthropic';
import { Button, IconButton, Kbd, Spinner, modKey } from '@/components/ui';
import { useAccounts, useContacts } from '@/hooks/data';
import { bytesToB64 } from '@/lib/encoding';
import { matchContacts, type Contact } from '@/lib/contacts';
import type { Address, OutgoingAttachment } from '@/lib/types';
import {
  EMAIL_RE,
  cn,
  displayName,
  errorMessage,
  formatBytes,
  htmlToText,
  parseAddressList,
  textToHtml,
  uniqBy,
} from '@/lib/utils';
import { toast, useUI, type ComposerState } from '@/store/ui';
import { queueSend } from '@/sync/outbox';
import { SlashCommand } from './slash';

const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const GRAPH_ATTACHMENT_BYTES = 3 * 1024 * 1024;

// Paper plane: a small wind-up, then off to the top right.
const FLY_OFF = {
  opacity: [1, 1, 0],
  x: [0, -14, 520],
  y: [0, 10, -560],
  scale: [1, 0.96, 0.35],
  rotate: [0, -2, 10],
  transition: { duration: 0.7, ease: EASE, times: [0, 0.25, 1] },
};

function mergeAddresses(list: Address[], pending: string): Address[] {
  const parsed = parseAddressList(pending).filter((a) => EMAIL_RE.test(a.email));
  return uniqBy([...list, ...parsed], (a) => a.email.toLowerCase());
}

function AddressField({
  label,
  value,
  onChange,
  pending,
  setPending,
  autoFocus,
  trailing,
  contacts,
}: {
  label: string;
  value: Address[];
  onChange: (v: Address[]) => void;
  pending: string;
  setPending: (s: string) => void;
  autoFocus?: boolean;
  trailing?: ReactNode;
  contacts: Contact[];
}) {
  const row = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const suggestions = open ? matchContacts(contacts, pending, new Set(value.map((a) => a.email.toLowerCase()))) : [];
  const pick = (c: Contact) => {
    onChange(uniqBy([...value, { name: c.name, email: c.email }], (a) => a.email.toLowerCase()));
    setPending('');
    setActive(0);
  };
  const commit = () => {
    if (!pending.trim()) return;
    const parsed = parseAddressList(pending);
    const invalid = parsed.filter((a) => !EMAIL_RE.test(a.email));
    onChange(mergeAddresses(value, pending));
    setPending(invalid.map((a) => a.email).join(', '));
    if (invalid.length) shake(row.current);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (suggestions.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i + step + suggestions.length) % suggestions.length);
    } else if (suggestions.length && (e.key === 'Enter' || e.key === 'Tab')) {
      e.preventDefault();
      pick(suggestions[Math.min(active, suggestions.length - 1)]);
    } else if (suggestions.length && e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    } else if ((e.key === 'Enter' || e.key === ',' || e.key === ';' || e.key === 'Tab') && pending.trim()) {
      e.preventDefault();
      commit();
    } else if (e.key === 'Backspace' && !pending && value.length) {
      onChange(value.slice(0, -1));
    }
  };
  return (
    <div ref={row} className="relative flex min-h-10 flex-wrap items-center gap-1 border-b border-border px-4 py-1">
      <span className="w-10 shrink-0 text-[13px] text-subtle">{label}</span>
      {value.map((a) => (
        <span
          key={a.email}
          title={a.email}
          className="inline-flex items-center gap-1 rounded-md bg-accent/10 px-1.5 py-0.5 text-[12.5px] text-accent"
        >
          {displayName(a)}
          <button aria-label={`Remove ${a.email}`} onClick={() => onChange(value.filter((x) => x !== a))}>
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      <input
        value={pending}
        autoFocus={autoFocus}
        onChange={(e) => {
          setPending(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => {
          setOpen(false);
          commit();
        }}
        className="min-w-[140px] flex-1 bg-transparent py-1 text-[13px] outline-none"
      />
      {trailing}
      {suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute left-14 top-full z-10 mt-1 w-72 overflow-hidden rounded-xl border border-[var(--glass-border)] bg-elevated p-1 shadow-xl backdrop-blur-2xl"
        >
          {suggestions.map((c, i) => (
            <li
              key={c.email}
              role="option"
              aria-selected={i === active}
              // Keep focus in the input so blur doesn't commit the half-typed text first.
              onMouseDown={(e) => {
                e.preventDefault();
                pick(c);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn('flex cursor-pointer flex-col rounded-lg px-2.5 py-1.5 text-[13px]', i === active && 'bg-selected')}
            >
              <span className="truncate font-medium">{c.name || c.email}</span>
              {c.name && <span className="truncate text-[12px] text-subtle">{c.email}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ComposerWindow({ initial }: { initial: ComposerState }) {
  const accounts = useAccounts() ?? [];
  const contacts = useContacts() ?? [];
  const close = useUI((s) => s.closeComposer);
  const [accountId, setAccountId] = useState(initial.accountId);
  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];
  const [to, setTo] = useState(initial.to);
  const [cc, setCc] = useState(initial.cc);
  const [bcc, setBcc] = useState(initial.bcc);
  const [pending, setPending] = useState({ to: '', cc: '', bcc: '' });
  const [showCc, setShowCc] = useState(initial.cc.length > 0 || initial.bcc.length > 0);
  const [subject, setSubject] = useState(initial.subject);
  const [attachments, setAttachments] = useState<OutgoingAttachment[]>(initial.attachments);
  const [includeQuote, setIncludeQuote] = useState(true);
  const [minimized, setMinimized] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [improving, setImproving] = useState(false);
  const [sent, setSent] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const fail = (message: string) => {
    shake(windowRef.current);
    toast(message, { tone: 'error' });
  };

  const editor = useEditor({
    extensions: [
      StarterKit,
      Link.configure({ openOnClick: false, autolink: true }),
      Placeholder.configure({ placeholder: "Write something, or type '/' for blocks…" }),
      SlashCommand,
    ],
    content: initial.html,
    editorProps: { attributes: { class: 'prose-editor' } },
  });

  useEffect(() => {
    if (editor && initial.to.length) editor.commands.focus('start');
  }, [editor]);

  const isEmpty = () => !to.length && !subject && (editor?.isEmpty ?? true) && !attachments.length;

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const added = await Promise.all(
      [...files].map(async (f) => ({
        filename: f.name,
        mimeType: f.type || 'application/octet-stream',
        base64: bytesToB64(new Uint8Array(await f.arrayBuffer())),
      })),
    );
    const total = [...attachments, ...added].reduce((n, a) => n + a.base64.length * 0.75, 0);
    if (total > MAX_ATTACHMENT_BYTES) {
      fail(`Attachments are limited to ${formatBytes(MAX_ATTACHMENT_BYTES)}`);
      return;
    }
    setAttachments((a) => [...a, ...added]);
  };

  const send = async () => {
    if (!editor) return;
    if (!account) return fail('Add an account first');
    const finalTo = mergeAddresses(to, pending.to);
    const finalCc = mergeAddresses(cc, pending.cc);
    const finalBcc = mergeAddresses(bcc, pending.bcc);
    if (!finalTo.length && !finalCc.length && !finalBcc.length) {
      return fail('Add at least one recipient');
    }
    const size = attachments.reduce((n, a) => n + a.base64.length * 0.75, 0);
    if (account.provider === 'outlook' && size > GRAPH_ATTACHMENT_BYTES) {
      return fail('Outlook attachments are limited to 3 MB per message');
    }
    const quote = includeQuote ? (initial.quoteHtml ?? '') : '';
    const bodyText = editor.getText({ blockSeparator: '\n\n' });
    await queueSend({
      accountId: account.id,
      to: finalTo,
      cc: finalCc,
      bcc: finalBcc,
      subject,
      html: `<div>${editor.getHTML()}</div>${quote}`,
      text: [bodyText, quote && htmlToText(quote)].filter(Boolean).join('\n\n'),
      attachments,
      replyTo: account.id === initial.accountId ? initial.replyTo : undefined,
    });
    // The exit variant must be in place before AnimatePresence starts the exit.
    flushSync(() => setSent(true));
    close();
    toast(navigator.onLine ? 'Sending…' : 'Offline — your message will send when you reconnect');
  };

  const improve = async () => {
    if (!editor || editor.isEmpty) return;
    if (!useUI.getState().hasAiKey) return useUI.getState().openSettings('ai');
    setImproving(true);
    try {
      let out = '';
      for await (const chunk of improveWriting(editor.getText({ blockSeparator: '\n\n' }))) out += chunk;
      editor.commands.setContent(textToHtml(out));
    } catch (e) {
      toast(errorMessage(e), { tone: 'error' });
    } finally {
      setImproving(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      void send();
    } else if (e.key === 'Escape' && !e.defaultPrevented) {
      if (isEmpty()) close();
      else setMinimized(true);
    }
  };

  const title = subject || (initial.replyTo ? 'Reply' : 'New message');

  if (minimized) {
    return (
      <motion.button
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 20 }}
        onClick={() => setMinimized(false)}
        className="fixed bottom-0 right-6 z-40 flex w-72 items-center gap-2 rounded-t-xl border border-b-0 border-border bg-elevated px-4 py-2.5 text-left text-[13px] font-medium shadow-2xl"
      >
        <span className="truncate">{title}</span>
        <ChevronDown className="ml-auto h-4 w-4 rotate-180 text-subtle" />
      </motion.button>
    );
  }

  return (
    <motion.div
      ref={windowRef}
      initial={{ opacity: 0, y: 24, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={sent ? FLY_OFF : { opacity: 0, y: 24, scale: 0.98 }}
      transition={MOTION.sheet}
      onKeyDown={onKeyDown}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        void addFiles(e.dataTransfer.files);
      }}
      className={cn(
        'fixed z-40 flex flex-col overflow-hidden rounded-2xl border border-[var(--glass-border)] bg-elevated shadow-[0_30px_90px_-20px_rgba(30,10,80,0.5)] backdrop-blur-2xl',
        expanded ? 'inset-10' : 'bottom-6 right-6 h-[580px] w-[640px] max-w-[calc(100vw-3rem)]',
      )}
    >
      <div className="flex items-center gap-1 border-b border-border px-4 py-2">
        <span className="truncate text-[13px] font-semibold">{title}</span>
        <IconButton label="Minimize" className="ml-auto h-7 w-7" onClick={() => setMinimized(true)}>
          <Minus />
        </IconButton>
        <IconButton label={expanded ? 'Restore' : 'Expand'} className="h-7 w-7" onClick={() => setExpanded(!expanded)}>
          <Maximize2 />
        </IconButton>
        <IconButton label="Close" className="h-7 w-7" onClick={close}>
          <X />
        </IconButton>
      </div>

      {accounts.length > 1 && (
        <div className="flex items-center border-b border-border px-4 py-1.5">
          <span className="w-10 text-[13px] text-subtle">From</span>
          <select
            value={account?.id}
            onChange={(e) => setAccountId(e.target.value)}
            className="flex-1 bg-transparent text-[13px] outline-none"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} &lt;{a.email}&gt;
              </option>
            ))}
          </select>
        </div>
      )}

      <AddressField
        label="To"
        value={to}
        onChange={setTo}
        pending={pending.to}
        setPending={(s) => setPending((p) => ({ ...p, to: s }))}
        contacts={contacts}
        autoFocus={!initial.to.length}
        trailing={
          !showCc && (
            <button className="text-xs text-subtle hover:text-fg" onClick={() => setShowCc(true)}>
              Cc/Bcc
            </button>
          )
        }
      />
      {showCc && (
        <>
          <AddressField
            label="Cc"
            value={cc}
            onChange={setCc}
            pending={pending.cc}
            setPending={(s) => setPending((p) => ({ ...p, cc: s }))}
            contacts={contacts}
          />
          <AddressField
            label="Bcc"
            value={bcc}
            onChange={setBcc}
            pending={pending.bcc}
            setPending={(s) => setPending((p) => ({ ...p, bcc: s }))}
            contacts={contacts}
          />
        </>
      )}
      <input
        value={subject}
        onChange={(e) => setSubject(e.target.value)}
        placeholder="Subject"
        className="border-b border-border bg-transparent px-4 py-2.5 text-[15px] font-semibold outline-none placeholder:font-normal placeholder:text-subtle"
      />

      <div className="flex-1 cursor-text overflow-y-auto px-5 py-4" onClick={() => editor?.commands.focus()}>
        <EditorContent editor={editor} className="h-full" />
        {initial.quoteHtml && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIncludeQuote(!includeQuote);
            }}
            className={cn(
              'mt-3 rounded-md px-2 py-0.5 text-xs transition-colors',
              includeQuote ? 'bg-hover text-muted' : 'text-subtle line-through',
            )}
            title="Include the quoted conversation"
          >
            ••• quoted text
          </button>
        )}
      </div>

      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-4 pb-2">
          {attachments.map((a, i) => (
            <span
              key={i}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 text-xs"
            >
              <Paperclip className="h-3 w-3 text-subtle" />
              <span className="max-w-[180px] truncate">{a.filename}</span>
              <span className="text-subtle">{formatBytes(a.base64.length * 0.75)}</span>
              <button aria-label="Remove attachment" onClick={() => setAttachments((l) => l.filter((_, j) => j !== i))}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center gap-1 border-t border-border px-3 py-2">
        <Button variant="primary" onClick={() => void send()}>
          <Send /> Send
        </Button>
        <span className="ml-1 hidden text-[11px] text-subtle sm:inline">
          <Kbd>{modKey}Enter</Kbd>
        </span>
        <input ref={fileInput} type="file" multiple hidden onChange={(e) => void addFiles(e.target.files)} />
        <IconButton label="Attach files" className="ml-auto" onClick={() => fileInput.current?.click()}>
          <Paperclip />
        </IconButton>
        <IconButton label="Improve writing with AI" onClick={() => void improve()} disabled={improving}>
          {improving ? <Spinner /> : <WandSparkles className="text-violet-500" />}
        </IconButton>
        <IconButton label="Discard" onClick={close}>
          <Trash2 />
        </IconButton>
      </div>
    </motion.div>
  );
}

export function Composer() {
  const composer = useUI((s) => s.composer);
  return <AnimatePresence>{composer && <ComposerWindow key={composer.key} initial={composer} />}</AnimatePresence>;
}
