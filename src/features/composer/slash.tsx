import { Extension, type Editor, type Range } from '@tiptap/core';
import { ReactRenderer } from '@tiptap/react';
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from '@tiptap/suggestion';
import {
  Code,
  Heading1,
  Heading2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Type,
  type LucideIcon,
} from 'lucide-react';
import { forwardRef, useEffect, useImperativeHandle, useState } from 'react';
import { cn } from '@/lib/utils';

interface SlashItem {
  title: string;
  hint: string;
  icon: LucideIcon;
  run: (editor: Editor, range: Range) => void;
}

const ITEMS: SlashItem[] = [
  { title: 'Text', hint: 'Plain paragraph', icon: Type, run: (e, r) => e.chain().focus().deleteRange(r).setParagraph().run() },
  { title: 'Heading 1', hint: 'Large section heading', icon: Heading1, run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 1 }).run() },
  { title: 'Heading 2', hint: 'Medium section heading', icon: Heading2, run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 2 }).run() },
  { title: 'Bulleted list', hint: 'Simple bullet list', icon: List, run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run() },
  { title: 'Numbered list', hint: 'List with numbering', icon: ListOrdered, run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run() },
  { title: 'Quote', hint: 'Capture a quote', icon: Quote, run: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().run() },
  { title: 'Code', hint: 'Code block', icon: Code, run: (e, r) => e.chain().focus().deleteRange(r).toggleCodeBlock().run() },
  { title: 'Divider', hint: 'Visual separator', icon: Minus, run: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run() },
];

interface MenuHandle {
  onKeyDown: (event: KeyboardEvent) => boolean;
}

const SlashMenu = forwardRef<MenuHandle, SuggestionProps<SlashItem>>(function SlashMenu(props, ref) {
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [props.items]);

  useImperativeHandle(ref, () => ({
    onKeyDown: (event) => {
      if (!props.items.length) return false;
      if (event.key === 'ArrowDown') {
        setIndex((i) => (i + 1) % props.items.length);
        return true;
      }
      if (event.key === 'ArrowUp') {
        setIndex((i) => (i - 1 + props.items.length) % props.items.length);
        return true;
      }
      if (event.key === 'Enter') {
        props.command(props.items[index]);
        return true;
      }
      return false;
    },
  }));

  const rect = props.clientRect?.();
  if (!rect || !props.items.length) return null;

  return (
    <div
      style={{ position: 'fixed', left: rect.left, top: rect.bottom + 6, zIndex: 70 }}
      className="w-64 overflow-hidden rounded-xl border border-border bg-elevated p-1 shadow-xl"
    >
      <div className="px-2 pb-1 pt-1.5 text-[11px] font-medium text-subtle">Blocks</div>
      {props.items.map((item, i) => (
        <button
          key={item.title}
          onMouseEnter={() => setIndex(i)}
          onMouseDown={(e) => {
            e.preventDefault();
            props.command(item);
          }}
          className={cn('flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left', i === index && 'bg-hover')}
        >
          <span className="grid h-8 w-8 place-items-center rounded-md border border-border bg-bg">
            <item.icon className="h-4 w-4" />
          </span>
          <span>
            <span className="block text-[13px] font-medium text-fg">{item.title}</span>
            <span className="block text-[11.5px] text-subtle">{item.hint}</span>
          </span>
        </button>
      ))}
    </div>
  );
});

export const SlashCommand = Extension.create({
  name: 'slashCommand',
  addProseMirrorPlugins() {
    return [
      Suggestion<SlashItem>({
        editor: this.editor,
        char: '/',
        items: ({ query }) => ITEMS.filter((i) => i.title.toLowerCase().includes(query.toLowerCase())),
        command: ({ editor, range, props }) => props.run(editor, range),
        render: () => {
          let renderer: ReactRenderer<MenuHandle, SuggestionProps<SlashItem>> | null = null;
          const destroy = () => {
            renderer?.element.remove();
            renderer?.destroy();
            renderer = null;
          };
          return {
            onStart: (props) => {
              renderer = new ReactRenderer(SlashMenu, { props, editor: props.editor });
              document.body.appendChild(renderer.element);
            },
            onUpdate: (props) => renderer?.updateProps(props),
            onKeyDown: ({ event }: SuggestionKeyDownProps) => {
              if (event.key === 'Escape') {
                destroy();
                return true;
              }
              return renderer?.ref?.onKeyDown(event) ?? false;
            },
            onExit: destroy,
          };
        },
      }),
    ];
  },
});
