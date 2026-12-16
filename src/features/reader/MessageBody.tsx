import { useEffect, useMemo, useRef, useState } from 'react';
import { useIsDark } from '@/hooks/data';
import type { Message } from '@/lib/types';
import { escapeHtml, linkify } from '@/lib/utils';
import { sanitizeEmail } from '@/lib/sanitize';
import { platform } from '@/platform';

const BASE_CSS = `
html,body{margin:0;padding:0;background:transparent;overflow:hidden}
body{font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","Inter Variable",Inter,sans-serif;word-wrap:break-word;overflow-wrap:anywhere}
img{max-width:100%;height:auto}
table{max-width:100%}
pre{white-space:pre-wrap;font:inherit;margin:0}
blockquote{margin:0 0 0 .6em;padding-left:.8em;border-left:2px solid rgba(127,127,127,.35)}
a{color:#2383e2}`;

/**
 * Renders untrusted email HTML inside a sandboxed iframe: no scripts, sanitized markup,
 * and a CSP that blocks all network loads unless the user opts into remote images.
 */
export function MessageBody({ message, allowRemote }: { message: Message; allowRemote: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(60);
  const dark = useIsDark();
  const isHtml = !!message.html;
  const scheme = !isHtml && dark ? 'dark' : 'light';

  const srcDoc = useMemo(() => {
    const body = message.html
      ? sanitizeEmail(message.html)
      : `<pre>${linkify(escapeHtml(message.text ?? message.snippet))}</pre>`;
    const csp = `default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:${allowRemote ? ' https: http:' : ''}`;
    const color = !isHtml && dark ? 'color:rgba(255,255,255,.93);' : 'color:#16131f;';
    return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer"><meta name="color-scheme" content="${scheme}"><style>${BASE_CSS}body{${color}}</style></head><body>${body}</body></html>`;
  }, [message, allowRemote, dark, isHtml, scheme]);

  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    let observer: ResizeObserver | undefined;

    const onClick = (e: MouseEvent) => {
      const anchor = (e.target as Element | null)?.closest?.('a');
      if (!anchor) return;
      e.preventDefault();
      const href = anchor.getAttribute('href') ?? '';
      if (/^(https?:|mailto:)/i.test(href)) void platform.openExternal(href);
    };

    const onLoad = () => {
      const doc = frame.contentDocument;
      if (!doc) return;
      const measure = () => setHeight(Math.max(40, doc.documentElement.scrollHeight));
      measure();
      observer = new ResizeObserver(measure);
      observer.observe(doc.body);
      doc.addEventListener('click', onClick);
    };

    frame.addEventListener('load', onLoad);
    return () => {
      frame.removeEventListener('load', onLoad);
      observer?.disconnect();
      frame.contentDocument?.removeEventListener('click', onClick);
    };
  }, [srcDoc]);

  return (
    <div className={isHtml ? 'rounded-lg bg-white p-1 dark:p-4' : undefined}>
      <iframe
        ref={ref}
        title={message.subject || 'Message'}
        // allow-same-origin without allow-scripts lets the parent measure height; nothing can execute inside.
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        srcDoc={srcDoc}
        style={{ height, colorScheme: scheme }}
        className="block w-full border-0"
      />
    </div>
  );
}
