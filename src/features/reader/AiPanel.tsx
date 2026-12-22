import { MessageSquareReply, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ensureAi, suggestReplies, summarizeThread, tidyBullets } from '@/ai';
import { Spinner } from '@/components/ui';
import { openReply } from '@/features/composer/replies';
import type { Account, Message, Thread } from '@/lib/types';
import { cn, errorMessage, escapeHtml } from '@/lib/utils';
import { useUI } from '@/store/ui';

type Status = 'idle' | 'loading' | 'done' | 'error';

export function AiPanel({ thread, messages, account }: { thread: Thread; messages: Message[]; account?: Account }) {
  const modelLoading = useUI((s) => s.aiProvider === 'local' && s.localAi.status === 'loading');
  const [summary, setSummary] = useState('');
  const [summaryStatus, setSummaryStatus] = useState<Status>('idle');
  const [replies, setReplies] = useState<string[]>([]);
  const [replyStatus, setReplyStatus] = useState<Status>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    setSummary('');
    setSummaryStatus('idle');
    setReplies([]);
    setReplyStatus('idle');
    setError('');
  }, [thread.id]);

  const guard = ensureAi;

  const summarize = async () => {
    if (!guard() || !messages.length) return;
    setSummaryStatus('loading');
    setSummary('');
    setError('');
    try {
      for await (const chunk of summarizeThread(messages)) setSummary((s) => s + chunk);
      setSummaryStatus('done');
    } catch (e) {
      setError(errorMessage(e));
      setSummaryStatus('error');
    }
  };

  const suggest = async () => {
    if (!guard() || !messages.length || !account) return;
    setReplyStatus('loading');
    setError('');
    try {
      setReplies(await suggestReplies(messages, { name: account.name, email: account.email }));
      setReplyStatus('done');
    } catch (e) {
      setError(errorMessage(e));
      setReplyStatus('error');
    }
  };

  const chip =
    'inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-elevated px-3 text-xs font-medium text-muted shadow-xs transition-colors hover:text-fg disabled:opacity-60';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button className={chip} onClick={summarize} disabled={summaryStatus === 'loading'}>
          {summaryStatus === 'loading' ? (
            <Spinner className="h-3.5 w-3.5" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-violet-500" />
          )}
          Summarize
        </button>
        <button className={chip} onClick={suggest} disabled={replyStatus === 'loading'}>
          {replyStatus === 'loading' ? (
            <Spinner className="h-3.5 w-3.5" />
          ) : (
            <MessageSquareReply className="h-3.5 w-3.5 text-sky-500" />
          )}
          Suggest replies
        </button>
      </div>

      {(summary || summaryStatus === 'loading') && (
        <div className="ai-ring rounded-xl px-4 py-3 text-[13.5px] leading-relaxed shadow-sm">
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-subtle">
            <Sparkles className="h-3 w-3" /> Summary
          </div>
          <div className={cn('whitespace-pre-wrap', summaryStatus === 'loading' && !summary && 'animate-pulse text-subtle')}>
            {tidyBullets(summary) || (modelLoading ? 'Loading the on-device model…' : 'Reading the thread…')}
          </div>
        </div>
      )}

      {replies.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {replies.map((r, i) => (
            <button
              key={i}
              onClick={() => void openReply(thread, 'reply', `<p>${escapeHtml(r)}</p>`)}
              className="rounded-xl border border-border bg-elevated px-3.5 py-2 text-left text-[13px] text-fg shadow-xs transition-all hover:-translate-y-px hover:border-accent/40 hover:shadow-sm"
            >
              {r}
            </button>
          ))}
        </div>
      )}

      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
