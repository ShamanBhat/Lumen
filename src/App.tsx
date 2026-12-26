import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Panel, PanelGroup, PanelResizeHandle, type ImperativePanelHandle } from 'react-resizable-panels';
import { getApiKey } from '@/ai/anthropic';
import { listOllamaModels } from '@/ai/ollama';
import { refreshLocalStatus } from '@/ai/webllm';
import { SkyOrb } from '@/components/SkyOrb';
import { Toaster } from '@/components/Toaster';
import { Board } from '@/features/board/Board';
import { DockedReader, ReaderSheet } from '@/features/board/ReaderSheet';
import { Brief } from '@/features/brief/Brief';
import { BulkBar } from '@/features/bulk/BulkBar';
import { Chat } from '@/features/chat/Chat';
import { CommandPalette } from '@/features/command-palette/CommandPalette';
import { Composer } from '@/features/composer/Composer';
import { Focus } from '@/features/focus/Focus';
import { LabelMenu } from '@/features/labels/LabelMenu';
import { MailDndProvider } from '@/features/dnd/MailDnd';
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

const RAIL_PX = 56;

// Panels are sized in percent, so convert the fixed rail width on every resize.
function useRailPercent() {
  const pct = () => Math.min(12, (RAIL_PX / Math.max(1, window.innerWidth - 8)) * 100);
  const [value, setValue] = useState(pct);
  useEffect(() => {
    const onResize = () => setValue(pct());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return value;
}

function SidebarPanel() {
  const collapsed = useUI((s) => s.sidebarCollapsed);
  const ref = useRef<ImperativePanelHandle>(null);
  const railPct = useRailPercent();
  // Content keeps the expanded width while the panel clips it, so nothing reflows mid-animation.
  const [width, setWidth] = useState(() => Math.round((window.innerWidth - 8) * 0.17));
  const collapsedRef = useRef(collapsed);
  collapsedRef.current = collapsed;
  const startAnim = useRef(() => {});

  useLayoutEffect(() => {
    const el = document.querySelector<HTMLElement>('[data-panel-id="sidebar"]');
    const group = el?.parentElement;
    if (!el || !group) return;
    const measure = () => {
      if (!collapsedRef.current && !group.hasAttribute('data-sidebar-anim')) setWidth(el.offsetWidth);
    };
    let timer = 0;
    const done = () => {
      clearTimeout(timer);
      group.removeAttribute('data-sidebar-anim');
      measure();
    };
    const onEnd = (e: TransitionEvent) => e.target === el && e.propertyName === 'flex-grow' && done();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.addEventListener('transitionend', onEnd);
    const start = () => {
      group.setAttribute('data-sidebar-anim', '');
      clearTimeout(timer);
      timer = window.setTimeout(done, 700);
    };
    startAnim.current = start;
    return () => {
      ro.disconnect();
      el.removeEventListener('transitionend', onEnd);
      clearTimeout(timer);
      group.removeAttribute('data-sidebar-anim');
    };
  }, []);

  const sync = (animate: boolean) => {
    const panel = ref.current;
    if (!panel || panel.isCollapsed() === collapsed) return;
    if (animate) startAnim.current();
    if (collapsed) panel.collapse();
    else {
      panel.expand();
      const el = document.querySelector<HTMLElement>('[data-panel-id="sidebar"]');
      const panels = el?.parentElement?.querySelectorAll<HTMLElement>(':scope > [data-panel]') ?? [];
      const total = [...panels].reduce((sum, p) => sum + p.offsetWidth, 0);
      // Lay the content out at the target width up front, even if the window changed while collapsed.
      if (animate && total) setWidth(Math.round((panel.getSize() / 100) * total));
    }
  };
  // Panel sizes register after layout effects on mount, so the first sync is a passive effect.
  useEffect(() => sync(false), []);
  const prev = useRef(collapsed);
  // Layout effect so the attribute lands in the same style pass as data-collapsed.
  useLayoutEffect(() => {
    if (prev.current === collapsed) return;
    prev.current = collapsed;
    sync(true);
  }, [collapsed]);

  // Each layout's panel set restores its own saved sizes; only a handle drag may change the stored state.
  const onPanelToggle = (next: boolean) => {
    if (document.querySelector('[data-resize-handle-state="drag"]')) {
      useUI.getState().setSidebarCollapsed(next);
      return;
    }
    const panel = ref.current;
    if (!panel || next === useUI.getState().sidebarCollapsed) return;
    if (next) panel.expand();
    else panel.collapse();
  };
  return (
    <Panel
      ref={ref}
      id="sidebar"
      order={1}
      defaultSize={17}
      minSize={12}
      maxSize={28}
      collapsible
      collapsedSize={railPct}
      onCollapse={() => onPanelToggle(true)}
      onExpand={() => onPanelToggle(false)}
    >
      <Sidebar width={width} />
    </Panel>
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
        <MailDndProvider>
          <PanelGroup direction="horizontal" autoSaveId="lumen-panels" className="h-full p-2 pl-0">
            <SidebarPanel />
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
                    <AnimatePresence>
                      {selectedId && layout !== 'focus' && !docked && <ReaderSheet key="sheet" />}
                    </AnimatePresence>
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
          <BulkBar />
        </MailDndProvider>
      )}
      <CommandPalette />
      <LabelMenu />
      <Composer />
      <Settings />
      <PurgeDialog />
      <AiSetupDialog />
      <Toaster />
    </MotionConfig>
  );
}
