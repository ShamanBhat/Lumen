import { Lock, Sparkles, Zap } from 'lucide-react';
import { motion } from 'motion/react';
import { Logo } from '@/components/ui';
import { ProviderButtons } from '@/features/settings/Settings';

const FEATURES = [
  { icon: Zap, title: 'Keyboard-first', text: 'Triage your inbox without touching the mouse.' },
  { icon: Lock, title: 'Private by design', text: 'No servers in between. Your mail goes straight from Google or Microsoft to you.' },
  { icon: Sparkles, title: 'AI that helps', text: 'Summaries and smart replies, using your own Anthropic key.' },
];

export function Onboarding() {
  return (
    <div className="relative flex h-full items-center justify-center overflow-hidden bg-bg">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-gradient-to-br from-violet-500/20 via-sky-400/20 to-teal-300/20 blur-3xl" />
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}
        className="relative w-[420px] space-y-8"
      >
        <div className="space-y-4">
          <Logo className="h-12 w-12" />
          <h1 className="text-[34px] font-bold leading-tight tracking-tight">
            Email, but calm.
          </h1>
          <p className="text-[15px] text-muted">Connect an account to get started. You can add more later.</p>
        </div>
        <ProviderButtons />
        <div className="space-y-4 border-t border-border pt-6">
          {FEATURES.map((f) => (
            <div key={f.title} className="flex gap-3">
              <f.icon className="mt-0.5 h-4 w-4 shrink-0 text-subtle" />
              <div>
                <div className="text-[13.5px] font-medium">{f.title}</div>
                <div className="text-[13px] text-muted">{f.text}</div>
              </div>
            </div>
          ))}
        </div>
      </motion.div>
    </div>
  );
}
