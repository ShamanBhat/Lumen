import Color from '@tiptap/extension-color';
import FontFamily from '@tiptap/extension-font-family';
import Highlight from '@tiptap/extension-highlight';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import TextAlign from '@tiptap/extension-text-align';
import TextStyle from '@tiptap/extension-text-style';
import Underline from '@tiptap/extension-underline';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  ChevronDown,
  CornerUpLeft,
  Maximize2,
  Minimize2,
  Minus,
  Paperclip,
  PenLine,
  Send,
  SquareArrowOutUpRight,
  Trash2,
  Type,
  WandSparkles,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useDragControls, useMotionValue } from 'motion/react';
import { EASE, MOTION, shake } from '@/lib/motion';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from 'react';
import { flushSync } from 'react-dom';
import { ensureAi, improveWriting } from '@/ai';
import { Button, IconButton, Kbd, Spinner, modKey } from '@/components/ui';
import { useAccounts, useContacts } from '@/hooks/data';
import { bytesToB64 } from '@/lib/encoding';
import { matchContacts, type Contact } from '@/lib/contacts';
import type { Address, Draft, OutgoingAttachment } from '@/lib/types';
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
import { discardDraft, saveDraft, settleDraft } from '@/sync/drafts';
import { queueSend } from '@/sync/outbox';
import { FontSize } from './fontSize';
import { FormatToolbar } from './FormatToolbar';
import { SlashCommand } from './slash';

const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const GRAPH_ATTACHMENT_BYTES = 3 * 1024 * 1024;
const AUTOSAVE_MS = 1500;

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

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';
type Variant = 'window' | 'inline';

/** Composer state and actions shared by the floating window and the inline reply. */
function useComposerSession(initial: ComposerState, variant: Variant) {
  const accounts = useAccounts() ?? [];
  const contacts = useContacts() ?? [];
  const key = initial.key;
  const [accountId, setAccountId] = useState(initial.accountId);
  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];
  const [to, setTo] = useState(initial.to);
  const [cc, setCc] = useState(initial.cc);
  const [bcc, setBcc] = useState(initial.bcc);
  const [pending, setPending] = useState({ to: '', cc: '', bcc: '' });
  const [showCc, setShowCc] = useState(initial.cc.length > 0 || initial.bcc.length > 0);
  const [subject, setSubject] = useState(initial.subject);
  const [attachments, setAttachments] = useState<OutgoingAttachment[]>(initial.attachments);
  const [includeQuote, setIncludeQuote] = useState(initial.includeQuote ?? true);
  const [showFormat, setShowFormat] = useState(variant === 'window');
  const [improving, setImproving] = useState(false);
  const [sent, setSent] = useState(false);
  const [status, setStatus] = useState<SaveStatus>(initial.draftId ? 'saved' : 'idle');
  const [rev, setRev] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const html = useRef(initial.html);
  const draftId = useRef(initial.draftId);
  const owner = useRef(initial.accountId);
  const unsaved = useRef(false);
  const handled = useRef(false);
  const bump = () => {
    unsaved.current = true;
    setRev((r) => r + 1);
  };
  const edits =
    <T,>(set: Dispatch<SetStateAction<T>>) =>
    (v: SetStateAction<T>) => {
      set(v);
      bump();
    };
  const fail = (message: string) => {
    shake(rootRef.current);
    toast(message, { tone: 'error' });
  };

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      TextStyle,
      Color,
      FontFamily,
      FontSize,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Link.configure({ openOnClick: false, autolink: true }),
      Placeholder.configure({
        placeholder: variant === 'inline' ? 'Write your reply…' : "Write something, or type '/' for blocks…",
      }),
      SlashCommand,
    ],
    content: initial.html,
    editorProps: { attributes: { class: 'prose-editor' } },
    onUpdate: ({ editor }) => {
      html.current = editor.getHTML();
      bump();
    },
  });

  useEffect(() => {
    if (editor && (initial.to.length || variant === 'inline')) editor.commands.focus('start');
  }, [editor]);

  const fields = () => ({
    accountId: account?.id,
    to,
    cc,
    bcc,
    subject,
    html: html.current,
    attachments,
    includeQuote,
  });
  const quote = () => (includeQuote ? (initial.quoteHtml ?? '') : '');
  const build = (text?: string): Draft | null =>
    account
      ? {
          accountId: account.id,
          to: mergeAddresses(to, pending.to),
          cc: mergeAddresses(cc, pending.cc),
          bcc: mergeAddresses(bcc, pending.bcc),
          subject,
          html: `<div>${html.current}</div>${quote()}`,
          text: [text ?? htmlToText(html.current), quote() && htmlToText(quote())].filter(Boolean).join('\n\n'),
          attachments,
          replyTo: account.id === initial.accountId ? initial.replyTo : undefined,
        }
      : null;
  const isReply = !!(initial.replyTo || initial.quoteHtml);
  const blank = () =>
    !htmlToText(html.current).trim() &&
    !attachments.length &&
    (isReply || (!to.length && !cc.length && !bcc.length && !subject.trim()));
  const { key: _key, ...base } = initial;
  const reopen = (id?: string) => useUI.getState().openComposer({ ...base, ...fields(), draftId: id, mode: 'window' });
  // Cleanup and timers run with stale closures, so they read the latest render through this ref.
  const latest = useRef({ fields, build, blank, reopen });
  latest.current = { fields, build, blank, reopen };

  const persist = async () => {
    const { fields, build, blank } = latest.current;
    useUI.getState().patchComposer(key, fields());
    const d = build();
    if (!d || blank()) return;
    unsaved.current = false;
    owner.current ??= d.accountId;
    setStatus('saving');
    try {
      const id = await saveDraft(key, d, draftId.current);
      if (d.accountId !== owner.current) return;
      draftId.current = id;
      useUI.getState().patchComposer(key, { draftId: id });
      setStatus('saved');
    } catch {
      setStatus('error');
    }
  };

  useEffect(() => {
    if (!rev) return;
    const t = setTimeout(() => void persist(), AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [rev]);

  useEffect(
    () => () => {
      if (handled.current) return;
      const { fields, build, blank } = latest.current;
      const ui = useUI.getState();
      if (ui.composer?.key === key) {
        // Moving between inline and window: hand the content over through the store.
        ui.patchComposer(key, fields());
        if (unsaved.current) void persist();
        return;
      }
      // Replaced by another composer: keep what was written as a draft.
      const d = build();
      if (!d || blank()) return void discardDraft(key, owner.current, draftId.current);
      if (!unsaved.current) return void settleDraft(key);
      void saveDraft(key, d, draftId.current)
        .then(() => settleDraft(key))
        .then(
          () => toast('Draft saved'),
          () => toast("Couldn't save the draft", { tone: 'error' }),
        );
    },
    [],
  );

  const changeAccount = (id: string) => {
    // A draft can't move between accounts, so drop the old one and start fresh.
    if (draftId.current && owner.current) void discardDraft(key, owner.current, draftId.current);
    draftId.current = undefined;
    owner.current = id;
    useUI.getState().patchComposer(key, { draftId: undefined });
    setAccountId(id);
    bump();
  };

  const close = async () => {
    handled.current = true;
    const d = build();
    const wasEdited = rev > 0;
    useUI.getState().closeComposer();
    if (!d || blank()) return void discardDraft(key, owner.current ?? d?.accountId, draftId.current);
    if (!wasEdited && !unsaved.current) return void settleDraft(key);
    try {
      const id = unsaved.current ? await saveDraft(key, d, draftId.current) : draftId.current;
      const final = await settleDraft(key, id);
      toast('Draft saved', { action: { label: 'Open', run: () => latest.current.reopen(final) } });
    } catch {
      toast("Couldn't save the draft", {
        tone: 'error',
        action: { label: 'Reopen', run: () => latest.current.reopen(draftId.current) },
      });
    }
  };

  const discard = async () => {
    handled.current = true;
    const snapshot = { ...base, ...fields(), draftId: undefined };
    const wasBlank = blank();
    useUI.getState().closeComposer();
    await discardDraft(key, owner.current ?? account?.id, draftId.current);
    if (!wasBlank) {
      toast('Draft discarded', { action: { label: 'Undo', run: () => useUI.getState().openComposer(snapshot) } });
    }
  };

  const isEmpty = blank;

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
    bump();
  };

  const send = async () => {
    if (!editor) return;
    if (!account) return fail('Add an account first');
    const draft = build(editor.getText({ blockSeparator: '\n\n' }));
    if (!draft) return;
    if (!draft.to.length && !draft.cc.length && !draft.bcc.length) {
      return fail('Add at least one recipient');
    }
    const size = attachments.reduce((n, a) => n + a.base64.length * 0.75, 0);
    if (account.provider === 'outlook' && size > GRAPH_ATTACHMENT_BYTES) {
      return fail('Outlook attachments are limited to 3 MB per message');
    }
    handled.current = true;
    // The exit variant must be in place before AnimatePresence starts the exit.
    flushSync(() => setSent(true));
    useUI.getState().closeComposer();
    toast(navigator.onLine ? 'Sending…' : 'Offline — your message will send when you reconnect');
    // Wait for in-flight autosaves so the send reuses (and removes) the saved draft.
    const id = await settleDraft(key, draftId.current);
    await queueSend(draft, draft.accountId === owner.current ? id : undefined);
  };

  const improve = async () => {
    if (!editor || editor.isEmpty) return;
    if (!ensureAi()) return;
    setImproving(true);
    try {
      let out = '';
      for await (const chunk of improveWriting(editor.getText({ blockSeparator: '\n\n' }))) out += chunk;
      editor.commands.setContent(textToHtml(out), true);
    } catch (e) {
      toast(errorMessage(e), { tone: 'error' });
    } finally {
      setImproving(false);
    }
  };

  return {
    variant,
    initial,
    accounts,
    contacts,
    account,
    editor,
    rootRef,
    to,
    setTo: edits(setTo),
    cc,
    setCc: edits(setCc),
    bcc,
    setBcc: edits(setBcc),
    pending,
    setPending,
    showCc,
    setShowCc,
    subject,
    setSubject: edits(setSubject),
    attachments,
    setAttachments: edits(setAttachments),
    includeQuote,
    setIncludeQuote: edits(setIncludeQuote),
    showFormat,
    setShowFormat,
    improving,
    sent,
    status,
    fields,
    isEmpty,
    addFiles,
    changeAccount,
    send,
    improve,
    close,
    discard,
  };
}

type Session = ReturnType<typeof useComposerSession>;

const STATUS_TEXT: Record<SaveStatus, string> = {
  idle: '',
  saving: 'Saving…',
  saved: 'Draft saved',
  error: "Couldn't save draft",
};

/** Mod+Enter sends from anywhere inside the composer. */
function sendKey(s: Session, e: KeyboardEvent<HTMLDivElement>) {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault();
    void s.send();
    return true;
  }
  return false;
}

const fileDrop = (s: Session) => ({
  onDragOver: (e: { preventDefault: () => void }) => e.preventDefault(),
  onDrop: (e: { dataTransfer: DataTransfer; preventDefault: () => void }) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    void s.addFiles(e.dataTransfer.files);
  },
});

function ComposerFields({ s }: { s: Session }) {
  const { editor, initial, variant } = s;
  const fileInput = useRef<HTMLInputElement>(null);
  const inline = variant === 'inline';
  return (
    <>
      {s.accounts.length > 1 && (
        <div className="flex items-center border-b border-border px-4 py-1.5">
          <span className="w-10 text-[13px] text-subtle">From</span>
          <select
            value={s.account?.id}
            onChange={(e) => s.changeAccount(e.target.value)}
            className="flex-1 bg-transparent text-[13px] outline-none"
          >
            {s.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} &lt;{a.email}&gt;
              </option>
            ))}
          </select>
        </div>
      )}

      <AddressField
        label="To"
        value={s.to}
        onChange={s.setTo}
        pending={s.pending.to}
        setPending={(v) => s.setPending((p) => ({ ...p, to: v }))}
        contacts={s.contacts}
        autoFocus={!initial.to.length}
        trailing={
          !s.showCc && (
            <button className="text-xs text-subtle hover:text-fg" onClick={() => s.setShowCc(true)}>
              Cc/Bcc
            </button>
          )
        }
      />
      {s.showCc && (
        <>
          <AddressField
            label="Cc"
            value={s.cc}
            onChange={s.setCc}
            pending={s.pending.cc}
            setPending={(v) => s.setPending((p) => ({ ...p, cc: v }))}
            contacts={s.contacts}
          />
          <AddressField
            label="Bcc"
            value={s.bcc}
            onChange={s.setBcc}
            pending={s.pending.bcc}
            setPending={(v) => s.setPending((p) => ({ ...p, bcc: v }))}
            contacts={s.contacts}
          />
        </>
      )}
      {!inline && (
        <input
          value={s.subject}
          onChange={(e) => s.setSubject(e.target.value)}
          placeholder="Subject"
          className="border-b border-border bg-transparent px-4 py-2.5 text-[15px] font-semibold outline-none placeholder:font-normal placeholder:text-subtle"
        />
      )}

      <AnimatePresence initial={false}>
        {s.showFormat && editor && (
          <motion.div
            key="format"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }}
            exit={{ height: 0, opacity: 0, overflow: 'hidden' }}
            style={{ overflow: 'hidden' }}
            className="relative z-10 shrink-0"
          >
            <FormatToolbar editor={editor} />
          </motion.div>
        )}
      </AnimatePresence>

      <div
        className={cn('cursor-text overflow-y-auto px-5 py-4', inline ? 'max-h-[55vh] min-h-[140px]' : 'flex-1')}
        onClick={() => editor?.commands.focus()}
      >
        <EditorContent editor={editor} className="h-full" />
        {initial.quoteHtml && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              s.setIncludeQuote(!s.includeQuote);
            }}
            className={cn(
              'mt-3 rounded-md px-2 py-0.5 text-xs transition-colors',
              s.includeQuote ? 'bg-hover text-muted' : 'text-subtle line-through',
            )}
            title="Include the quoted conversation"
          >
            ••• quoted text
          </button>
        )}
      </div>

      {s.attachments.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-4 pb-2">
          {s.attachments.map((a, i) => (
            <span
              key={i}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 text-xs"
            >
              <Paperclip className="h-3 w-3 text-subtle" />
              <span className="max-w-[180px] truncate">{a.filename}</span>
              <span className="text-subtle">{formatBytes(a.base64.length * 0.75)}</span>
              <button aria-label="Remove attachment" onClick={() => s.setAttachments((l) => l.filter((_, j) => j !== i))}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center gap-1 border-t border-border px-3 py-2">
        <Button variant="primary" onClick={() => void s.send()}>
          <Send /> Send
        </Button>
        <span className="ml-1 hidden text-[11px] text-subtle sm:inline">
          <Kbd>{modKey}Enter</Kbd>
        </span>
        <span
          aria-live="polite"
          className={cn('ml-2 truncate text-[11.5px]', s.status === 'error' ? 'text-danger' : 'text-subtle')}
        >
          {STATUS_TEXT[s.status]}
        </span>
        <input ref={fileInput} type="file" multiple hidden onChange={(e) => void s.addFiles(e.target.files)} />
        <IconButton
          label={s.showFormat ? 'Hide formatting' : 'Formatting'}
          className={cn('ml-auto', s.showFormat && 'text-accent')}
          onClick={() => s.setShowFormat(!s.showFormat)}
        >
          <Type />
        </IconButton>
        <IconButton label="Attach files" onClick={() => fileInput.current?.click()}>
          <Paperclip />
        </IconButton>
        <IconButton label="Improve writing with AI" onClick={() => void s.improve()} disabled={s.improving}>
          {s.improving ? <Spinner /> : <WandSparkles className="text-violet-500" />}
        </IconButton>
        <IconButton label="Discard draft" onClick={() => void s.discard()}>
          <Trash2 />
        </IconButton>
      </div>
    </>
  );
}

const composerTitle = (c: Pick<ComposerState, 'subject' | 'replyTo'>) => c.subject || (c.replyTo ? 'Reply' : 'New message');

function ComposerWindow({ initial, bounds }: { initial: ComposerState; bounds: RefObject<HTMLDivElement> }) {
  const s = useComposerSession(initial, 'window');
  const [minimized, setMinimized] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const start = useUI.getState().composerPos;
  const x = useMotionValue(start.x);
  const y = useMotionValue(start.y);
  const drag = useDragControls();
  const frame = useRef<HTMLDivElement>(null);

  // A saved offset can be off-screen after the window shrank.
  useLayoutEffect(() => {
    const r = frame.current?.getBoundingClientRect();
    if (!r) return;
    if (r.left < 8) x.set(x.get() + 8 - r.left);
    if (r.top < 8) y.set(y.get() + 8 - r.top);
  }, [minimized]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (sendKey(s, e)) return;
    if (e.key === 'Escape' && !e.defaultPrevented) {
      if (s.isEmpty()) void s.close();
      else setMinimized(true);
    }
  };

  const toggleExpanded = () => {
    x.set(0);
    y.set(0);
    useUI.getState().setComposerPos({ x: 0, y: 0 });
    setExpanded(!expanded);
  };

  const title = composerTitle({ subject: s.subject, replyTo: initial.replyTo });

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
      ref={frame}
      drag={!expanded}
      dragControls={drag}
      dragListener={false}
      dragMomentum={false}
      dragElastic={0}
      dragConstraints={bounds}
      onDragEnd={() => useUI.getState().setComposerPos({ x: x.get(), y: y.get() })}
      style={{ x, y }}
      className={cn(
        'fixed z-40',
        expanded ? 'inset-10' : 'bottom-6 right-6 h-[600px] max-h-[calc(100vh-3rem)] w-[680px] max-w-[calc(100vw-3rem)]',
      )}
    >
      <motion.div
        ref={s.rootRef}
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={s.sent ? FLY_OFF : { opacity: 0, y: 24, scale: 0.98 }}
        transition={MOTION.sheet}
        onKeyDown={onKeyDown}
        {...fileDrop(s)}
        className="flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--glass-border)] bg-elevated shadow-[0_30px_90px_-20px_rgba(30,10,80,0.5)] backdrop-blur-2xl"
      >
        <div
          onPointerDown={(e) => {
            if (!expanded && !(e.target as HTMLElement).closest('button')) drag.start(e);
          }}
          className={cn(
            'flex touch-none select-none items-center gap-1 border-b border-border px-4 py-2',
            !expanded && 'cursor-grab active:cursor-grabbing',
          )}
        >
          <span className="truncate text-[13px] font-semibold">{title}</span>
          <IconButton label="Minimize" className="ml-auto h-7 w-7" onClick={() => setMinimized(true)}>
            <Minus />
          </IconButton>
          <IconButton label={expanded ? 'Restore' : 'Expand'} className="h-7 w-7" onClick={toggleExpanded}>
            {expanded ? <Minimize2 /> : <Maximize2 />}
          </IconButton>
          <IconButton label="Close and save draft" className="h-7 w-7" onClick={() => void s.close()}>
            <X />
          </IconButton>
        </div>
        <ComposerFields s={s} />
      </motion.div>
    </motion.div>
  );
}

/** Reply docked under the conversation in the reader. */
export function InlineReply({ initial }: { initial: ComposerState }) {
  const s = useComposerSession(initial, 'inline');
  useEffect(() => {
    s.rootRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (sendKey(s, e)) return;
    if (e.key === 'Escape' && !e.defaultPrevented && s.isEmpty()) void s.close();
  };
  const popOut = () => useUI.getState().patchComposer(initial.key, { ...s.fields(), mode: 'window' });
  const who = s.to.map(displayName).join(', ');
  return (
    <motion.div
      ref={s.rootRef}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={s.sent ? { opacity: 0, y: -28, scale: 0.97 } : { opacity: 0, y: 10 }}
      transition={MOTION.sheet}
      onKeyDown={onKeyDown}
      {...fileDrop(s)}
      className="flex scroll-mb-6 flex-col rounded-xl border border-accent/30 bg-elevated shadow-sm ring-1 ring-accent/10"
    >
      <div className="flex items-center gap-2 border-b border-border px-4 py-1.5">
        <CornerUpLeft className="h-3.5 w-3.5 text-accent" />
        <span className="truncate text-[12.5px] font-medium text-muted">
          {initial.replyTo ? `Reply${who ? ` to ${who}` : ''}` : 'Forward'}
        </span>
        <IconButton label="Pop out" className="ml-auto h-7 w-7" onClick={popOut}>
          <SquareArrowOutUpRight />
        </IconButton>
        <IconButton label="Close and save draft" className="h-7 w-7" onClick={() => void s.close()}>
          <X />
        </IconButton>
      </div>
      <ComposerFields s={s} />
    </motion.div>
  );
}

/** Shown while an inline reply's conversation isn't open. */
function AwayPill({ composer }: { composer: ComposerState }) {
  return (
    <motion.button
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 20 }}
      onClick={() => useUI.getState().patchComposer(composer.key, { mode: 'window' })}
      title="Open the draft in a window"
      className="fixed bottom-0 right-6 z-40 flex w-72 items-center gap-2 rounded-t-xl border border-b-0 border-border bg-elevated px-4 py-2.5 text-left text-[13px] font-medium shadow-2xl"
    >
      <PenLine className="h-3.5 w-3.5 shrink-0 text-accent" />
      <span className="truncate">{composerTitle(composer)}</span>
      <ChevronDown className="ml-auto h-4 w-4 shrink-0 rotate-180 text-subtle" />
    </motion.button>
  );
}

export function Composer() {
  const composer = useUI((s) => s.composer);
  const selected = useUI((s) => s.selectedThreadId);
  const bounds = useRef<HTMLDivElement>(null);
  const inline = composer?.mode === 'inline';
  const docked = inline && composer.threadId === selected;
  return (
    <>
      <div ref={bounds} aria-hidden className="pointer-events-none fixed inset-2" />
      <AnimatePresence>
        {composer &&
          !docked &&
          (inline ? (
            <AwayPill key={`${composer.key}-away`} composer={composer} />
          ) : (
            <ComposerWindow key={composer.key} initial={composer} bounds={bounds} />
          ))}
      </AnimatePresence>
    </>
  );
}

/** Opens a draft from the Drafts folder for editing. */
export async function resumeDraft(load: () => Promise<{ draftId: string; draft: Draft } | null>) {
  try {
    const found = await load();
    if (!found) return toast('This draft is no longer available', { tone: 'error' });
    const { text: _text, ...draft } = found.draft;
    useUI.getState().openComposer({ ...draft, draftId: found.draftId, mode: 'window' });
  } catch (e) {
    toast(`Couldn't open the draft: ${errorMessage(e)}`, { tone: 'error' });
  }
}
