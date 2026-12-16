import { useEffect } from 'react';
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import { getApiKey } from '@/ai/anthropic';
import { Toaster } from '@/components/Toaster';
import { CommandPalette } from '@/features/command-palette/CommandPalette';
import { Composer } from '@/features/composer/Composer';
import { Onboarding } from '@/features/onboarding/Onboarding';
import { Reader } from '@/features/reader/Reader';
import { Settings } from '@/features/settings/Settings';
import { Sidebar } from '@/features/sidebar/Sidebar';
import { ThreadList } from '@/features/thread-list/ThreadList';
import { useAccounts, useApplyTheme } from '@/hooks/data';
import { useGlobalShortcuts } from '@/hooks/useShortcuts';
import { useUI } from '@/store/ui';
import { startBackgroundSync } from '@/sync/engine';

function ResizeHandle() {
  return <PanelResizeHandle className="w-px bg-border transition-colors data-[resize-handle-state=drag]:bg-accent data-[resize-handle-state=hover]:bg-accent/50" />;
}

export default function App() {
  const accounts = useAccounts();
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
    <>
      {accounts.length === 0 ? (
        <Onboarding />
      ) : (
        <PanelGroup direction="horizontal" autoSaveId="lumen-layout" className="h-full">
          <Panel defaultSize={18} minSize={13} maxSize={28}>
            <Sidebar />
          </Panel>
          <ResizeHandle />
          <Panel defaultSize={32} minSize={22} maxSize={50}>
            <ThreadList />
          </Panel>
          <ResizeHandle />
          <Panel minSize={30}>
            <Reader />
          </Panel>
        </PanelGroup>
      )}
      <CommandPalette />
      <Composer />
      <Settings />
      <Toaster />
    </>
  );
}
