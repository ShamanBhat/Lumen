import type { Editor } from '@tiptap/react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  RemoveFormatting,
  Strikethrough,
  Underline,
  type LucideIcon,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { MOTION } from '@/lib/motion';
import { cn } from '@/lib/utils';

const FONTS: [string, string][] = [
  ['', 'Default font'],
  ['Arial, Helvetica, sans-serif', 'Sans serif'],
  ['Georgia, serif', 'Serif'],
  ["'Times New Roman', Times, serif", 'Times'],
  ['Verdana, Geneva, sans-serif', 'Wide'],
  ["'Trebuchet MS', sans-serif", 'Trebuchet'],
  ["'Courier New', Courier, monospace", 'Fixed width'],
];
const SIZES: [string, string][] = [
  ['12px', 'Small'],
  ['', 'Normal'],
  ['18px', 'Large'],
  ['24px', 'Huge'],
];
const COLORS = ['#111827', '#6b7280', '#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#0891b2', '#2563eb', '#7c3aed', '#db2777'];
const HIGHLIGHTS = ['#fef08a', '#bbf7d0', '#bae6fd', '#e9d5ff', '#fbcfe8', '#fed7aa'];

function Tool({
  icon: Icon,
  label,
  active,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      // Keep the editor selection while clicking.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        'grid h-7 w-7 shrink-0 place-items-center rounded-md transition active:scale-95',
        active ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-hover hover:text-fg',
      )}
    >
      <Icon className="h-[15px] w-[15px]" />
    </button>
  );
}

function Popover({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && (e.preventDefault(), onClose());
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          initial={{ opacity: 0, y: -4, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.97 }}
          transition={MOTION.snappy}
          className="absolute left-0 top-full z-20 mt-1 rounded-xl border border-[var(--glass-border)] bg-elevated p-2 shadow-xl backdrop-blur-2xl"
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Swatches({
  colors,
  current,
  onPick,
  onClear,
  clearLabel,
}: {
  colors: string[];
  current?: string;
  onPick: (c: string) => void;
  onClear: () => void;
  clearLabel: string;
}) {
  return (
    <div className="w-[188px]">
      <div className="grid grid-cols-5 gap-1.5">
        {colors.map((c) => (
          <button
            key={c}
            type="button"
            title={c}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPick(c)}
            className={cn(
              'h-7 w-7 rounded-full ring-1 ring-black/10 transition active:scale-95',
              current?.toLowerCase() === c && 'ring-2 ring-accent ring-offset-2 ring-offset-[var(--elevated)]',
            )}
            style={{ background: c }}
          />
        ))}
      </div>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClear}
        className="mt-2 w-full rounded-md px-2 py-1 text-left text-[12px] text-muted hover:bg-hover hover:text-fg"
      >
        {clearLabel}
      </button>
    </div>
  );
}

const selectClass =
  'h-7 shrink-0 cursor-pointer rounded-md bg-transparent px-1.5 text-[12.5px] text-muted outline-none transition hover:bg-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-accent/40';

export function FormatToolbar({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState<'color' | 'highlight' | 'link' | null>(null);
  const [href, setHref] = useState('');
  const chain = () => editor.chain().focus();
  const style = editor.getAttributes('textStyle') as { color?: string; fontFamily?: string; fontSize?: string };
  const mark = editor.getAttributes('highlight') as { color?: string };
  const toggle = (which: NonNullable<typeof open>) => setOpen((o) => (o === which ? null : which));

  const openLink = () => {
    setHref((editor.getAttributes('link') as { href?: string }).href ?? '');
    toggle('link');
  };
  const applyLink = (e: FormEvent) => {
    e.preventDefault();
    const url = href.trim();
    if (!url) chain().extendMarkRange('link').unsetLink().run();
    else {
      const safe = /^(https?:|mailto:|tel:)/i.test(url) ? url : `https://${url}`;
      chain().extendMarkRange('link').setLink({ href: safe }).run();
    }
    setOpen(null);
  };

  return (
    <div className="flex flex-wrap items-center gap-0.5 border-b border-border px-2 py-1" role="toolbar" aria-label="Formatting">
      <select
        aria-label="Font"
        className={cn(selectClass, 'max-w-[112px]')}
        value={FONTS.some(([v]) => v === style.fontFamily) ? (style.fontFamily ?? '') : ''}
        onChange={(e) => (e.target.value ? chain().setFontFamily(e.target.value).run() : chain().unsetFontFamily().run())}
      >
        {FONTS.map(([value, label]) => (
          <option key={label} value={value} style={value ? { fontFamily: value } : undefined}>
            {label}
          </option>
        ))}
      </select>
      <select
        aria-label="Size"
        className={selectClass}
        value={SIZES.some(([v]) => v === style.fontSize) ? (style.fontSize ?? '') : ''}
        onChange={(e) => (e.target.value ? chain().setFontSize(e.target.value).run() : chain().unsetFontSize().run())}
      >
        {SIZES.map(([value, label]) => (
          <option key={label} value={value}>
            {label}
          </option>
        ))}
      </select>
      <span className="mx-1 h-4 w-px bg-border" />
      <Tool icon={Bold} label="Bold" active={editor.isActive('bold')} onClick={() => chain().toggleBold().run()} />
      <Tool icon={Italic} label="Italic" active={editor.isActive('italic')} onClick={() => chain().toggleItalic().run()} />
      <Tool
        icon={Underline}
        label="Underline"
        active={editor.isActive('underline')}
        onClick={() => chain().toggleUnderline().run()}
      />
      <Tool
        icon={Strikethrough}
        label="Strikethrough"
        active={editor.isActive('strike')}
        onClick={() => chain().toggleStrike().run()}
      />
      <div className="relative">
        <Tool icon={Baseline} label="Text color" active={open === 'color' || !!style.color} onClick={() => toggle('color')} />
        <span
          className="pointer-events-none absolute bottom-1 left-1/2 h-[2px] w-3.5 -translate-x-1/2 rounded-full"
          style={{ background: style.color ?? 'currentColor' }}
        />
        <Popover open={open === 'color'} onClose={() => setOpen(null)}>
          <Swatches
            colors={COLORS}
            current={style.color}
            onPick={(c) => (chain().setColor(c).run(), setOpen(null))}
            onClear={() => (chain().unsetColor().run(), setOpen(null))}
            clearLabel="Default color"
          />
        </Popover>
      </div>
      <div className="relative">
        <Tool
          icon={Highlighter}
          label="Highlight"
          active={open === 'highlight' || editor.isActive('highlight')}
          onClick={() => toggle('highlight')}
        />
        <Popover open={open === 'highlight'} onClose={() => setOpen(null)}>
          <Swatches
            colors={HIGHLIGHTS}
            current={mark.color}
            onPick={(c) => (chain().setHighlight({ color: c }).run(), setOpen(null))}
            onClear={() => (chain().unsetHighlight().run(), setOpen(null))}
            clearLabel="No highlight"
          />
        </Popover>
      </div>
      <span className="mx-1 h-4 w-px bg-border" />
      <Tool
        icon={AlignLeft}
        label="Align left"
        active={editor.isActive({ textAlign: 'left' })}
        onClick={() => chain().setTextAlign('left').run()}
      />
      <Tool
        icon={AlignCenter}
        label="Center"
        active={editor.isActive({ textAlign: 'center' })}
        onClick={() => chain().setTextAlign('center').run()}
      />
      <Tool
        icon={AlignRight}
        label="Align right"
        active={editor.isActive({ textAlign: 'right' })}
        onClick={() => chain().setTextAlign('right').run()}
      />
      <span className="mx-1 h-4 w-px bg-border" />
      <Tool
        icon={List}
        label="Bulleted list"
        active={editor.isActive('bulletList')}
        onClick={() => chain().toggleBulletList().run()}
      />
      <Tool
        icon={ListOrdered}
        label="Numbered list"
        active={editor.isActive('orderedList')}
        onClick={() => chain().toggleOrderedList().run()}
      />
      <Tool icon={Quote} label="Quote" active={editor.isActive('blockquote')} onClick={() => chain().toggleBlockquote().run()} />
      <div className="relative">
        <Tool icon={Link2} label="Link" active={open === 'link' || editor.isActive('link')} onClick={openLink} />
        <Popover open={open === 'link'} onClose={() => setOpen(null)}>
          <form onSubmit={applyLink} className="flex w-64 items-center gap-1.5">
            <input
              autoFocus
              value={href}
              onChange={(e) => setHref(e.target.value)}
              placeholder="https://"
              className="h-7 min-w-0 flex-1 rounded-md bg-hover px-2 text-[12.5px] outline-none focus:ring-2 focus:ring-accent/40"
            />
            <button type="submit" className="h-7 rounded-md bg-accent px-2.5 text-[12px] font-medium text-[var(--accent-fg)]">
              {href.trim() ? 'Apply' : 'Remove'}
            </button>
          </form>
        </Popover>
      </div>
      <Tool
        icon={RemoveFormatting}
        label="Clear formatting"
        onClick={() => chain().unsetAllMarks().unsetTextAlign().clearNodes().run()}
      />
    </div>
  );
}
