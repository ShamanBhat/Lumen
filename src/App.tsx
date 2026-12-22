import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useEffect, type ReactNode } from 'react';
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import { getApiKey } from '@/ai/anthropic';
import { listOllamaModels } from '@/ai/ollama';
import { refreshLocalStatus } from '@/ai/webllm';
import { SkyOrb } from '@/components/SkyOrb';
import { Toaster } from '@/components/Toaster';
import { Board } from '@/features/board/Board';
import { DockedReader, ReaderSheet } from '@/features/board/ReaderSheet';
import { Brief } from '@/features/brief/Brief';
import { Chat } from '@/features/chat/Chat';
import { CommandPalette } from '@/features/command-palette/CommandPalette';
import { Composer } from '@/features/composer/Composer';
import { Focus } from '@/features/focus/Focus';
import { Onboarding } from '@/features/onboarding/Onboarding';
import { PurgeDialog } from '@/features/reader/PurgeDialog';
import { Reader } from '@/features/reader/Reader';
import { AiSetupDialog } from '@/features/settings/AiSetupDialog';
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

// Enter-only so two heavy layouts are never mounted at once.
function LayoutEnter({ children }: { children: ReactNode }) {
  return (
    <motion.div className="h-full" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={MOTION.snappy}>
      {children}
    </motion.div>
  );
}

export default function App() {
  const accounts = useAccounts();
  const layout = useUI((s) => s.layout);
  const selectedId = useUI((s) => s.selectedThreadId);
  const boardSplit = useUI((s) => s.boardSplit);
  const docked = layout === 'board' && boardSplit && !!selectedId;
  const sky = useApplyTheme();
  useGlobalShortcuts();

  useEffect(() => startBackgroundSync(), []);
  useEffect(() => {
    getApiKey()
      .then((k) => useUI.getState().setHasAiKey(!!k))
      .catch(() => undefined);
    const provider = useUI.getState().aiProvider;
    if (provider === 'local') void refreshLocalStatus();
    if (provider === 'ollama') {
      listOllamaModels()
        .then((names) => useUI.getState().setOllama({ ok: names.length > 0 }))
        .catch(() => useUI.getState().setOllama({ ok: false }));
    }
  }, []);

  if (accounts === undefined) return null;

  return (
    <MotionConfig transition={MOTION.snappy} reducedMotion="user">
      <SkyOrb sky={sky} />
      {accounts.length === 0 ? (
        <Onboarding />
      ) : (
        // One group for every layout so the sidebar stays mounted and its width change can animate.
        <PanelGroup direction="horizontal" autoSaveId="lumen-panels" className="h-full p-2 pl-0">
          <Panel id="sidebar" order={1} defaultSize={17} minSize={12} maxSize={28}>
            <Sidebar />
          </Panel>
          <ResizeHandle />
          {layout !== 'classic' ? (
            <>
              <Panel id="main" order={2} minSize={40}>
                <Glass>
                  <LayoutEnter key={layout}>
                    {layout === 'board' && <Board />}
                    {layout === 'focus' && <Focus />}
                    {layout === 'chat' && <Chat />}
                    {layout === 'brief' && <Brief />}
                  </LayoutEnter>
                  <AnimatePresence>{selectedId && layout !== 'focus' && !docked && <ReaderSheet key="sheet" />}</AnimatePresence>
                </Glass>
              </Panel>
              {docked && (
                <>
                  <ResizeHandle />
                  <Panel id="board-reader" order={3} defaultSize={38} minSize={28}>
                    <motion.div
                      className="h-full"
                      initial={{ opacity: 0, x: 24 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={MOTION.sheet}
                    >
                      <Glass>
                        <DockedReader />
                      </Glass>
                    </motion.div>
                  </Panel>
                </>
              )}
            </>
          ) : (
            <>
              <Panel id="list" order={2} defaultSize={32} minSize={22} maxSize={50}>
                <Glass>
                  <LayoutEnter>
                    <ThreadList />
                  </LayoutEnter>
                </Glass>
              </Panel>
              <ResizeHandle />
              <Panel id="reader" order={3} minSize={30}>
                <Glass>
                  <LayoutEnter>
                    <Reader />
                  </LayoutEnter>
                </Glass>
              </Panel>
            </>
          )}
        </PanelGroup>
      )}
      <CommandPalette />
      <Composer />
      <Settings />
      <PurgeDialog />
      <AiSetupDialog />
      <Toaster />
    </MotionConfig>
  );
}
