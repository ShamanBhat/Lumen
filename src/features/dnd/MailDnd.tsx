import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DropAnimation,
} from '@dnd-kit/core';
import { createContext, useContext, useId, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import type { Lane } from '@/db';
import type { Folder, FolderRole, Thread } from '@/lib/types';
import { useUI } from '@/store/ui';
import { moveThreadsToFolder } from '@/sync/labels';

export type DragData = { type: 'threads'; source: 'list' | 'board'; threads: Thread[] };
export type DropData = { type: 'folder'; folder: Folder } | { type: 'lane'; lane: Lane };

const DROP_ROLES: FolderRole[] = ['inbox', 'starred', 'archive', 'trash', 'spam', 'custom'];

export function canDropOn(folder: Folder, threads: Thread[]) {
  return DROP_ROLES.includes(folder.role) && threads.every((t) => t.accountId === folder.accountId);
}

/** The dragged thread plus the rest of the multi-selection when it is part of it. */
export function dragSet(thread: Thread, rows: Thread[]): Thread[] {
  const ids = useUI.getState().selectedIds;
  if (!ids.includes(thread.id)) return [thread];
  const byId = new Map(rows.map((t) => [t.id, t]));
  return [thread, ...ids.filter((id) => id !== thread.id).flatMap((id) => byId.get(id) ?? [])];
}

// Small sidebar targets need the pointer; lanes fall back to overlap.
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : rectIntersection(args);
};

export function MailDndProvider({ children }: { children: ReactNode }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const [dragging, setDragging] = useState<DragData | null>(null);
  const [source, setSource] = useState<DragData['source'] | null>(null);
  const [slot, setSlot] = useState<OverlaySlot>(null);
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const drag = e.active.data.current as DragData | undefined;
    const drop = e.over?.data.current as DropData | undefined;
    if (drag?.type !== 'threads' || drop?.type !== 'folder' || !canDropOn(drop.folder, drag.threads)) return;
    useUI.getState().clearSelection();
    void moveThreadsToFolder(drag.threads, drop.folder);
  };
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={(e) => {
        const data = (e.active.data.current as DragData | undefined) ?? null;
        setDragging(data);
        setSource(data?.source ?? null);
      }}
      onDragCancel={() => setDragging(null)}
      onDragEnd={onDragEnd}
    >
      <SlotContext.Provider value={setSlot}>{children}</SlotContext.Provider>
      {createPortal(
        // One overlay only: dnd-kit measures collisions against a single overlay node.
        <DragOverlay dropAnimation={source === 'board' ? (slot?.dropAnimation ?? null) : null}>
          {dragging?.source === 'list' ? <DragChip threads={dragging.threads} /> : dragging && slot?.content}
        </DragOverlay>,
        document.body,
      )}
    </DndContext>
  );
}

type OverlaySlot = { content: ReactNode; dropAnimation: DropAnimation | null } | null;
const SlotContext = createContext<Dispatch<SetStateAction<OverlaySlot>>>(() => {});
/** Lets a view (the board) render its own drag preview in the shared overlay. */
export const useDragOverlaySlot = () => useContext(SlotContext);

function DragChip({ threads }: { threads: Thread[] }) {
  return (
    <div className="pointer-events-none relative flex w-64 -rotate-2 items-center gap-2 rounded-xl border border-[var(--glass-border)] bg-elevated px-3 py-2 text-[13px] shadow-2xl backdrop-blur-2xl">
      <span className="truncate font-medium">{threads[0]?.subject || '(no subject)'}</span>
      {threads.length > 1 && (
        <span className="absolute -right-2 -top-2 grid h-6 min-w-6 place-items-center rounded-full bg-accent px-1.5 text-[11.5px] font-semibold text-[var(--accent-fg)] shadow">
          {threads.length}
        </span>
      )}
    </div>
  );
}

export function useFolderDrop(folder?: Folder) {
  const fallback = useId();
  const { setNodeRef, isOver, active } = useDroppable({
    id: folder ? `folder:${folder.id}` : fallback,
    data: folder ? ({ type: 'folder', folder } satisfies DropData) : undefined,
    disabled: !folder,
  });
  const threads = (active?.data.current as DragData | undefined)?.threads;
  const valid = !!folder && !!threads && canDropOn(folder, threads);
  return { ref: setNodeRef, valid, over: isOver && valid };
}
