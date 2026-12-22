import { EASE_CSS } from '@/lib/motion';

const LAYERS = 12;
const SPREAD = 0.55;
const DRIFT = 0.85;
const DURATION = SPREAD + DRIFT;
let dustingTimer: ReturnType<typeof setTimeout> | undefined;
let layer: HTMLDivElement | null = null;

function getLayer() {
  if (!layer?.isConnected) {
    layer = document.createElement('div');
    layer.setAttribute('aria-hidden', 'true');
    // Below the composer (z-40) and dialogs so dust never draws over them.
    Object.assign(layer.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '30', overflow: 'hidden' });
    document.body.appendChild(layer);
  }
  return layer;
}

// Splits the element's area into LAYERS disjoint speck masks; left cells land in earlier layers so the dust sweeps left to right.
function speckMasks(width: number, height: number) {
  // Coarser specks on big elements (the reader) keep the mask encoding cheap.
  const cell = width * height > 100_000 ? 3 : 2;
  const w = Math.max(1, Math.ceil(width / cell));
  const h = Math.max(1, Math.ceil(height / cell));
  const owner = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      owner[y * w + x] = Math.min(LAYERS - 1, Math.floor(((x / w) * 0.6 + Math.random() * 0.4) * LAYERS));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  return Array.from({ length: LAYERS }, (_, k) => {
    for (let i = 0; i < owner.length; i++) img.data[i * 4 + 3] = owner[i] === k ? 255 : 0;
    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL();
  });
}

// The part of el not cut off by scrolling ancestors (e.g. a long message in the reader).
function clipRect(el: HTMLElement) {
  let { left, top, right, bottom } = el.getBoundingClientRect();
  right = Math.min(right, innerWidth);
  bottom = Math.min(bottom, innerHeight);
  left = Math.max(left, 0);
  top = Math.max(top, 0);
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
    const b = p.getBoundingClientRect();
    left = Math.max(left, b.left);
    top = Math.max(top, b.top);
    right = Math.min(right, b.right);
    bottom = Math.min(bottom, b.bottom);
  }
  return right > left && bottom > top ? { left, top, right, bottom } : null;
}

// Only dust what the user can actually see, e.g. not a board card hidden under the reader sheet.
function isVisible(el: HTMLElement, c: { left: number; top: number; right: number; bottom: number }) {
  const hit = document.elementFromPoint((c.left + c.right) / 2, (c.top + c.bottom) / 2);
  return !!hit && el.contains(hit);
}

/** Dissolves a snapshot of the thread's visible row/card into drifting dust; the real element is removed as usual. */
export function dustOut(threadId: string) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const root = document.documentElement;
  // Rows wait before closing the gap so the dust isn't drawn over the next row.
  root.dataset.dusting = '';
  clearTimeout(dustingTimer);
  dustingTimer = setTimeout(() => delete root.dataset.dusting, DURATION * 1000);
  const targets = document.querySelectorAll<HTMLElement>(`[data-thread-id="${CSS.escape(threadId)}"]`);
  for (const el of targets) {
    const c = clipRect(el);
    if (!c || !isVisible(el, c)) continue;
    const r = el.getBoundingClientRect();
    const clone = el.cloneNode(true) as HTMLElement;
    clone.removeAttribute('data-thread-id');
    clone.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    // Cloned iframes reload, so skip their reveal animation to show the body as it was.
    clone.querySelectorAll('iframe[srcdoc]').forEach((f) => {
      const doc = f.getAttribute('srcdoc') ?? '';
      f.setAttribute(
        'srcdoc',
        doc.replace('</head>', '<style>*{animation:none!important;transition:none!important}</style></head>'),
      );
    });
    Object.assign(clone.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      width: `${r.width}px`,
      height: `${r.height}px`,
      margin: '0',
      transform: 'none',
      transition: 'none',
      maskSize: '100% 100%',
      webkitMaskSize: '100% 100%',
      maskRepeat: 'no-repeat',
      webkitMaskRepeat: 'no-repeat',
    });
    const group = document.createElement('div');
    Object.assign(group.style, {
      position: 'absolute',
      left: `${r.left}px`,
      top: `${r.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
      clipPath: `inset(${c.top - r.top}px ${r.right - c.right}px ${r.bottom - c.bottom}px ${c.left - r.left}px)`,
    });
    // Static masks + transform/opacity only, so browsers (Safari especially) can run it on the compositor.
    const specks = speckMasks(r.width, r.height).map((mask, k) => {
      const s = clone.cloneNode(true) as HTMLElement;
      s.style.setProperty('mask-image', `url(${mask})`);
      s.style.setProperty('-webkit-mask-image', `url(${mask})`);
      const angle = (-Math.PI / 2) * (0.15 + Math.random() * 0.6);
      const dist = 40 + Math.random() * 60;
      const keyframes = [
        { transform: 'translate(0, 0)', opacity: 1 },
        { transform: `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist}px)`, opacity: 0 },
      ];
      return { s, keyframes, delay: (k / LAYERS) * SPREAD * 1000 };
    });
    group.append(...specks.map((p) => p.s));
    getLayer().append(group);
    // The real removal can lag (Safari's IndexedDB is slow), so hide it or it shows through the dust.
    el.style.visibility = 'hidden';
    // Start after the layers have painted, otherwise a slow first paint (Safari) eats the start of the animation.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const runs = specks.map(({ s, keyframes, delay }) =>
          s.animate(keyframes, { duration: DRIFT * 1000, delay, easing: EASE_CSS, fill: 'both' }),
        );
        void runs[runs.length - 1].finished.finally(() => {
          el.style.visibility = '';
          group.remove();
        });
      }),
    );
  }
}
