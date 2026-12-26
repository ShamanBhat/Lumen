import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { MOTION } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { useUI } from '@/store/ui';

export function Toaster() {
  const toasts = useUI((s) => s.toasts);
  const dismiss = useUI((s) => s.dismissToast);
  const lifted = useUI((s) => s.selectedIds.length > 0);
  return (
    <div
      className={cn(
        'pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 transition-[bottom]',
        lifted ? 'bottom-20' : 'bottom-5',
      )}
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={MOTION.snappy}
            className={cn(
              'pointer-events-auto flex max-w-md items-center gap-3 rounded-xl px-4 py-2.5 text-[13px] shadow-lg backdrop-blur-xl',
              t.tone === 'error'
                ? 'bg-danger text-white'
                : 'border border-white/15 bg-[#16131f]/85 text-white dark:bg-white/85 dark:text-[#16131f]',
            )}
          >
            <span className="line-clamp-2">{t.message}</span>
            {t.action && (
              <button
                className="font-semibold underline-offset-2 hover:underline"
                onClick={() => {
                  t.action!.run();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button className="opacity-60 hover:opacity-100" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
