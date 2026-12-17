import { useEffect, useMemo, useRef, useState } from 'react';
import { useIsDark } from '@/hooks/data';
import { EASE_CSS } from '@/lib/motion';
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

const REVEAL_MS = 520;

// HTML that sets its own colors assumes a white page; anything else can follow the app theme.
const STYLED_RE = /\bstyle\s*=\s*("[^"]*|'[^']*)\b(?:color|background)[\w-]*\s*:|\bbgcolor\s*=|<font\b[^>]*\bcolor\s*=|<style\b/i;

const WORD_CSS = `@media (prefers-reduced-motion:no-preference){
.w{animation:lumen-word .34s ${EASE_CSS} both}
@keyframes lumen-word{from{opacity:0;filter:blur(4px)}to{opacity:1;filter:none}}}`;

const SWEEP_CSS = `@media (prefers-reduced-motion:no-preference){
body{-webkit-mask-image:linear-gradient(#000 40%,transparent 60%);mask-image:linear-gradient(#000 40%,transparent 60%);-webkit-mask-size:100% 300%;mask-size:100% 300%;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;animation:lumen-sweep .6s ${EASE_CSS} both}
@keyframes lumen-sweep{from{-webkit-mask-position:0 100%;mask-position:0 100%}to{-webkit-mask-position:0 0;mask-position:0 0}}}`;

// Each word is escaped and linkified on its own before wrapping, so no raw text reaches the markup.
function streamWords(text: string): string {
  const parts = text.split(/(\s+)/);
  const count = parts.filter((p) => p.trim()).length || 1;
  const step = Math.min(22, Math.max(6, REVEAL_MS / count));
  let i = 0;
  return parts
    .map((p) => {
      if (!p.trim()) return p;
      const delay = Math.round(Math.min(i++ * step, REVEAL_MS));
      return `<span class="w" style="animation-delay:${delay}ms">${linkify(escapeHtml(p))}</span>`;
    })
    .join('');
}

/**
 * Renders untrusted email HTML inside a sandboxed iframe: no scripts, sanitized markup,
 * and a CSP that blocks all network loads unless the user opts into remote images.
 */
export function MessageBody({ message, allowRemote }: { message: Message; allowRemote: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(0);
  // Reveal once; later rebuilds (theme, Load images) render without replaying.
  const played = useRef(false);
  const dark = useIsDark();
  const { html, text, snippet } = message;
  const isHtml = !!html;
  const onWhite = isHtml && STYLED_RE.test(html);
  const scheme = !onWhite && dark ? 'dark' : 'light';

  // Keyed on content, not the message object: live-query re-emits would otherwise reload the iframe.
  const srcDoc = useMemo(() => {
    const reveal = !played.current;
    const body = html
      ? sanitizeEmail(html)
      : `<pre>${reveal ? streamWords(text ?? snippet) : linkify(escapeHtml(text ?? snippet))}</pre>`;
    const motion = reveal ? (isHtml ? SWEEP_CSS : WORD_CSS) : '';
    const csp = `default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:${allowRemote ? ' https: http:' : ''}`;
    const color = scheme === 'dark' ? 'color:rgba(255,255,255,.93);' : 'color:#16131f;';
    const link = scheme === 'dark' ? 'a{color:#7ab7ff}' : '';
    return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer"><meta name="color-scheme" content="${scheme}"><style>${BASE_CSS}body{${color}}${link}${motion}</style></head><body>${body}</body></html>`;
  }, [html, text, snippet, allowRemote, isHtml, scheme]);

  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    let observer: ResizeObserver | undefined;

    const onClick = (e: MouseEvent) => {
      const anchor = (e.target as Element | null)?.closest?.('a');
      if (!anchor) return;
      e.preventDefault();
      const href = anchor.getAttribute('href') ?? '';
      if (/^(https?:|mailto:|tel:)/i.test(href)) void platform.openExternal(href);
    };

    const onLoad = () => {
      played.current = true;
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
    <div className={onWhite ? 'rounded-lg bg-white p-1 dark:p-4' : undefined}>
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
