import { ArrowRight, Lock, Sparkles, Zap } from 'lucide-react';
import { motion } from 'motion/react';
import { fade } from '@/lib/motion';
import { useState } from 'react';
import { addDemoAccount } from '@/auth/accounts';
import { Logo, Spinner, Wordmark } from '@/components/ui';
import { ProviderButtons } from '@/features/settings/Settings';
import { errorMessage } from '@/lib/utils';
import { toast } from '@/store/ui';

function DemoButton() {
  const [loading, setLoading] = useState(false);
  return (
    <button
      disabled={loading}
      onClick={async () => {
        setLoading(true);
        try {
          await addDemoAccount();
        } catch (e) {
          toast(errorMessage(e), { tone: 'error' });
          setLoading(false);
        }
      }}
      className="group -mt-4 flex items-center gap-1.5 text-[13px] font-medium text-accent hover:underline"
    >
      {loading ? <Spinner className="h-3.5 w-3.5" /> : null}
      Or explore with sample mail
      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
    </button>
  );
}

const FEATURES = [
  { icon: Zap, title: 'Keyboard-first', text: 'Triage your inbox without touching the mouse.' },
  {
    icon: Lock,
    title: 'Private by design',
    text: 'No servers in between. Your mail goes straight from Google or Microsoft to you.',
  },
  { icon: Sparkles, title: 'AI that helps', text: 'Summaries and smart replies, using your own Anthropic key.' },
];

export function Onboarding() {
  return (
    <div className="relative flex h-full items-center justify-center overflow-hidden p-6">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={fade(0.6)}
        className="glass relative w-[460px] space-y-8 rounded-3xl p-10"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <Logo className="h-12 w-12" />
            <Wordmark className="h-11" />
          </div>
          <h1 className="text-[34px] font-bold leading-tight tracking-tight">Email, but calm.</h1>
          <p className="text-[15px] text-muted">Connect an account to get started. You can add more later.</p>
        </div>
        <ProviderButtons />
        <DemoButton />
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
