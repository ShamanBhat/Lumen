import { AnimatePresence, MotionConfig } from 'motion/react';
import { useEffect, type ReactNode } from 'react';
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import { getApiKey } from '@/ai/anthropic';
import { Toaster } from '@/components/Toaster';
import { Board } from '@/features/board/Board';
import { ReaderSheet } from '@/features/board/ReaderSheet';
import { Brief } from '@/features/brief/Brief';
import { Chat } from '@/features/chat/Chat';
import { CommandPalette } from '@/features/command-palette/CommandPalette';
import { Composer } from '@/features/composer/Composer';
import { Focus } from '@/features/focus/Focus';
import { Onboarding } from '@/features/onboarding/Onboarding';
import { Reader } from '@/features/reader/Reader';
import { Settings } from '@/features/settings/Settings';
import { Sidebar } from '@/features/sidebar/Sidebar';
import { ThreadList } from '@/features/thread-list/ThreadList';
import { useAccounts, useApplyTheme } from '@/hooks/data';
import { useGlobalShortcuts } from '@/hooks/useShortcuts';
import { MOTION } from '@/lib/motion';
import { useUI } from '@/store/ui';
import { startBackgroundSync } from '@/sync/engine';

function ResizeHandle() {
  return (
    <PanelResizeHandle className="group/handle flex w-2 items-center justify-center">
      <span className="h-10 w-[3px] rounded-full bg-transparent transition-colors group-hover/handle:bg-fg/20 group-data-[resize-handle-state=drag]/handle:bg-accent" />
    </PanelResizeHandle>
  );
}

function Glass({ children }: { children: ReactNode }) {
  return <div className="glass relative h-full overflow-hidden rounded-2xl">{children}</div>;
}

export default function App() {
  const accounts = useAccounts();
  const layout = useUI((s) => s.layout);
  const selectedId = useUI((s) => s.selectedThreadId);
  useApplyTheme();
  useGlobalShortcuts();

  useEffect(() => startBackgroundSync(), []);
  useEffect(() => {
    getApiKey()
      .then((k) => useUI.getState().setHasAiKey(!!k))
      .catch(() => undefined);
  }, []);

  if (accounts === undefined) return null;

  return (
    <MotionConfig transition={MOTION.snappy}>
      {accounts.length === 0 ? (
        <Onboarding />
      ) : layout !== 'classic' ? (
        <PanelGroup direction="horizontal" autoSaveId="lumen-board" className="h-full p-2 pl-0">
          <Panel defaultSize={16} minSize={12} maxSize={26}>
            <Sidebar />
          </Panel>
          <ResizeHandle />
          <Panel minSize={40}>
            <Glass>
              {layout === 'board' && <Board />}
              {layout === 'focus' && <Focus />}
              {layout === 'chat' && <Chat />}
              {layout === 'brief' && <Brief />}
              <AnimatePresence>{selectedId && layout !== 'focus' && <ReaderSheet key="sheet" />}</AnimatePresence>
            </Glass>
          </Panel>
        </PanelGroup>
      ) : (
        <PanelGroup direction="horizontal" autoSaveId="lumen-layout" className="h-full p-2 pl-0">
          <Panel defaultSize={18} minSize={13} maxSize={28}>
            <Sidebar />
          </Panel>
          <ResizeHandle />
          <Panel defaultSize={32} minSize={22} maxSize={50}>
            <Glass>
              <ThreadList />
            </Glass>
          </Panel>
          <ResizeHandle />
          <Panel minSize={30}>
            <Glass>
              <Reader />
            </Glass>
          </Panel>
        </PanelGroup>
      )}
      <CommandPalette />
      <Composer />
      <Settings />
      <Toaster />
    </MotionConfig>
  );
}
