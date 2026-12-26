import * as Dialog from '@radix-ui/react-dialog';
import { useLiveQuery } from 'dexie-react-hooks';
import { useRef } from 'react';
import { Button } from '@/components/ui';
import { db } from '@/db';
import type { Thread } from '@/lib/types';
import { useUI } from '@/store/ui';
import { deleteForever } from '@/sync/actions';

/** Confirms "Delete forever" for a thread in Trash (opened via `askPurge`). */
export function PurgeDialog() {
  const purgeId = useUI((s) => s.purgeId);
  const askPurge = useUI((s) => s.askPurge);
  const thread = useLiveQuery(() => (purgeId ? db.threads.get(purgeId) : undefined), [purgeId]);
  // Keep the subject on screen while the dialog animates out.
  const last = useRef<Thread | undefined>(undefined);
  if (thread) last.current = thread;

  const confirm = () => {
    askPurge(null);
    if (thread) void deleteForever(thread);
  };

  return (
    <Dialog.Root open={!!purgeId} onOpenChange={(open) => !open && askPurge(null)}>
      <Dialog.Portal>
        <Dialog.Overlay className="anim-overlay fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px]" />
        <Dialog.Content className="anim-dialog fixed left-1/2 top-1/2 z-50 w-[400px] max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[var(--glass-border)] bg-elevated p-6 shadow-2xl outline-none backdrop-blur-2xl">
          <Dialog.Title className="text-[15px] font-semibold">Delete forever?</Dialog.Title>
          <Dialog.Description className="mt-2 text-[13px] text-muted">
            <span className="font-medium text-fg">{last.current?.subject || '(no subject)'}</span> will be permanently deleted.
            This can't be undone.
          </Dialog.Description>
          <div className="mt-6 flex justify-end gap-2">
            <Dialog.Close asChild>
              <Button variant="secondary">Cancel</Button>
            </Dialog.Close>
            <Button variant="danger" onClick={confirm} disabled={!thread}>
              Delete forever
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
